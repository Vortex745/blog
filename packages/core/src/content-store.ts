import type Database from "better-sqlite3";
import {
  asDrizzle,
  getDatabaseRevision,
  getSharedDatabase,
  sqliteStorageConfigured,
  type BlogDatabase,
  type DrizzleBlogDatabase,
} from "./db/sqlite";
import { allocatePublicId, ensureCounterAtLeast } from "./db/ensure-schema";
import { profile } from "./data/profile";
import type { DomainArticle, DomainProject, DomainAbout, DomainGallery } from "./domain-types";
import {
  buildPublicItemHref,
  normalizeDomainArticle,
  normalizeDomainProject,
  normalizeDomainAbout,
  normalizeDomainGallery,
} from "./domain-types";

export type {
  DomainArticle as ContentArticle,
  DomainProject as ContentProject,
  DomainAbout as ContentAbout,
  DomainGallery as ContentGallery,
};

export type ContentStoreOptions = {
  db?: BlogDatabase;
  dbPath?: string;
};

export type DrizzleContentDatabase = DrizzleBlogDatabase;

type ArticleRow = {
  id: string;
  public_id: string;
  title: string;
  content: string;
  description: string;
  cover_image: string;
  tags: string;
  date: string;
  updated_at: string | null;
};

type ProjectRow = {
  id: string;
  public_id: string;
  title: string;
  category: string;
  tech: string;
  url: string;
  github_url: string;
  description: string;
  image_data: string;
  tags: string;
  date: string;
  updated_at: string | null;
};

type AboutRow = {
  id: string;
  name: string;
  role: string;
  avatar: string;
  bio: string;
  description: string;
  philosophy: string;
  skills: string;
  updated_at: string | null;
};

type GalleryRow = {
  id: string;
  title: string;
  image_data: string;
  description: string;
  category: string;
  tags: string;
  date: string;
  updated_at: string | null;
};

type PreparedStatements = {
  hasAny: Database.Statement<[], { total: number }>;
  selectArticles: Database.Statement<[], ArticleRow>;
  upsertArticle: Database.Statement;
  selectProjects: Database.Statement<[], ProjectRow>;
  upsertProject: Database.Statement;
  selectAbout: Database.Statement<[], AboutRow>;
  upsertAbout: Database.Statement;
  selectGallery: Database.Statement<[], GalleryRow>;
  matchGalleryImage: Database.Statement<[string, string]>;
  upsertGallery: Database.Statement;
};

type ContentSnapshot = {
  rev: string;
  hasAny?: boolean;
  articles?: DomainArticle[];
  projects?: DomainProject[];
  about?: DomainAbout;
  gallery?: DomainGallery[];
};

const stmtCache = new WeakMap<BlogDatabase, PreparedStatements>();
const snapshotCache = new WeakMap<BlogDatabase, ContentSnapshot>();

function resolveDb(options?: ContentStoreOptions): BlogDatabase {
  return options?.db ?? getSharedDatabase({ dbPath: options?.dbPath });
}

