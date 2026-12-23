import type { BlogDatabase } from "./sqlite";

export const BLOG_SCHEMA_SQL = `
    create table if not exists admin_articles (
      id text primary key,
      public_id text not null default '',
      title text not null default '',
      content text not null default '',
      description text not null default '',
      cover_image text not null default '',
      tags text not null default '[]',
      date text not null,
      updated_at text
    );

    create table if not exists admin_projects (
      id text primary key,
      public_id text not null default '',
      title text not null default '',
      category text not null default '',
      tech text not null default '',
      url text not null default '',
      github_url text not null default '',
      description text not null default '',
      image_data text not null default '',
      tags text not null default '[]',
      date text not null,
      updated_at text
    );

    create table if not exists content_counters (
      name text primary key,
      value integer not null
    );

    create table if not exists admin_about (
      id text primary key,
      name text not null default '',
      role text not null default '',
      avatar text not null default '',
      bio text not null default '',
      description text not null default '',
      philosophy text not null default '[]',
      skills text not null default '[]',
      updated_at text
    );

    create table if not exists admin_gallery (
      id text primary key,
      title text not null default '',
      image_data text not null default '',
      description text not null default '',
      category text not null default '',
      tags text not null default '[]',
      date text not null,
      updated_at text
    );

    create table if not exists user (
      id text primary key,
      name text not null,
      email text not null unique,
      email_verified integer not null default 0,
      image text,
      created_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer)),
      updated_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer)),
      username text unique
    );

    create table if not exists session (
      id text primary key,
      expires_at integer not null,
      token text not null unique,
      created_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer)),
      updated_at integer not null,
      ip_address text,
      user_agent text,
      user_id text not null references user (id) on delete cascade
    );

    create index if not exists session_userId_idx on session (user_id);

    create table if not exists account (
      id text primary key,
      account_id text not null,
      provider_id text not null,
      user_id text not null references user (id) on delete cascade,
      access_token text,
      refresh_token text,
      id_token text,
      access_token_expires_at integer,
      refresh_token_expires_at integer,
      scope text,
      password text,
      created_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer)),
      updated_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer))
    );

    create index if not exists account_userId_idx on account (user_id);

    create table if not exists verification (
      id text primary key,
      identifier text not null,
      value text not null,
      expires_at integer not null,
      created_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer)),
      updated_at integer not null default (cast(unixepoch('subsecond') * 1000 as integer))
    );

    create index if not exists verification_identifier_idx on verification (identifier);

    create table if not exists visitor_chat_sessions (
      id text primary key,
      created_at integer not null,
      updated_at integer not null
    );

    create index if not exists visitor_chat_sessions_updated_idx on visitor_chat_sessions (updated_at);

    create table if not exists visitor_chat_messages (
      id integer primary key autoincrement,
      session_id text not null references visitor_chat_sessions (id) on delete cascade,
      role text not null,
      content text not null,
      created_at integer not null
    );

    create index if not exists visitor_chat_messages_session_idx on visitor_chat_messages (session_id, id);
`;

export function formatPublicIdDatePrefix(value: Date | string): string {
  const parsed = value instanceof Date ? value : new Date(String(value));
  const valid = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = String(valid.getUTCFullYear()).padStart(4, "0");
  const month = String(valid.getUTCMonth() + 1).padStart(2, "0");
  const day = String(valid.getUTCDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

export function allocatePublicId(
  db: BlogDatabase,
  kind: "article" | "project",
  date: Date | string,
): string {
  const tableName = kind === "article" ? "admin_articles" : "admin_projects";
  const prefix = formatPublicIdDatePrefix(date);
  const counterName = `${kind}:${prefix}`;
  const bump = db.prepare(`
    INSERT INTO content_counters (name, value)
    VALUES (?, 1)
    ON CONFLICT(name) DO UPDATE SET value = value + 1
  `);
  const readCounter = db.prepare("SELECT value FROM content_counters WHERE name = ?");
  const existsStmt = db.prepare(`SELECT 1 FROM ${tableName} WHERE public_id = ?`);

  for (;;) {
    bump.run(counterName);
    const row = readCounter.get(counterName) as { value: number } | undefined;
    const seq = row?.value ?? 1;
    const candidate = `${prefix}${String(seq).padStart(2, "0")}`;
    if (!existsStmt.get(candidate)) return candidate;
  }
}

export function ensureCounterAtLeast(
  db: BlogDatabase,
  kind: "article" | "project",
  publicId: string,
): void {
  if (!/^\d{10,}$/.test(publicId)) return;
  const prefix = publicId.slice(0, 8);
  const seq = Number.parseInt(publicId.slice(8), 10);
  if (!Number.isFinite(seq) || seq <= 0) return;
  db.prepare(`
    INSERT INTO content_counters (name, value)
    VALUES (?, ?)
    ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value)
  `).run(`${kind}:${prefix}`, seq);
}

function backfillPublicIds(db: BlogDatabase, kind: "article" | "project"): void {
  const tableName = kind === "article" ? "admin_articles" : "admin_projects";
  const columns = db.pragma(`table_info(${tableName})`) as Array<{ name: string }>;
  const runTxn = db.transaction(() => {
    if (!columns.some((column) => column.name === "public_id")) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN public_id text NOT NULL DEFAULT ''`);
    }
    const existingRows = db
      .prepare(`SELECT public_id FROM ${tableName} WHERE public_id != ''`)
      .all() as Array<{ public_id: string }>;
    for (const row of existingRows) {
      ensureCounterAtLeast(db, kind, row.public_id);
    }
    const missingRows = db
      .prepare(`SELECT id, date FROM ${tableName} WHERE public_id = '' ORDER BY date ASC, id ASC`)
      .all() as Array<{ id: string; date: string }>;
    const updateStmt = db.prepare(`UPDATE ${tableName} SET public_id = ? WHERE id = ?`);
    for (const row of missingRows) {
      const publicId = allocatePublicId(db, kind, row.date);
      updateStmt.run(publicId, row.id);
    }
    db.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS ${tableName}_public_id_idx ON ${tableName} (public_id) WHERE public_id != ''`,
    );
  });
  runTxn();
}

export function ensureBlogSchema(db: BlogDatabase): void {
  db.exec(BLOG_SCHEMA_SQL);

  const projectColumns = db.pragma("table_info(admin_projects)") as Array<{ name: string }>;
  if (!projectColumns.some((column) => column.name === "github_url")) {
    const migrateGithubUrl = db.transaction(() => {
      db.exec("ALTER TABLE admin_projects ADD COLUMN github_url text NOT NULL DEFAULT ''");
      db.exec(`
        UPDATE admin_projects
        SET github_url = url, url = ''
        WHERE lower(trim(url)) LIKE 'https://github.com/%'
          OR lower(trim(url)) LIKE 'http://github.com/%'
          OR lower(trim(url)) LIKE 'https://www.github.com/%'
          OR lower(trim(url)) LIKE 'http://www.github.com/%'
      `);
    });
    migrateGithubUrl();
  }

  backfillPublicIds(db, "article");
  backfillPublicIds(db, "project");
}
