import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import type { PlaySessionItem, PlaytimeStats } from '../../src/shared/types';

const DEFAULT_SCOPE = '__default__';
const ANONYMOUS_SCOPE = '__anonymous__';

function normalizeUserScope(username?: string | null): string {
  const trimmed = (username ?? '').trim().toLowerCase();
  return trimmed || DEFAULT_SCOPE;
}

export class LocalDatabase {
  private db: DatabaseSync;
  private activeUser: string = DEFAULT_SCOPE;
  private pinsVersion = 0;
  private sessionsVersion = 0;

  constructor(customFilePath?: string) {
    const dbPath =
      customFilePath ?? path.join(app.getPath('userData'), 'retrohelper.sqlite');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    this.db = new DatabaseSync(dbPath);
    this.initSchema();

    const savedUser = this.getSetting('ra_username');
    if (savedUser && savedUser.trim()) {
      this.setActiveUser(savedUser);
    }
  }

  private tableExists(tableName: string): boolean {
    const row = this.db
      .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(tableName) as { ok?: number } | undefined;
    return Boolean(row?.ok);
  }

  private tableHasColumn(tableName: string, columnName: string): boolean {
    const rows = this.db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
      name?: string;
    }>;
    return rows.some((r) => r.name === columnName);
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      DROP TABLE IF EXISTS backlog_meta;

      CREATE TABLE IF NOT EXISTS snapshot_cache (
        username TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    const legacyOwner = normalizeUserScope(this.getSetting('ra_username'));
    this.migrateMultiUserTablesIfNeeded(legacyOwner);

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS unlocked_seen (
        username TEXT NOT NULL,
        game_id INTEGER NOT NULL,
        achievement_id INTEGER NOT NULL,
        seen_at INTEGER NOT NULL,
        PRIMARY KEY (username, game_id, achievement_id)
      );

      CREATE TABLE IF NOT EXISTS games_seeded (
        username TEXT NOT NULL,
        game_id INTEGER NOT NULL,
        seeded_at INTEGER NOT NULL,
        PRIMARY KEY (username, game_id)
      );

      CREATE TABLE IF NOT EXISTS news_seen (
        username TEXT NOT NULL,
        news_id TEXT NOT NULL,
        read_at INTEGER NOT NULL,
        PRIMARY KEY (username, news_id)
      );

      CREATE TABLE IF NOT EXISTS pinned_games (
        username TEXT NOT NULL,
        game_id INTEGER NOT NULL,
        pinned_at INTEGER NOT NULL,
        PRIMARY KEY (username, game_id)
      );

      CREATE TABLE IF NOT EXISTS play_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL DEFAULT '__default__',
        game_id INTEGER NOT NULL,
        game_title TEXT NOT NULL,
        console_name TEXT NOT NULL,
        source TEXT NOT NULL DEFAULT 'local',
        started_at INTEGER NOT NULL,
        ended_at INTEGER NOT NULL,
        duration_minutes INTEGER NOT NULL DEFAULT 1,
        achievements_earned INTEGER NOT NULL DEFAULT 0
      );

      CREATE INDEX IF NOT EXISTS idx_play_sessions_started
        ON play_sessions (started_at DESC);

