import type { BlogDatabase } from "./sqlite";

// Bundled idempotent schema init for the 5 content tables. Executed at boot by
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
`;

export function ensureBlogSchema(db: BlogDatabase): void {
  db.exec(BLOG_SCHEMA_SQL);
}
