import { mkdirSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { getSqliteConfig, type SqliteConfig } from "./config";
import { ensureBlogSchema } from "./ensure-schema";
import type * as tables from "./schema";

export type BlogDatabase = Database.Database;
export type DrizzleBlogDatabase = BetterSQLite3Database<typeof tables>;
export type OpenBlogDatabaseOptions = Partial<SqliteConfig>;

const drizzleCache = new WeakMap<BlogDatabase, DrizzleBlogDatabase>();
const revisionStmtCache = new WeakMap<BlogDatabase, Database.Statement<[], { rev: string }>>();

export function asDrizzle(db: BlogDatabase): DrizzleBlogDatabase {
  let wrapped = drizzleCache.get(db);
  if (!wrapped) {
    wrapped = drizzle(db);
    drizzleCache.set(db, wrapped);
  }
  return wrapped;
}

export function getDatabaseRevision(db: BlogDatabase): string {
  let stmt = revisionStmtCache.get(db);
  if (!stmt) {
    stmt = db.prepare(
      "SELECT (SELECT data_version FROM pragma_data_version) || ':' || total_changes() AS rev",
    );
    revisionStmtCache.set(db, stmt);
  }
  return stmt.get()?.rev ?? "0:0";
}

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
    } catch {}
  }
  sharedDbCache.clear();
}

export function sqliteStorageConfigured(): boolean {
  return true;
}
