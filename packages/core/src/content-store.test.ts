import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { ensureBlogSchema } from "./db/ensure-schema";
import { closeSharedDatabases } from "./db/sqlite";
import {
  readContentArticles,
  writeContentArticles,
  readContentProjects,
  writeContentProjects,
  readContentAbout,
  writeContentAbout,
  readContentGallery,
  writeContentGallery,
} from "./content-store";

const testArticles: unknown[] = [
  {
    id: "a1",
    title: "First Article",
    content: "Content one",
    description: "Desc one",
    coverImage: "",
    tags: ["tech"],
    date: "2026-06-01T00:00:00.000Z",
  },
  {
    id: "a2",
    title: "Second Article",
    content: "Content two",
    description: "Desc two",
    coverImage: "",
    tags: ["life"],
    date: "2026-06-02T00:00:00.000Z",
  },
];

test("readContentArticles returns articles written by writeContentArticles with shared DB", async () => {
  const dbPath = ":memory:";

  await writeContentArticles(testArticles, { dbPath });

  const articles = await readContentArticles({ dbPath });

  assert.equal(articles.length, 2);
  assert.equal(articles[0].title, "Second Article", "should be ordered by date desc");
  assert.equal(articles[1].title, "First Article");
});

test("readContentArticles and readContentAbout share the same db connection", async () => {
  const dbPath = ":memory:";

  // Write articles first
  await writeContentArticles(testArticles, { dbPath });

  // Read articles and about — both should work with the same in-memory DB
  const [articles, about] = await Promise.all([
    readContentArticles({ dbPath }),
    readContentAbout({ dbPath }),
  ]);

  assert.equal(articles.length, 2, "articles should be readable");
  assert.equal(typeof about.name, "string", "about should return a valid object");
  assert.equal(about.name, "", "empty about should have empty name");
});

test("writeContentArticles with empty array returns empty result", async () => {
  const result = await writeContentArticles([], { dbPath: ":memory:" });
  assert.equal(result.length, 0);
});

test("writeContentArticles replaces existing articles (UPSERT behavior)", async () => {
  const dbPath = ":memory:";

  // Write initial articles
  await writeContentArticles(testArticles, { dbPath });
  const first = await readContentArticles({ dbPath });
  assert.equal(first.length, 2);

  // Write a different set: update a1, remove a2, add a3
  const updatedArticles: unknown[] = [
    {
      id: "a1",
      title: "Updated First",
      content: "Updated content",
      description: "Updated desc",
      coverImage: "",
      tags: ["updated"],
      date: "2026-06-03T00:00:00.000Z",
    },
    {
      id: "a3",
      title: "Third Article",
      content: "Content three",
      description: "Desc three",
      coverImage: "",
      tags: ["new"],
      date: "2026-06-04T00:00:00.000Z",
    },
  ];

  await writeContentArticles(updatedArticles, { dbPath });
  const result = await readContentArticles({ dbPath });

  assert.equal(result.length, 2, "should have 2 articles after replace");
  assert.equal(result[0].title, "Third Article", "a3 should be first by date");
  assert.equal(result[1].title, "Updated First", "a1 should be updated");
  // a2 should be gone
  assert.equal(
    result.find((a) => a.id === "a2"),
    undefined,
    "a2 should be removed",
  );
});

test("writeContentAbout replaces existing about (single-row UPSERT)", async () => {
  const dbPath = ":memory:";

  // Write initial about
  await writeContentAbout({ name: "Alice", role: "Dev" }, { dbPath });
  const first = await readContentAbout({ dbPath });
  assert.equal(first.name, "Alice");

  // Replace with new about
  await writeContentAbout({ name: "Bob", role: "Designer" }, { dbPath });
  const second = await readContentAbout({ dbPath });
  assert.equal(second.name, "Bob", "about should be replaced, not duplicated");
});

