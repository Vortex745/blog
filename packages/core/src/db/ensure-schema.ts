import type { BlogDatabase } from "./sqlite";

export const BLOG_SCHEMA_SQL = `
    create table if not exists admin_articles (
      id text primary key,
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
}
