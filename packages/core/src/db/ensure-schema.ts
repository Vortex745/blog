import type { BlogDatabase } from "./sqlite";

// Bundled idempotent schema init for the 5 content tables plus the 4
// Better Auth tables (user/session/account/verification). Executed at boot by
// initializeBlogDatabase(); deliberately NOT the drizzle-kit migrator: the
// runtime must not read a migrations folder from disk because Astro's build
// output would not ship it. Same zero-migration rolling-upgrade semantics as
// the inline DDL it replaces — existing databases are left untouched
// (CREATE TABLE IF NOT EXISTS only). Keep byte-for-byte in sync with the
// drizzle definitions in db/schema.ts.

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

    create table if not exists admin_home (
      id text primary key,
      generated_date text not null default '',
      guidance text not null default '',
      hero_title text not null default '',
      hero_lead text not null default '',
      quote_text text not null default '',
      quote_author text not null default '',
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
`;

export function ensureBlogSchema(db: BlogDatabase): void {
  db.exec(BLOG_SCHEMA_SQL);
}