test("writeContentProjects and readContentProjects round-trip githubUrl and arbitrary url", async () => {
  const db = new Database(":memory:");
  try {
    ensureBlogSchema(db);
    await writeContentProjects(
      [
        {
          id: "p1",
          title: "Dual Link Project",
          category: "工具",
          tech: "TypeScript",
          githubUrl: "https://github.com/owner/repo",
          url: "内部站点",
          description: "Dual links",
          date: "2026-06-02T00:00:00.000Z",
        },
        {
          id: "p2",
          title: "Bare Domain Project",
          category: "Web",
          tech: "React",
          githubUrl: "github.com/owner/bare",
          url: "demo.example.com/path",
          description: "Bare domain",
          date: "2026-06-01T00:00:00.000Z",
        },
      ],
      { db },
    );

    const projects = await readContentProjects({ db });
    assert.equal(projects.length, 2);
    assert.equal(projects[0].id, "p1");
    assert.equal(projects[0].githubUrl, "https://github.com/owner/repo");
    assert.equal(projects[0].url, "内部站点");
    assert.equal(projects[0].demoUrl, "内部站点");
    assert.equal(projects[1].id, "p2");
    assert.equal(projects[1].githubUrl, "github.com/owner/bare");
    assert.equal(projects[1].url, "demo.example.com/path");
    assert.equal(projects[1].demoUrl, "demo.example.com/path");
  } finally {
    db.close();
  }
});

test("gallery whole-list writes preserve only matching legacy image URLs", async () => {
  const db = new Database(":memory:");
  try {
    ensureBlogSchema(db);
    const legacyImages = {
      relative: "./images/photo.png",
      "protocol-relative": "//cdn.example.com/photo.jpg",
      " padded-id ": "./images/padded.png",
      "padded-id": "./images/unpadded.png",
    };
    const blockedImage = "javascript:alert(1)";
    const insert = db.prepare(
      "INSERT INTO admin_gallery (id, title, image_data, date) VALUES (?, ?, ?, ?)",
    );
    for (const [id, url] of Object.entries({ ...legacyImages, blocked: blockedImage })) {
      insert.run(id, id, url, "2026-06-01T00:00:00.000Z");
    }

    const before = await readContentGallery({ db });
    const addedImage = "/uploads/Photo.png?width=100#original";
    const saved = await writeContentGallery(
      [...before, { id: " added ", title: "Added", imageData: addedImage }],
      { db },
    );
    const after = await readContentGallery({ db });
    const imagesById = (items: typeof before) =>
      Object.fromEntries(items.map(({ id, imageData }) => [id, imageData]));
    assert.deepEqual(
      { read: imagesById(before), saved: imagesById(saved), reread: imagesById(after) },
      {
        read: { ...legacyImages, blocked: "" },
        saved: { ...legacyImages, blocked: "", added: addedImage },
        reread: { ...legacyImages, blocked: "", added: addedImage },
      },
    );

    insert.run("active", "Active", blockedImage, "2026-06-01T00:00:00.000Z");
    insert.run("no-id", "No ID", legacyImages.relative, "2026-06-01T00:00:00.000Z");
    insert.run("42", "Numeric ID", legacyImages.relative, "2026-06-01T00:00:00.000Z");
    const rejected = await writeContentGallery(
      [
        null,
        { title: "no-id", imageData: legacyImages.relative },
        { id: "relative", title: "Changed relative", imageData: "./images/replacement.png" },
        {
          id: "protocol-relative",
          title: "Changed host",
          imageData: "//cdn.example.com/replacement.jpg",
        },
        { id: "copy", title: "New with same URL", imageData: legacyImages["protocol-relative"] },
        { id: 42, title: "Numeric ID", imageData: legacyImages.relative },
        { id: "active", title: "Persisted active URL", imageData: blockedImage },
      ],
      { db },
    );
    assert.deepEqual(imagesById(rejected), {
      "42": "",
      "no-id": "",
      relative: "",
      "protocol-relative": "",
      copy: "",
      active: "",
    });
  } finally {
    db.close();
  }
});

