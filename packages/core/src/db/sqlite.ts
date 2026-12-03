import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { getSqliteConfig, type SqliteConfig } from "./config";
import { ensureBlogSchema } from "./ensure-schema";

export type BlogDatabase = Database.Database;

export type OpenBlogDatabaseOptions = Partial<SqliteConfig>;

function ensureParentDirectory(dbPath: string) {
  if (dbPath === ":memory:") return;
  mkdirSync(path.dirname(dbPath), { recursive: true });
}

export function initializeBlogDatabase(db: BlogDatabase) {
  ensureBlogSchema(db);
}

export function openBlogDatabase(options: OpenBlogDatabaseOptions = {}): BlogDatabase {
  const config = getSqliteConfig(options);
  ensureParentDirectory(config.dbPath);

  const db = new Database(config.dbPath);
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  if (config.dbPath !== ":memory:") {
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
  }
  initializeBlogDatabase(db);
  return db;
}

const sharedDbCache = new Map<string, BlogDatabase>();

export function getSharedDatabase(options: OpenBlogDatabaseOptions = {}): BlogDatabase {
  const config = getSqliteConfig(options);
  const key = config.dbPath;

  const cached = sharedDbCache.get(key);
  if (cached && cached.open) return cached;

  const db = openBlogDatabase(options);
  sharedDbCache.set(key, db);
  return db;
}

export function closeSharedDatabases(): void {
  for (const db of sharedDbCache.values()) {
    try {
      db.close();
    } catch {
      /* ignore */
    }
  }
  sharedDbCache.clear();
}

export function sqliteStorageConfigured(): boolean {
  return true;
}
