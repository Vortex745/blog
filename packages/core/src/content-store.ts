import { desc, notInArray, sql } from "drizzle-orm";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type { BlogDatabase } from "./db/sqlite";
import { getSharedDatabase, sqliteStorageConfigured } from "./db/sqlite";
import * as tables from "./db/schema";
import { profile } from "./data/profile";
import type {
  DomainArticle,
  DomainProject,
  DomainAbout,
  DomainGallery,
  DomainHome,
} from "./domain-types";
import {
  normalizeDomainArticle,
  normalizeDomainProject,
  normalizeDomainAbout,
  normalizeDomainGallery,
  normalizeDomainHome,
} from "./domain-types";

// Re-export domain types for convenience of callers
export type {
  DomainArticle as ContentArticle,
  DomainProject as ContentProject,
  DomainAbout as ContentAbout,
  DomainGallery as ContentGallery,
  DomainHome as ContentHome,
};

export type ContentStoreOptions = {
  db?: BlogDatabase;
  dbPath?: string;
};

type ArticleRow = typeof tables.adminArticles.$inferSelect;
type ProjectRow = typeof tables.adminProjects.$inferSelect;
type AboutRow = typeof tables.adminAbout.$inferSelect;
type HomeRow = typeof tables.adminHome.$inferSelect;
type GalleryRow = typeof tables.adminGallery.$inferSelect;

export type DrizzleContentDatabase = BetterSQLite3Database<typeof tables>;

// One drizzle wrapper per underlying better-sqlite3 connection: drizzle() is a
// thin handle, but transactions and shared statements benefit from reusing it.
const drizzleCache = new WeakMap<BlogDatabase, DrizzleContentDatabase>();

function asDrizzle(db: BlogDatabase): DrizzleContentDatabase {
  let wrapped = drizzleCache.get(db);
  if (!wrapped) {
    wrapped = drizzle(db);
    drizzleCache.set(db, wrapped);
  }
  return wrapped;
}

export function storageConfigured(): boolean {
  return sqliteStorageConfigured();
}

export function hasAnyContent(options?: ContentStoreOptions): boolean {
  return withDatabase(options, (db) => {
    const row = db.get<{ total: number }>(
      sql`select
            (select count(*) from ${tables.adminArticles}) +
            (select count(*) from ${tables.adminProjects}) +
            (select count(*) from ${tables.adminAbout}) +
            (select count(*) from ${tables.adminHome}) +
            (select count(*) from ${tables.adminGallery}) as total`,
    );
    return (row?.total ?? 0) > 0;
  });
}

function withDatabase<T>(
  options: ContentStoreOptions | undefined,
  run: (db: DrizzleContentDatabase) => T,
): T {
  if (options?.db) return run(asDrizzle(options.db));

  const db = getSharedDatabase({ dbPath: options?.dbPath });
  return run(asDrizzle(db));
}

export function normalizeArticles(value: unknown): DomainArticle[] {
  const list = Array.isArray(value)
    ? value
    : value &&
        typeof value === "object" &&
        Array.isArray((value as { articles?: unknown }).articles)
      ? (value as { articles: unknown[] }).articles
      : [];

  return list
    .map((article, index) => normalizeDomainArticle(article, index))
    .filter((article): article is DomainArticle => Boolean(article));
}

export function normalizeProjects(value: unknown): DomainProject[] {
  const list = Array.isArray(value)
    ? value
    : value &&
        typeof value === "object" &&
        Array.isArray((value as { projects?: unknown }).projects)
      ? (value as { projects: unknown[] }).projects
      : [];

  return list
    .map((project, index) => normalizeDomainProject(project, index))
    .filter((project): project is DomainProject => Boolean(project));
}

export function normalizeAbout(value: unknown): DomainAbout {
  return normalizeDomainAbout(value, profile);
}

export function normalizeHome(value: unknown): DomainHome {
  return normalizeDomainHome(value);
}

export function normalizeGallery(value: unknown): DomainGallery[] {
  const list = Array.isArray(value)
    ? value
    : value && typeof value === "object" && Array.isArray((value as { gallery?: unknown }).gallery)
      ? (value as { gallery: unknown[] }).gallery
      : [];

  return list
    .map((item, index) => normalizeDomainGallery(item, index))
    .filter((item): item is DomainGallery => Boolean(item));
}

