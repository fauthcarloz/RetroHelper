import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
