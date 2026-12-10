import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import type { PlaySessionItem, PlaytimeStats } from '../../src/shared/types';

export class LocalDatabase {
  private db: DatabaseSync;

  constructor(customFilePath?: string) {
    const dbPath =
      customFilePath ?? path.join(app.getPath('userData'), 'retrohelper.sqlite');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    this.db = new DatabaseSync(dbPath);
    this.initSchema();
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

      CREATE TABLE IF NOT EXISTS unlocked_seen (
        game_id INTEGER NOT NULL,
        achievement_id INTEGER NOT NULL,
        seen_at INTEGER NOT NULL,
        PRIMARY KEY (game_id, achievement_id)
      );

      CREATE TABLE IF NOT EXISTS games_seeded (
        game_id INTEGER PRIMARY KEY,
        seeded_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS news_seen (
        news_id TEXT PRIMARY KEY,
        read_at INTEGER NOT NULL
      );

      DROP TABLE IF EXISTS backlog_meta;

      CREATE TABLE IF NOT EXISTS pinned_games (
        game_id INTEGER PRIMARY KEY,
        pinned_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS snapshot_cache (
        username TEXT PRIMARY KEY,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS play_sessions (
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

      CREATE INDEX IF NOT EXISTS idx_play_sessions_started
        ON play_sessions (started_at DESC);
    `);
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

  public isGameSeeded(gameId: number): boolean {
    const stmt = this.db.prepare('SELECT 1 AS ok FROM games_seeded WHERE game_id = ?');
    const row = stmt.get(gameId) as { ok?: number } | undefined;
    return Boolean(row?.ok);
  }

  public markGameSeeded(gameId: number): void {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO games_seeded (game_id, seeded_at)
      VALUES (?, ?)
    `);
    stmt.run(gameId, Date.now());
  }

  public getSeenAchievements(gameId: number): Set<number> {
    const stmt = this.db.prepare(
      'SELECT achievement_id FROM unlocked_seen WHERE game_id = ?'
    );
    const rows = stmt.all(gameId) as Array<{ achievement_id: number }>;
    return new Set(rows.map((r) => Number(r.achievement_id)));
  }

  public markAchievementSeen(gameId: number, achievementId: number): void {
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO unlocked_seen (game_id, achievement_id, seen_at)
      VALUES (?, ?, ?)
    `);
    stmt.run(gameId, achievementId, Date.now());
  }

  public isNewsRead(newsId: string): boolean {
    const stmt = this.db.prepare('SELECT 1 AS ok FROM news_seen WHERE news_id = ?');
    const row = stmt.get(newsId) as { ok?: number } | undefined;
    return Boolean(row?.ok);
  }

  public markNewsIdsRead(newsIds: string[]): void {
    if (newsIds.length === 0) return;
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO news_seen (news_id, read_at)
      VALUES (?, ?)
    `);
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const id of newsIds) {
        stmt.run(id, now);
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getPinnedGameIds(): number[] {
    const rows = this.db
      .prepare('SELECT game_id FROM pinned_games ORDER BY pinned_at DESC')
      .all() as Array<{ game_id: number }>;
    return rows.map((r) => Number(r.game_id)).filter((id) => id > 0);
  }

  public togglePinnedGame(gameId: number): number[] {
    if (!Number.isFinite(gameId) || gameId <= 0) {
      return this.getPinnedGameIds();
    }
    const exists = this.db
      .prepare('SELECT 1 AS ok FROM pinned_games WHERE game_id = ?')
      .get(gameId) as { ok?: number } | undefined;

    if (exists?.ok) {
      this.db.prepare('DELETE FROM pinned_games WHERE game_id = ?').run(gameId);
    } else {
      this.db
        .prepare('INSERT OR REPLACE INTO pinned_games (game_id, pinned_at) VALUES (?, ?)')
        .run(gameId, Date.now());
    }
    return this.getPinnedGameIds();
  }

  public seedPinnedGames(gameIds: number[]): number[] {
    if (gameIds.length === 0) {
      return this.getPinnedGameIds();
    }
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO pinned_games (game_id, pinned_at) VALUES (?, ?)'
    );
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (let i = 0; i < gameIds.length; i++) {
        const id = Number(gameIds[i]);
        if (Number.isFinite(id) && id > 0) {
          stmt.run(id, now - i);
        }
      }
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
    return this.getPinnedGameIds();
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

  public createPlaySession(input: {
    gameId: number;
    gameTitle: string;
    consoleName: string;
    source: 'local' | 'remote';
    startedAt: number;
  }): number {
    const stmt = this.db.prepare(`
      INSERT INTO play_sessions (
        game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned
      )
      VALUES (?, ?, ?, ?, ?, ?, 1, 0)
    `);
    const res = stmt.run(
      input.gameId,
      input.gameTitle,
      input.consoleName,
      input.source,
      input.startedAt,
      input.startedAt
    );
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
  }

  public getPlaytimeStats(recentLimit = 6): PlaytimeStats {
    const weekAgo = Date.now() - 7 * 86_400_000;
    const totals = this.db
      .prepare(
        `
        SELECT
          COALESCE(SUM(duration_minutes), 0) AS total_minutes,
          COALESCE(SUM(CASE WHEN started_at >= ? THEN duration_minutes ELSE 0 END), 0) AS week_minutes,
          COUNT(*) AS sessions_count
        FROM play_sessions
      `
      )
      .get(weekAgo) as
      | { total_minutes?: number; week_minutes?: number; sessions_count?: number }
      | undefined;

    const rows = this.db
      .prepare(
        `
        SELECT id, game_id, game_title, console_name, source, started_at, ended_at, duration_minutes, achievements_earned
        FROM play_sessions
        ORDER BY started_at DESC
        LIMIT ?
      `
      )
      .all(recentLimit) as Array<{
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