function rowToArticle(row: ArticleRow, index: number): DomainArticle | null {
  return normalizeDomainArticle(
    {
      id: row.id,
      title: row.title,
      content: row.content,
      description: row.description,
      coverImage: row.cover_image,
      tags: row.tags,
      date: row.date,
      updatedAt: row.updated_at,
    },
    index,
  );
}

function rowToProject(row: ProjectRow, index: number): DomainProject | null {
  return normalizeDomainProject(
    {
      id: row.id,
      title: row.title,
      category: row.category,
      tech: row.tech,
      url: row.url,
      description: row.description,
      coverImage: row.image_data,
      imageData: row.image_data,
      tags: row.tags,
      date: row.date,
      updatedAt: row.updated_at,
    },
    index,
  );
}

function rowToAbout(row: AboutRow): DomainAbout {
  return normalizeDomainAbout(
    {
      name: row.name,
      role: row.role,
      avatar: row.avatar,
      bio: row.bio,
      description: row.description,
      philosophy: row.philosophy,
      skills: row.skills,
      updatedAt: row.updated_at,
    },
    profile,
  );
}

function rowToHome(row: HomeRow): DomainHome {
  return normalizeDomainHome({
    generatedDate: row.generated_date,
    guidance: row.guidance,
    heroTitle: row.hero_title,
    heroLead: row.hero_lead,
    quoteText: row.quote_text,
    quoteAuthor: row.quote_author,
    updatedAt: row.updated_at,
  });
}

function rowToGallery(row: GalleryRow, index: number): DomainGallery | null {
  return normalizeDomainGallery(
    {
      id: row.id,
      title: row.title,
      imageData: row.image_data,
      description: row.description,
      category: row.category,
      tags: row.tags,
      date: row.date,
      updatedAt: row.updated_at,
    },
    index,
  );
}

export async function readContentArticles(options?: ContentStoreOptions): Promise<DomainArticle[]> {
  return withDatabase(options, (db) =>
    db
      .select()
      .from(tables.adminArticles)
      .orderBy(desc(tables.adminArticles.date), desc(tables.adminArticles.id))
      .all()
      .map((row, index) => rowToArticle(row, index))
      .filter((a): a is DomainArticle => Boolean(a)),
  );
}

function articleRowValues(item: DomainArticle) {
  return {
    id: item.id,
    title: item.title,
    content: item.content,
    description: item.description,
    cover_image: item.coverImage,
    tags: JSON.stringify(item.tags),
    date: item.date.toISOString(),
    updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
  };
}

export async function writeContentArticles(
  articles: unknown,
  options?: ContentStoreOptions,
): Promise<DomainArticle[]> {
  const normalized = normalizeArticles(articles);

  withDatabase(options, (db) => {
    // Full-replace semantics: drop rows no longer in the new set, then
    // insert-or-replace every item (loop kept per-row like the raw SQL it
    // replaces, inside one transaction).
    db.transaction((tx) => {
      const newIds = normalized.map((i) => i.id);
      if (newIds.length > 0) {
        tx.delete(tables.adminArticles).where(notInArray(tables.adminArticles.id, newIds)).run();
      } else {
        tx.delete(tables.adminArticles).run();
      }

      normalized.forEach((item) => {
        const values = articleRowValues(item);
        tx.insert(tables.adminArticles)
          .values(values)
          .onConflictDoUpdate({ target: tables.adminArticles.id, set: values })
          .run();
      });
    });
  });

  return normalized;
}

export async function readContentProjects(options?: ContentStoreOptions): Promise<DomainProject[]> {
  return withDatabase(options, (db) =>
    db
      .select()
      .from(tables.adminProjects)
      .orderBy(desc(tables.adminProjects.date), desc(tables.adminProjects.id))
      .all()
      .map((row, index) => rowToProject(row, index))
      .filter((p): p is DomainProject => Boolean(p)),
  );
}

function projectRowValues(item: DomainProject) {
  return {
    id: item.id,
    title: item.title,
    category: item.category,
    tech: item.tech,
    url: item.url,
    description: item.description,
    image_data: item.imageData,
    tags: JSON.stringify(item.tags),
    date: item.date.toISOString(),
    updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
  };
}