test("ensureBlogSchema upgrades legacy admin_projects once without rewriting future url values", async () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      create table admin_projects (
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
    `);

    const insert = db.prepare(`
      insert into admin_projects (id, title, category, tech, url, description, image_data, tags, date, updated_at)
      values (?, ?, '', '', ?, '', '', '[]', ?, null)
    `);
    insert.run(
      "legacy-gh",
      "Legacy GitHub",
      "https://github.com/owner/repo",
      "2026-06-03T00:00:00.000Z",
    );
    insert.run(
      "legacy-gh-www",
      "Legacy GitHub WWW",
      "http://www.github.com/owner/second",
      "2026-06-02T00:00:00.000Z",
    );
    insert.run("legacy-web", "Legacy Web", "https://demo.example.com", "2026-06-01T00:00:00.000Z");

    ensureBlogSchema(db);

    const migrated = await readContentProjects({ db });
    const byId = new Map(migrated.map((item) => [item.id, item]));
    assert.equal(byId.get("legacy-gh")?.githubUrl, "https://github.com/owner/repo");
    assert.equal(byId.get("legacy-gh")?.url, "");
    assert.equal(byId.get("legacy-gh-www")?.githubUrl, "http://www.github.com/owner/second");
    assert.equal(byId.get("legacy-gh-www")?.url, "");
    assert.equal(byId.get("legacy-web")?.githubUrl, "");
    assert.equal(byId.get("legacy-web")?.url, "https://demo.example.com");

    await writeContentProjects(
      [
        {
          id: "future-gh-in-url",
          title: "Intentional GitHub In URL",
          githubUrl: "",
          url: "https://github.com/owner/intentional-in-url",
          description: "User intentionally set url",
          date: "2026-06-04T00:00:00.000Z",
        },
      ],
      { db },
    );

    ensureBlogSchema(db);

    const afterRerun = await readContentProjects({ db });
    assert.equal(afterRerun.length, 1);
    assert.equal(afterRerun[0].id, "future-gh-in-url");
    assert.equal(afterRerun[0].url, "https://github.com/owner/intentional-in-url");
    assert.equal(afterRerun[0].githubUrl, "");
  } finally {
    db.close();
  }
});

test("snapshot cache invalidates on raw SQL writes and external SQLite connection commits", async () => {
  const dir = mkdtempSync(join(tmpdir(), "blog-cache-test-"));
  const dbPath = join(dir, "cache.sqlite");
  try {
    await writeContentArticles(
      [{ id: "a1", title: "Initial", content: "v1", date: "2026-06-01T00:00:00.000Z" }],
      { dbPath },
    );
    assert.equal((await readContentArticles({ dbPath }))[0].title, "Initial");

    const ext = new Database(dbPath);
    try {
      ext.prepare("UPDATE admin_articles SET title = ? WHERE id = ?").run("External Update", "a1");
    } finally {
      ext.close();
    }

    const afterExternal = await readContentArticles({ dbPath });
    assert.equal(afterExternal[0].title, "External Update");
  } finally {
    closeSharedDatabases();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("assigns immutable YYYYMMDDNN publicIds, never reuses deleted codes, and backfills legacy rows", async () => {
  const db = new Database(":memory:");
  try {
    db.exec(`
      CREATE TABLE admin_articles (
        id text primary key,
        title text not null default '',
        content text not null default '',
        description text not null default '',
        cover_image text not null default '',
        tags text not null default '[]',
        date text not null,
        updated_at text
      );
      INSERT INTO admin_articles (id, title, content, date) VALUES
        ('old-2', 'Second', 'body', '2026-12-23T05:00:00.000Z'),
        ('old-1', 'First', 'body', '2026-12-23T01:00:00.000Z');
    `);
    ensureBlogSchema(db);
    const backfilled = await readContentArticles({ db });
    const byId = new Map(backfilled.map((item) => [item.id, item]));
    assert.equal(byId.get("old-1")?.publicId, "2026122301");
    assert.equal(byId.get("old-1")?.href, "/articles/2026122301");
    assert.equal(byId.get("old-2")?.publicId, "2026122302");
    assert.equal(byId.get("old-2")?.href, "/articles/2026122302");

    // Delete old-2 and add a new article on the same UTC date: must receive 03, not reuse 02.
    // Edit old-1 title: must preserve 2026122301.
    const saved = await writeContentArticles(
      [
        {
          id: "old-1",
          title: "First Renamed",
          content: "body updated",
          date: "2026-12-23T01:00:00.000Z",
        },
        {
          id: "new-3",
          title: "Third",
          content: "body",
          date: "2026-12-23T09:00:00.000Z",
        },
      ],
      { db },
    );
    const savedById = new Map(saved.map((item) => [item.id, item]));
    assert.equal(savedById.get("old-1")?.publicId, "2026122301");
    assert.equal(savedById.get("new-3")?.publicId, "2026122303");
    assert.equal(savedById.get("new-3")?.href, "/articles/2026122303");

    const projects = await writeContentProjects(
      [
        {
          id: "proj-1",
          title: "Project One",
          description: "desc",
          date: "2026-12-23T02:00:00.000Z",
        },
      ],
      { db },
    );
    assert.equal(projects[0].publicId, "2026122301");
    assert.equal(projects[0].href, "/projects/2026122301");
  } finally {
    db.close();
  }
});