function getStatements(db: BlogDatabase): PreparedStatements {
  let stmts = stmtCache.get(db);
  if (stmts) return stmts;
  stmts = {
    hasAny: db.prepare(`SELECT
      (SELECT count(*) FROM admin_articles) +
      (SELECT count(*) FROM admin_projects) +
      (SELECT count(*) FROM admin_about) +
      (SELECT count(*) FROM admin_gallery) AS total`),
    selectArticles: db.prepare("SELECT * FROM admin_articles ORDER BY date DESC, id DESC"),
    upsertArticle: db.prepare(`INSERT INTO admin_articles
      (id, public_id, title, content, description, cover_image, tags, date, updated_at)
      VALUES (@id, @public_id, @title, @content, @description, @cover_image, @tags, @date, @updated_at)
      ON CONFLICT(id) DO UPDATE SET
        public_id=CASE WHEN admin_articles.public_id != '' THEN admin_articles.public_id ELSE excluded.public_id END,
        title=excluded.title, content=excluded.content, description=excluded.description,
        cover_image=excluded.cover_image, tags=excluded.tags, date=excluded.date, updated_at=excluded.updated_at`),
    selectProjects: db.prepare("SELECT * FROM admin_projects ORDER BY date DESC, id DESC"),
    upsertProject: db.prepare(`INSERT INTO admin_projects
      (id, public_id, title, category, tech, url, github_url, description, image_data, tags, date, updated_at)
      VALUES (@id, @public_id, @title, @category, @tech, @url, @github_url, @description, @image_data, @tags, @date, @updated_at)
      ON CONFLICT(id) DO UPDATE SET
        public_id=CASE WHEN admin_projects.public_id != '' THEN admin_projects.public_id ELSE excluded.public_id END,
        title=excluded.title, category=excluded.category, tech=excluded.tech, url=excluded.url,
        github_url=excluded.github_url, description=excluded.description, image_data=excluded.image_data,
        tags=excluded.tags, date=excluded.date, updated_at=excluded.updated_at`),
    selectAbout: db.prepare("SELECT * FROM admin_about LIMIT 1"),
    upsertAbout: db.prepare(`INSERT INTO admin_about
      (id, name, role, avatar, bio, description, philosophy, skills, updated_at)
      VALUES (@id, @name, @role, @avatar, @bio, @description, @philosophy, @skills, @updated_at)
      ON CONFLICT(id) DO UPDATE SET
        name=excluded.name, role=excluded.role, avatar=excluded.avatar, bio=excluded.bio,
        description=excluded.description, philosophy=excluded.philosophy, skills=excluded.skills,
        updated_at=excluded.updated_at`),
    selectGallery: db.prepare("SELECT * FROM admin_gallery ORDER BY date DESC, id DESC"),
    matchGalleryImage: db.prepare("SELECT 1 FROM admin_gallery WHERE id = ? AND image_data = ?"),
    upsertGallery: db.prepare(`INSERT INTO admin_gallery
      (id, title, image_data, description, category, tags, date, updated_at)
      VALUES (@id, @title, @image_data, @description, @category, @tags, @date, @updated_at)
      ON CONFLICT(id) DO UPDATE SET
        title=excluded.title, image_data=excluded.image_data, description=excluded.description,
        category=excluded.category, tags=excluded.tags, date=excluded.date, updated_at=excluded.updated_at`),
  };
  stmtCache.set(db, stmts);
  return stmts;
}

function getSnapshot(db: BlogDatabase): ContentSnapshot {
  const rev = getDatabaseRevision(db);
  let snap = snapshotCache.get(db);
  if (!snap || snap.rev !== rev) {
    snap = { rev };
    snapshotCache.set(db, snap);
  }
  return snap;
}

export function getContentRevision(options?: ContentStoreOptions): string {
  return getDatabaseRevision(resolveDb(options));
}

export function storageConfigured(): boolean {
  return sqliteStorageConfigured();
}

export function hasAnyContent(options?: ContentStoreOptions): boolean {
  const db = resolveDb(options);
  const snap = getSnapshot(db);
  if (snap.hasAny !== undefined) return snap.hasAny;
  const row = getStatements(db).hasAny.get();
  snap.hasAny = (row?.total ?? 0) > 0;
  return snap.hasAny;
}

function extractEnvelopeList(value: unknown, key: string): unknown[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    const nested = (value as Record<string, unknown>)[key];
    if (Array.isArray(nested)) return nested;
  }
  return [];
}

export function normalizeArticles(value: unknown): DomainArticle[] {
  return extractEnvelopeList(value, "articles")
    .map((article, index) => normalizeDomainArticle(article, index))
    .filter((article): article is DomainArticle => Boolean(article));
}

export function normalizeProjects(value: unknown): DomainProject[] {
  return extractEnvelopeList(value, "projects")
    .map((project, index) => normalizeDomainProject(project, index))
    .filter((project): project is DomainProject => Boolean(project));
}

export function normalizeAbout(value: unknown): DomainAbout {
  return normalizeDomainAbout(value, profile);
}