export async function writeContentProjects(
  projects: unknown,
  options?: ContentStoreOptions,
): Promise<DomainProject[]> {
  const normalized = normalizeProjects(projects);

  withDatabase(options, (db) => {
    db.transaction((tx) => {
      const newIds = normalized.map((i) => i.id);
      if (newIds.length > 0) {
        tx.delete(tables.adminProjects).where(notInArray(tables.adminProjects.id, newIds)).run();
      } else {
        tx.delete(tables.adminProjects).run();
      }

      normalized.forEach((item) => {
        const values = projectRowValues(item);
        tx.insert(tables.adminProjects)
          .values(values)
          .onConflictDoUpdate({ target: tables.adminProjects.id, set: values })
          .run();
      });
    });
  });

  return normalized;
}

export async function readContentAbout(options?: ContentStoreOptions): Promise<DomainAbout> {
  return withDatabase(options, (db) => {
    const row = db.select().from(tables.adminAbout).limit(1).get();
    return row ? rowToAbout(row) : normalizeAbout({});
  });
}

export async function writeContentAbout(
  about: unknown,
  options?: ContentStoreOptions,
): Promise<DomainAbout> {
  const normalized = normalizeAbout(about);

  withDatabase(options, (db) => {
    const values = {
      id: "about",
      name: normalized.name,
      role: normalized.role,
      avatar: normalized.avatar,
      bio: normalized.bio,
      description: normalized.description,
      philosophy: JSON.stringify(normalized.philosophy),
      skills: JSON.stringify(normalized.skills),
      updated_at: normalized.updatedAt ? normalized.updatedAt.toISOString() : null,
    };
    db.insert(tables.adminAbout)
      .values(values)
      .onConflictDoUpdate({ target: tables.adminAbout.id, set: values })
      .run();
  });

  return normalized;
}

export async function readContentGallery(options?: ContentStoreOptions): Promise<DomainGallery[]> {
  return withDatabase(options, (db) =>
    db
      .select()
      .from(tables.adminGallery)
      .orderBy(desc(tables.adminGallery.date), desc(tables.adminGallery.id))
      .all()
      .map((row, index) => rowToGallery(row, index))
      .filter((g): g is DomainGallery => Boolean(g)),
  );
}

function galleryRowValues(item: DomainGallery) {
  return {
    id: item.id,
    title: item.title,
    image_data: item.imageData,
    description: item.description,
    category: item.category,
    tags: JSON.stringify(item.tags),
    date: item.date.toISOString(),
    updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
  };
}

export async function writeContentGallery(
  gallery: unknown,
  options?: ContentStoreOptions,
): Promise<DomainGallery[]> {
  const normalized = normalizeGallery(gallery);

  withDatabase(options, (db) => {
    db.transaction((tx) => {
      const newIds = normalized.map((i) => i.id);
      if (newIds.length > 0) {
        tx.delete(tables.adminGallery).where(notInArray(tables.adminGallery.id, newIds)).run();
      } else {
        tx.delete(tables.adminGallery).run();
      }

      normalized.forEach((item) => {
        const values = galleryRowValues(item);
        tx.insert(tables.adminGallery)
          .values(values)
          .onConflictDoUpdate({ target: tables.adminGallery.id, set: values })
          .run();
      });
    });
  });

  return normalized;
}

export async function readContentHome(options?: ContentStoreOptions): Promise<DomainHome> {
  return withDatabase(options, (db) => {
    const row = db.select().from(tables.adminHome).limit(1).get();
    return row ? rowToHome(row) : normalizeHome({});
  });
}

export async function writeContentHome(
  home: unknown,
  options?: ContentStoreOptions,
): Promise<DomainHome> {
  const normalized = normalizeHome(home);

  withDatabase(options, (db) => {
    const values = {
      id: "home",
      generated_date: normalized.generatedDate,
      guidance: normalized.guidance,
      hero_title: normalized.heroTitle,
      hero_lead: normalized.heroLead,
      quote_text: normalized.quoteText,
      quote_author: normalized.quoteAuthor,
      updated_at: normalized.updatedAt ? normalized.updatedAt.toISOString() : null,
    };
    db.insert(tables.adminHome)
      .values(values)
      .onConflictDoUpdate({ target: tables.adminHome.id, set: values })
      .run();
  });

  return normalized;
}
