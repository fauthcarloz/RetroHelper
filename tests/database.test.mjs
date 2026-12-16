import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { LocalDatabase } from '../dist-electron/electron/db/database.js';

function createTempDb(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrohelper-db-test-'));
  const dbPath = path.join(dir, 'nested', 'test.sqlite');
  const db = new LocalDatabase(dbPath);
  t.after(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return db;
}

test('settings CRUD: get, set, update, and delete', (t) => {
  const db = createTempDb(t);

  assert.equal(db.getSetting('ui_opacity'), null);

  db.setSetting('ui_opacity', '0.9');
  assert.equal(db.getSetting('ui_opacity'), '0.9');

  db.setSetting('ui_opacity', '0.75');
  assert.equal(db.getSetting('ui_opacity'), '0.75');

  db.deleteSetting('ui_opacity');
  assert.equal(db.getSetting('ui_opacity'), null);
});

test('games_seeded and unlocked_seen track Hardcore (+) and Softcore (-) IDs', (t) => {
  const db = createTempDb(t);

  assert.equal(db.isGameSeeded(505), false);
  db.markGameSeeded(505);
  assert.equal(db.isGameSeeded(505), true);

  db.markAchievementSeen(505, 10);
  db.markAchievementSeen(505, -20);
  db.markAchievementSeen(505, -20); // duplicate ignored

  const seen = db.getSeenAchievements(505);
  assert.equal(seen.has(10), true);
  assert.equal(seen.has(-20), true);
  assert.equal(seen.has(20), false);
  assert.equal(seen.size, 2);
});

test('news_seen marks and queries read news IDs', (t) => {
  const db = createTempDb(t);

  assert.equal(db.isNewsRead('rss-1'), false);
  db.markNewsIdsRead(['rss-1', 'set-2', 'rss-1']);

  assert.equal(db.isNewsRead('rss-1'), true);
  assert.equal(db.isNewsRead('set-2'), true);
  assert.equal(db.isNewsRead('set-3'), false);
});

test('pinned_games toggles, seeds, and ignores invalid IDs', (t) => {
  const db = createTempDb(t);

  assert.deepEqual(db.getPinnedGameIds(), []);

  assert.deepEqual(db.togglePinnedGame(0), []);
  assert.deepEqual(db.togglePinnedGame(-5), []);
  assert.deepEqual(db.togglePinnedGame(Number.NaN), []);

  assert.deepEqual(db.togglePinnedGame(100), [100]);
  assert.deepEqual(db.togglePinnedGame(100), []);

  const seeded = db.seedPinnedGames([10, 20, -1, 10, 30]);
  assert.deepEqual(seeded, [10, 20, 30]);
});

test('snapshot_cache normalizes usernames and supports targeted/full clear', (t) => {
  const db = createTempDb(t);

  assert.equal(db.loadSnapshotCache('Alice'), null);

  db.saveSnapshotCache('Alice', '{"ok":1}');
  db.saveSnapshotCache('Bob', '{"ok":2}');

  const alice = db.loadSnapshotCache('alice');
  assert.equal(alice?.payload, '{"ok":1}');
  assert.ok((alice?.updatedAt ?? 0) > 0);

  db.clearSnapshotCache('ALICE');
  assert.equal(db.loadSnapshotCache('alice'), null);
  assert.equal(db.loadSnapshotCache('bob')?.payload, '{"ok":2}');

  db.clearSnapshotCache();
  assert.equal(db.loadSnapshotCache('bob'), null);
});

test('play_sessions and getPlaytimeStats aggregate week/total minutes and limit recent rows', (t) => {
  const db = createTempDb(t);
  const now = Date.now();
  const tenDaysAgo = now - 10 * 86_400_000;

  const oldId = db.createPlaySession({
    gameId: 1,
    gameTitle: 'Old Game',
    consoleName: 'SNES',
    source: 'local',
    startedAt: tenDaysAgo,
  });
  db.updatePlaySession(oldId, tenDaysAgo + 30 * 60_000, 30, 2);

  const recentId = db.createPlaySession({
    gameId: 2,
    gameTitle: 'Recent Game',
    consoleName: 'GBA',
    source: 'remote',
    startedAt: now - 20 * 60_000,
  });
  db.updatePlaySession(recentId, now, 15.6, -3);

  const stats = db.getPlaytimeStats(1);
  assert.equal(stats.totalMinutes, 46); // 30 + Math.round(15.6)
  assert.equal(stats.weekMinutes, 16);
  assert.equal(stats.sessionsCount, 2);
  assert.equal(stats.recentSessions.length, 1);
  assert.equal(stats.recentSessions[0].gameTitle, 'Recent Game');
  assert.equal(stats.recentSessions[0].source, 'remote');
  assert.equal(stats.recentSessions[0].achievementsEarned, 0);
});

test('multi-account partitioning isolates pins, sessions, news, and unlocks per username and preserves on disconnect', (t) => {
  const db = createTempDb(t);

  db.setActiveUser('Alice');
  db.togglePinnedGame(101);
  db.markNewsIdsRead(['news-a']);
  db.markGameSeeded(500);
  db.markAchievementSeen(500, 1);
  const s1 = db.createPlaySession({
    gameId: 101,
    gameTitle: 'Alice Game',
    consoleName: 'SNES',
    source: 'local',
    startedAt: Date.now() - 600_000,
  });
  db.updatePlaySession(s1, Date.now(), 10, 1);

  // Switch to Bob -> clean isolated partition
  db.setActiveUser('Bob');
  assert.deepEqual(db.getPinnedGameIds(), []);
  assert.equal(db.isNewsRead('news-a'), false);
  assert.equal(db.isGameSeeded(500), false);
  assert.equal(db.getSeenAchievements(500).size, 0);
  assert.equal(db.getPlaytimeStats().sessionsCount, 0);

  db.togglePinnedGame(202);

  // Disconnect -> anonymous view hides user data without deleting it
  db.setActiveUser(null);
  assert.deepEqual(db.getPinnedGameIds(), []);
  assert.equal(db.getPlaytimeStats().sessionsCount, 0);

  // Reconnect Alice -> Alice's data is intact
  db.setActiveUser('alice');
  assert.deepEqual(db.getPinnedGameIds(), [101]);
  assert.equal(db.isNewsRead('news-a'), true);
  assert.equal(db.isGameSeeded(500), true);
  assert.equal(db.getSeenAchievements(500).has(1), true);
  assert.equal(db.getPlaytimeStats().totalMinutes, 10);
});

test('legacy v1 schema without username column migrates seamlessly to saved ra_username', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'retrohelper-db-mig-'));
  const dbPath = path.join(dir, 'legacy.sqlite');
  let migrated = null;
  t.after(() => {
    migrated?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const raw = new DatabaseSync(dbPath);
  raw.exec(`
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO settings (key, value) VALUES ('ra_username', 'CarlosMand');
    CREATE TABLE pinned_games (game_id INTEGER PRIMARY KEY, pinned_at INTEGER NOT NULL);
    INSERT INTO pinned_games (game_id, pinned_at) VALUES (777, 1000);
    CREATE TABLE news_seen (news_id TEXT PRIMARY KEY, read_at INTEGER NOT NULL);
    INSERT INTO news_seen (news_id, read_at) VALUES ('official-1', 1000);
    CREATE TABLE games_seeded (game_id INTEGER PRIMARY KEY, seeded_at INTEGER NOT NULL);
    INSERT INTO games_seeded (game_id, seeded_at) VALUES (319, 1000);
    CREATE TABLE unlocked_seen (game_id INTEGER NOT NULL, achievement_id INTEGER NOT NULL, seen_at INTEGER NOT NULL, PRIMARY KEY (game_id, achievement_id));
    INSERT INTO unlocked_seen (game_id, achievement_id, seen_at) VALUES (319, 42, 1000);
    CREATE TABLE play_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL,
      game_title TEXT NOT NULL,
      console_name TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'local',
      started_at INTEGER NOT NULL,
      ended_at INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 1,
      achievements_earned INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO play_sessions (game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned)
    VALUES (319, 'Chrono Trigger', 'SNES', 'local', 1000, 2000, 25, 3);
  `);
  raw.close();

  migrated = new LocalDatabase(dbPath);

  assert.equal(migrated.getActiveUser(), 'carlosmand');
  assert.deepEqual(migrated.getPinnedGameIds(), [777]);
  assert.equal(migrated.isNewsRead('official-1'), true);
  assert.equal(migrated.isGameSeeded(319), true);
  assert.equal(migrated.getSeenAchievements(319).has(42), true);
  assert.equal(migrated.getPlaytimeStats().totalMinutes, 25);

  migrated.setActiveUser('other_player');
  assert.deepEqual(migrated.getPinnedGameIds(), []);
  assert.equal(migrated.getPlaytimeStats().totalMinutes, 0);
});

test('pinsVersion and sessionsVersion increment on mutations and user switches', (t) => {
  const db = createTempDb(t);
  const vPins0 = db.getPinsVersion();
  const vSess0 = db.getSessionsVersion();

  db.setActiveUser('Alice');
  assert.ok(db.getPinsVersion() > vPins0);
  assert.ok(db.getSessionsVersion() > vSess0);

  const vPins1 = db.getPinsVersion();
  db.togglePinnedGame(123);
  assert.equal(db.getPinsVersion(), vPins1 + 1);

  const vSess1 = db.getSessionsVersion();
  const sid = db.createPlaySession({
    gameId: 123,
    gameTitle: 'Test',
    consoleName: 'SNES',
    source: 'local',
    startedAt: Date.now() - 180_000,
  });
  assert.equal(db.getSessionsVersion(), vSess1 + 1);

  db.updatePlaySession(sid, Date.now(), 3, 1);
  assert.equal(db.getSessionsVersion(), vSess1 + 2);
});