export function normalizeGallery(
  value: unknown,
  matchesPersistedImage?: (id: string, imageData: string) => boolean,
): DomainGallery[] {
  return extractEnvelopeList(value, "gallery")
    .map((item, index) => normalizeDomainGallery(item, index, matchesPersistedImage))
    .filter((item): item is DomainGallery => Boolean(item));
}

function rowToArticle(row: ArticleRow, index: number): DomainArticle | null {
  return normalizeDomainArticle(
    {
      id: row.id,
      publicId: row.public_id,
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
      publicId: row.public_id,
      title: row.title,
      category: row.category,
      tech: row.tech,
      url: row.url,
      githubUrl: row.github_url,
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
    (id, imageData) => id === row.id && imageData === row.image_data,
  );
}

function replaceCollection<T extends { id: string }>(
  db: BlogDatabase,
  tableName: "admin_articles" | "admin_projects" | "admin_gallery",
  items: readonly T[],
  upsertStmt: Database.Statement,
  toParams: (item: T) => Record<string, string | null>,
): void {
  const runTxn = db.transaction(() => {
    if (items.length === 0) {
      db.exec(`DELETE FROM ${tableName}`);
      return;
    }

    const keepIds = new Set(items.map((item) => item.id));
    const existingRows = db.prepare(`SELECT id FROM ${tableName}`).all() as Array<{ id: string }>;
    const toDelete = existingRows.filter((row) => !keepIds.has(row.id));
    if (toDelete.length > 0) {
      const deleteStmt = db.prepare(`DELETE FROM ${tableName} WHERE id = ?`);
      for (const row of toDelete) {
        deleteStmt.run(row.id);
      }
    }

    for (const item of items) {
      upsertStmt.run(toParams(item));
    }
  });
  runTxn();
  snapshotCache.delete(db);
}

export async function readContentArticles(options?: ContentStoreOptions): Promise<DomainArticle[]> {
  const db = resolveDb(options);
  const snap = getSnapshot(db);
  if (!snap.articles) {
    snap.articles = getStatements(db)
      .selectArticles.all()
      .map((row, index) => rowToArticle(row, index))
      .filter((a): a is DomainArticle => Boolean(a));
  }
  return snap.articles.slice();
}

function assignCollectionPublicIds<
  T extends { id: string; publicId: string; date: Date; href: string },
>(db: BlogDatabase, kind: "article" | "project", items: readonly T[]): T[] {
  const tableName = kind === "article" ? "admin_articles" : "admin_projects";
  const collection = kind === "article" ? "articles" : "projects";
  const existingRows = db.prepare(`SELECT id, public_id FROM ${tableName}`).all() as Array<{
    id: string;
    public_id: string;
  }>;
  const existingById = new Map(existingRows.map((row) => [row.id, row.public_id]));
  const claimed = new Set(existingRows.map((row) => row.public_id).filter(Boolean));

  return items.map((item, index) => {
    const existing = existingById.get(item.id);
    if (existing) {
      return {
        ...item,
        publicId: existing,
        href: buildPublicItemHref(collection, { publicId: existing, id: item.id }, index),
      };
    }
    if (item.publicId && !claimed.has(item.publicId)) {
      claimed.add(item.publicId);
      ensureCounterAtLeast(db, kind, item.publicId);
      return {
        ...item,
        href: buildPublicItemHref(collection, { publicId: item.publicId, id: item.id }, index),
      };
    }
    let nextId = allocatePublicId(db, kind, item.date);
    while (claimed.has(nextId)) {
      nextId = allocatePublicId(db, kind, item.date);
    }
    claimed.add(nextId);
    return {
      ...item,
      publicId: nextId,
      href: buildPublicItemHref(collection, { publicId: nextId, id: item.id }, index),
    };
  });
}

export async function writeContentArticles(
  articles: unknown,
  options?: ContentStoreOptions,
): Promise<DomainArticle[]> {
  const normalized = normalizeArticles(articles);
  const db = resolveDb(options);
  let assigned: DomainArticle[] = normalized;
  const runTxn = db.transaction(() => {
    assigned = assignCollectionPublicIds(db, "article", normalized);
    replaceCollection(db, "admin_articles", assigned, getStatements(db).upsertArticle, (item) => ({
      id: item.id,
      public_id: item.publicId,
      title: item.title,
      content: item.content,
      description: item.description,
      cover_image: item.coverImage,
      tags: JSON.stringify(item.tags),
      date: item.date.toISOString(),
      updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
    }));
  });
  runTxn();
  return assigned;
}

export async function readContentProjects(options?: ContentStoreOptions): Promise<DomainProject[]> {
  const db = resolveDb(options);
  const snap = getSnapshot(db);
  if (!snap.projects) {
    snap.projects = getStatements(db)
      .selectProjects.all()
      .map((row, index) => rowToProject(row, index))
      .filter((p): p is DomainProject => Boolean(p));
  }
  return snap.projects.slice();
}

export async function writeContentProjects(
  projects: unknown,
  options?: ContentStoreOptions,
): Promise<DomainProject[]> {
  const normalized = normalizeProjects(projects);
  const db = resolveDb(options);
  let assigned: DomainProject[] = normalized;
  const runTxn = db.transaction(() => {
    assigned = assignCollectionPublicIds(db, "project", normalized);
    replaceCollection(db, "admin_projects", assigned, getStatements(db).upsertProject, (item) => ({
      id: item.id,
      public_id: item.publicId,
      title: item.title,
      category: item.category,
      tech: item.tech,
      url: item.url,
      github_url: item.githubUrl,
      description: item.description,
      image_data: item.imageData,
      tags: JSON.stringify(item.tags),
      date: item.date.toISOString(),
      updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
    }));
  });
  runTxn();
  return assigned;
}

export async function readContentAbout(options?: ContentStoreOptions): Promise<DomainAbout> {
  const db = resolveDb(options);
  const snap = getSnapshot(db);
  if (!snap.about) {
    const row = getStatements(db).selectAbout.get();
    snap.about = row ? rowToAbout(row) : normalizeAbout({});
  }
  return snap.about;
}

export async function writeContentAbout(
  about: unknown,
  options?: ContentStoreOptions,
): Promise<DomainAbout> {
  const normalized = normalizeAbout(about);
  const db = resolveDb(options);
  getStatements(db).upsertAbout.run({
    id: "about",
    name: normalized.name,
    role: normalized.role,
    avatar: normalized.avatar,
    bio: normalized.bio,
    description: normalized.description,
    philosophy: JSON.stringify(normalized.philosophy),
    skills: JSON.stringify(normalized.skills),
    updated_at: normalized.updatedAt ? normalized.updatedAt.toISOString() : null,
  });
  snapshotCache.delete(db);
  return normalized;
}

export async function readContentGallery(options?: ContentStoreOptions): Promise<DomainGallery[]> {
  const db = resolveDb(options);
  const snap = getSnapshot(db);
  if (!snap.gallery) {
    snap.gallery = getStatements(db)
      .selectGallery.all()
      .map((row, index) => rowToGallery(row, index))
      .filter((g): g is DomainGallery => Boolean(g));
  }
  return snap.gallery.slice();
}

export async function writeContentGallery(
  gallery: unknown,
  options?: ContentStoreOptions,
): Promise<DomainGallery[]> {
  const db = resolveDb(options);
  const { matchGalleryImage, upsertGallery } = getStatements(db);
  const normalized = normalizeGallery(gallery, (id, imageData) =>
    Boolean(matchGalleryImage.get(id, imageData)),
  );
  replaceCollection(db, "admin_gallery", normalized, upsertGallery, (item) => ({
    id: item.id,
    title: item.title,
    image_data: item.imageData,
    description: item.description,
    category: item.category,
    tags: JSON.stringify(item.tags),
    date: item.date.toISOString(),
    updated_at: item.updatedAt ? item.updatedAt.toISOString() : null,
  }));
  return normalized;
}

export { asDrizzle };