      CREATE INDEX IF NOT EXISTS idx_play_sessions_user_started
        ON play_sessions (username, started_at DESC);
    `);
  }

  private migrateMultiUserTablesIfNeeded(legacyOwner: string): void {
    const needsUnlocked =
      this.tableExists('unlocked_seen') && !this.tableHasColumn('unlocked_seen', 'username');
    const needsSeeded =
      this.tableExists('games_seeded') && !this.tableHasColumn('games_seeded', 'username');
    const needsNews =
      this.tableExists('news_seen') && !this.tableHasColumn('news_seen', 'username');
    const needsPins =
      this.tableExists('pinned_games') && !this.tableHasColumn('pinned_games', 'username');
    const needsSessions =
      this.tableExists('play_sessions') && !this.tableHasColumn('play_sessions', 'username');

    if (!needsUnlocked && !needsSeeded && !needsNews && !needsPins && !needsSessions) {
      return;
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      if (needsUnlocked) {
        this.db.exec(`
          CREATE TABLE unlocked_seen_v2 (
            username TEXT NOT NULL,
            game_id INTEGER NOT NULL,
            achievement_id INTEGER NOT NULL,
            seen_at INTEGER NOT NULL,
            PRIMARY KEY (username, game_id, achievement_id)
          );
        `);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO unlocked_seen_v2 (username, game_id, achievement_id, seen_at)
             SELECT ?, game_id, achievement_id, seen_at FROM unlocked_seen`
          )
          .run(legacyOwner);
        this.db.exec('DROP TABLE unlocked_seen; ALTER TABLE unlocked_seen_v2 RENAME TO unlocked_seen;');
      }

      if (needsSeeded) {
        this.db.exec(`
          CREATE TABLE games_seeded_v2 (
            username TEXT NOT NULL,
            game_id INTEGER NOT NULL,
            seeded_at INTEGER NOT NULL,
            PRIMARY KEY (username, game_id)
          );
        `);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO games_seeded_v2 (username, game_id, seeded_at)
             SELECT ?, game_id, seeded_at FROM games_seeded`
          )
          .run(legacyOwner);
        this.db.exec('DROP TABLE games_seeded; ALTER TABLE games_seeded_v2 RENAME TO games_seeded;');
      }

      if (needsNews) {
        this.db.exec(`
          CREATE TABLE news_seen_v2 (
            username TEXT NOT NULL,
            news_id TEXT NOT NULL,
            read_at INTEGER NOT NULL,
            PRIMARY KEY (username, news_id)
          );
        `);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO news_seen_v2 (username, news_id, read_at)
             SELECT ?, news_id, read_at FROM news_seen`
          )
          .run(legacyOwner);
        this.db.exec('DROP TABLE news_seen; ALTER TABLE news_seen_v2 RENAME TO news_seen;');
      }

      if (needsPins) {
        this.db.exec(`
          CREATE TABLE pinned_games_v2 (
            username TEXT NOT NULL,
            game_id INTEGER NOT NULL,
            pinned_at INTEGER NOT NULL,
            PRIMARY KEY (username, game_id)
          );
        `);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO pinned_games_v2 (username, game_id, pinned_at)
             SELECT ?, game_id, pinned_at FROM pinned_games`
          )
          .run(legacyOwner);
        this.db.exec('DROP TABLE pinned_games; ALTER TABLE pinned_games_v2 RENAME TO pinned_games;');
      }

      if (needsSessions) {
        this.db.exec(
          "ALTER TABLE play_sessions ADD COLUMN username TEXT NOT NULL DEFAULT '__default__';"
        );
        if (legacyOwner !== DEFAULT_SCOPE) {
          this.db
            .prepare("UPDATE play_sessions SET username = ? WHERE username = '__default__'")
            .run(legacyOwner);
        }
      }

      this.db.exec('COMMIT');
      this.pinsVersion += 1;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public setActiveUser(username: string | null): void {
    const trimmed = (username ?? '').trim().toLowerCase();
    this.pinsVersion += 1;
    this.sessionsVersion += 1;
    if (!trimmed) {
      this.activeUser = ANONYMOUS_SCOPE;
      return;
    }
    this.activeUser = trimmed;
    this.claimUnassignedData(trimmed);
  }

  public getPinsVersion(): number {
    return this.pinsVersion;
  }

  public getSessionsVersion(): number {
    return this.sessionsVersion;
  }

  public getActiveUser(): string {
    return this.activeUser;
  }

  private claimUnassignedData(targetUsername: string): void {
    if (!targetUsername || targetUsername === DEFAULT_SCOPE || targetUsername === ANONYMOUS_SCOPE) {
      return;
    }
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO unlocked_seen (username, game_id, achievement_id, seen_at)
           SELECT ?, game_id, achievement_id, seen_at FROM unlocked_seen WHERE username = ?`
        )
        .run(targetUsername, DEFAULT_SCOPE);
      this.db.prepare('DELETE FROM unlocked_seen WHERE username = ?').run(DEFAULT_SCOPE);

      this.db
        .prepare(
          `INSERT OR IGNORE INTO games_seeded (username, game_id, seeded_at)
           SELECT ?, game_id, seeded_at FROM games_seeded WHERE username = ?`
        )
        .run(targetUsername, DEFAULT_SCOPE);
      this.db.prepare('DELETE FROM games_seeded WHERE username = ?').run(DEFAULT_SCOPE);

      this.db
        .prepare(
          `INSERT OR IGNORE INTO news_seen (username, news_id, read_at)
           SELECT ?, news_id, read_at FROM news_seen WHERE username = ?`
        )
        .run(targetUsername, DEFAULT_SCOPE);
      this.db.prepare('DELETE FROM news_seen WHERE username = ?').run(DEFAULT_SCOPE);

      this.db
        .prepare(
          `INSERT OR IGNORE INTO pinned_games (username, game_id, pinned_at)
           SELECT ?, game_id, pinned_at FROM pinned_games WHERE username = ?`
        )
        .run(targetUsername, DEFAULT_SCOPE);
      this.db.prepare('DELETE FROM pinned_games WHERE username = ?').run(DEFAULT_SCOPE);

      this.db
        .prepare('UPDATE play_sessions SET username = ? WHERE username = ?')
        .run(targetUsername, DEFAULT_SCOPE);

      this.db.exec('COMMIT');
      this.pinsVersion += 1;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private resolveScope(username?: string | null): string {
    if (username !== undefined) {
      return normalizeUserScope(username);
    }
    return this.activeUser;
  }

  public getSetting(key: string): string | null {
    const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
    const row = stmt.get(key) as { value?: string } | undefined;
    return row?.value ?? null;
  }

  public setSetting(key: string, value: string): void {
    const stmt = this.db.prepare(`
      INSERT INTO settings (key, value)
      VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);
    stmt.run(key, value);
  }

  public deleteSetting(key: string): void {
    const stmt = this.db.prepare('DELETE FROM settings WHERE key = ?');
    stmt.run(key);
  }

  public isGameSeeded(gameId: number, username?: string | null): boolean {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(
      'SELECT 1 AS ok FROM games_seeded WHERE username = ? AND game_id = ?'
    );
    const row = stmt.get(scope, gameId) as { ok?: number } | undefined;
    return Boolean(row?.ok);
  }

  public markGameSeeded(gameId: number, username?: string | null): void {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO games_seeded (username, game_id, seeded_at)
      VALUES (?, ?, ?)
    `);
    stmt.run(scope, gameId, Date.now());
  }

  public getSeenAchievements(gameId: number, username?: string | null): Set<number> {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(
      'SELECT achievement_id FROM unlocked_seen WHERE username = ? AND game_id = ?'
    );
    const rows = stmt.all(scope, gameId) as Array<{ achievement_id: number }>;
    return new Set(rows.map((r) => Number(r.achievement_id)));
  }

  public markAchievementSeen(
    gameId: number,
    achievementId: number,
    username?: string | null
  ): void {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO unlocked_seen (username, game_id, achievement_id, seen_at)
      VALUES (?, ?, ?, ?)
    `);
    stmt.run(scope, gameId, achievementId, Date.now());
  }

  public isNewsRead(newsId: string, username?: string | null): boolean {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(
      'SELECT 1 AS ok FROM news_seen WHERE username = ? AND news_id = ?'
    );
    const row = stmt.get(scope, newsId) as { ok?: number } | undefined;
    return Boolean(row?.ok);
  }

  public markNewsIdsRead(newsIds: string[], username?: string | null): void {
    if (newsIds.length === 0) return;
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO news_seen (username, news_id, read_at)
      VALUES (?, ?, ?)
    `);
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of newsIds) {
        stmt.run(scope, id, now);
      }
      this.db.exec('COMMIT');
      this.pinsVersion += 1;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getPinnedGameIds(username?: string | null): number[] {
    const scope = this.resolveScope(username);
    if (scope === ANONYMOUS_SCOPE) {
      return [];
    }
    const rows = this.db
      .prepare('SELECT game_id FROM pinned_games WHERE username = ? ORDER BY pinned_at DESC')
      .all(scope) as Array<{ game_id: number }>;
    return rows.map((r) => Number(r.game_id)).filter((id) => id > 0);
  }

  public togglePinnedGame(gameId: number, username?: string | null): number[] {
    const scope = this.resolveScope(username);
    if (scope === ANONYMOUS_SCOPE || !Number.isFinite(gameId) || gameId <= 0) {
      return this.getPinnedGameIds(username);
    }
    const exists = this.db
      .prepare('SELECT 1 AS ok FROM pinned_games WHERE username = ? AND game_id = ?')
      .get(scope, gameId) as { ok?: number } | undefined;

    if (exists?.ok) {
      this.db
        .prepare('DELETE FROM pinned_games WHERE username = ? AND game_id = ?')
        .run(scope, gameId);
    } else {
      this.db
        .prepare(
          'INSERT OR REPLACE INTO pinned_games (username, game_id, pinned_at) VALUES (?, ?, ?)'
        )
        .run(scope, gameId, Date.now());
    }
    this.pinsVersion += 1;
    return this.getPinnedGameIds(username);
  }

  public seedPinnedGames(gameIds: number[], username?: string | null): number[] {
    const scope = this.resolveScope(username);
    if (scope === ANONYMOUS_SCOPE || gameIds.length === 0) {
      return this.getPinnedGameIds(username);
    }
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO pinned_games (username, game_id, pinned_at) VALUES (?, ?, ?)'
    );
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 0; i < gameIds.length; i++) {
        const id = Number(gameIds[i]);
        if (Number.isFinite(id) && id > 0) {
          stmt.run(scope, id, now - i);
        }
      }
      this.db.exec('COMMIT');
      this.pinsVersion += 1;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getPinnedGameIds(username);
  }

  public saveSnapshotCache(username: string, payloadJson: string): void {
    const stmt = this.db.prepare(`
      INSERT INTO snapshot_cache (username, payload, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(username) DO UPDATE SET
        payload = excluded.payload,
        updated_at = excluded.updated_at
    `);
    stmt.run(username.toLowerCase(), payloadJson, Date.now());
  }

  public loadSnapshotCache(username: string): { payload: string; updatedAt: number } | null {
    const stmt = this.db.prepare(
      'SELECT payload, updated_at FROM snapshot_cache WHERE username = ?'
    );
    const row = stmt.get(username.toLowerCase()) as
      | { payload?: string; updated_at?: number }
      | undefined;
    if (!row?.payload) return null;
    return {
      payload: row.payload,
      updatedAt: Number(row.updated_at) || 0,
    };
  }

  public clearSnapshotCache(username?: string): void {
    if (username) {
      this.db
        .prepare('DELETE FROM snapshot_cache WHERE username = ?')
        .run(username.toLowerCase());
    } else {
      this.db.exec('DELETE FROM snapshot_cache');
    }
  }

  public createPlaySession(
    input: {
      gameId: number;
      gameTitle: string;
      consoleName: string;
      source: 'local' | 'remote';
      startedAt: number;
    },
    username?: string | null
  ): number {
    const scope = this.resolveScope(username);
    const stmt = this.db.prepare(`
      INSERT INTO play_sessions (
        username, game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0)
    `);
    const res = stmt.run(
      scope,
      input.gameId,
      input.gameTitle,
      input.consoleName,
      input.source,
      input.startedAt,
      input.startedAt
    );
    this.sessionsVersion += 1;
    return Number(res.lastInsertRowid);
  }

  public updatePlaySession(
    sessionId: number,
    endedAt: number,
    durationMinutes: number,
    achievementsEarned: number
  ): void {
    const stmt = this.db.prepare(`
      UPDATE play_sessions
      SET ended_at = ?, duration_minutes = ?, achievements_earned = ?
      WHERE id = ?
    `);
    stmt.run(
      endedAt,
      Math.max(1, Math.round(durationMinutes)),
      Math.max(0, Math.round(achievementsEarned)),
      sessionId
    );
    this.sessionsVersion += 1;
  }

  public getPlaytimeStats(recentLimit = 6, username?: string | null): PlaytimeStats {
    const scope = this.resolveScope(username);
    if (scope === ANONYMOUS_SCOPE) {
      return {
        totalMinutes: 0,
        weekMinutes: 0,
        sessionsCount: 0,
        recentSessions: [],
      };
    }

    const weekAgo = Date.now() - 7 * 86_400_000;
    const totals = this.db
      .prepare(
        `
        SELECT
          COALESCE(SUM(duration_minutes), 0) AS total_minutes,
          COALESCE(SUM(CASE WHEN started_at >= ? THEN duration_minutes ELSE 0 END), 0) AS week_minutes,
          COUNT(*) AS sessions_count
        FROM play_sessions
        WHERE username = ?
      `
      )
      .get(weekAgo, scope) as
      | { total_minutes?: number; week_minutes?: number; sessions_count?: number }
      | undefined;

    const rows = this.db
      .prepare(
        `
        SELECT id, game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned
        FROM play_sessions
        WHERE username = ?
        ORDER BY started_at DESC
        LIMIT ?
      `
      )
      .all(scope, recentLimit) as Array<{
      id: number;
      game_id: number;
      game_title: string;
      console_name: string;
      source: string;
      started_at: number;
      ended_at: number;
      duration_minutes: number;
      achievements_earned: number;
    }>;

    const recentSessions: PlaySessionItem[] = rows.map((r) => ({
      id: Number(r.id),
      gameId: Number(r.game_id),
      gameTitle: r.game_title,
      consoleName: r.console_name,
      source: r.source === 'remote' ? 'remote' : 'local',
      startedAt: Number(r.started_at),
      endedAt: Number(r.ended_at),
      durationMinutes: Number(r.duration_minutes) || 1,
      achievementsEarned: Number(r.achievements_earned) || 0,
    }));

    return {
      totalMinutes: Number(totals?.total_minutes) || 0,
      weekMinutes: Number(totals?.week_minutes) || 0,
      sessionsCount: Number(totals?.sessions_count) || 0,
      recentSessions,
    };
  }

  public close(): void {
    this.db.close();
  }
}
