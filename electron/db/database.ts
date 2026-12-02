import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';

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

      CREATE TABLE IF NOT EXISTS backlog_meta (
        game_id INTEGER PRIMARY KEY,
        status TEXT NOT NULL DEFAULT 'want_to_play',
        priority INTEGER NOT NULL DEFAULT 2,
        notes TEXT NOT NULL DEFAULT '',
        updated_at INTEGER NOT NULL
      );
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
    const stmt = this.db.prepare(`
      INSERT OR IGNORE INTO news_seen (news_id, read_at)
      VALUES (?, ?)
    `);
    const now = Date.now();
    for (const id of newsIds) {
      stmt.run(id, now);
    }
  }

  public close(): void {
    this.db.close();
  }
}
