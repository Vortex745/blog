import { test } from "vitest";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.ADMIN_PASSWORD = "test-admin-password";
process.env.ADMIN_USERNAME = "admin";
process.env.ADMIN_SECRET = "test-admin-secret";
process.env.SQLITE_DB_PATH = ":memory:";
process.env.UPLOAD_DIR = mkdtempSync(join(tmpdir(), "blog-upload-test-"));

import { ensureAdminUser, getAuth } from "@blog/core";
import { GET as articlesGet, PUT as articlesPut } from "../routes/api/articles";
import { GET as projectsGet, PUT as projectsPut } from "../routes/api/projects";
import { GET as aboutGet, PUT as aboutPut } from "../routes/api/about";
import { GET as galleryGet, PUT as galleryPut } from "../routes/api/gallery";
import { POST as uploadContentPost } from "../routes/api/upload/content";
import { GET as sitemapGet } from "../routes/sitemap-0[.]xml";

await ensureAdminUser();
const { headers } = await getAuth().api.signInUsername({
  body: { username: "admin", password: "test-admin-password" },
  returnHeaders: true,
});
const COOKIE = headers
  .getSetCookie()
  .filter((cookie) => cookie.includes("better-auth.session_token="))
  .map((cookie) => cookie.split(";")[0])
  .join("; ");
const AUTH = { "content-type": "application/json", cookie: COOKIE };

type RouteContext = Parameters<typeof articlesPut>[0];
function context(request: Request): RouteContext {
  return { request, url: new URL(request.url) } as unknown as RouteContext;
}

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("content APIs reject unauthenticated writes", async () => {
  const routes = [
    ["articles", articlesPut],
    ["projects", projectsPut],
    ["about", aboutPut],
    ["gallery", galleryPut],
  ] as const;

  for (const [name, handler] of routes) {
    const response = await handler(
      context(
        new Request("https://example.com/api/" + name, {
          method: "PUT",
          body: "[]",
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    assert.equal(response.status, 401, `${name} PUT must require admin auth`);
    const data = (await response.json()) as { ok: boolean };
    assert.equal(data.ok, false);
  }
});

test("articles round-trip with full-replace semantics", async () => {
  const read1 = await articlesGet(context(new Request("https://example.com/api/articles")));
  const initial = (await read1.json()) as { ok: boolean; storage: string; articles: unknown[] };
  assert.equal(initial.ok, true);
  assert.equal(initial.storage, "sqlite");

  const write1 = await articlesPut(
    context(
      new Request("https://example.com/api/articles", {
        method: "PUT",
        body: JSON.stringify([
          {
            id: "grape",
            title: "葡萄种植指南",
            content: "葡萄喜欢阳光。",
            tags: "种植",
            description: "种植入门",
          },
        ]),
        headers: AUTH,
      }),
    ),
  );
  assert.equal(write1.status, 200);
  const saved = (await write1.json()) as {
    ok: boolean;
    articles: Array<{ id: string; summary: string; tags: string[] }>;
  };
  assert.equal(saved.ok, true);
  assert.equal(saved.articles.length, 1);
  assert.equal(saved.articles[0].id, "grape");
  assert.equal(saved.articles[0].summary, "种植入门", "summary prefers description over content");
  assert.deepEqual(saved.articles[0].tags, ["种植"]);

  // PUT replaces the whole collection: writing two items drops the first write.
  const write2 = await articlesPut(
    context(
      new Request("https://example.com/api/articles", {
        method: "PUT",
        body: JSON.stringify({
          articles: [
            { id: "grape", title: "葡萄种植指南", content: "葡萄喜欢阳光。" },
            { id: "coffee", title: "咖啡冲煮入门", content: "手冲咖啡需要现磨豆。" },
          ],
        }),
        headers: AUTH,
      }),
    ),
  );
  const replaced = (await write2.json()) as { articles: unknown[] };
  assert.equal(replaced.articles.length, 2);

  const read2 = await articlesGet(context(new Request("https://example.com/api/articles")));
  assert.equal(((await read2.json()) as { articles: unknown[] }).articles.length, 2);
});

test("projects round-trip through the content store", async () => {
  const write = await projectsPut(
    context(
      new Request("https://example.com/api/projects", {
        method: "PUT",
        body: JSON.stringify({
          projects: [
            {
              id: "pi-cli",
              title: "PI 终端助手",
              description: "命令行里的 AI 助手",
              category: "工具",
              tech: "Node,CLI",
              githubUrl: "https://github.com/owner/pi-cli",
              url: "私有部署地址",
              date: "2026-06-02T00:00:00.000Z",
            },
            {
              id: "pi-web",
              title: "PI 网页工作台",
              description: "浏览器里的工作台",
              category: "Web",
              tech: "React",
              url: "demo.example.com/pi",
              date: "2026-06-01T00:00:00.000Z",
            },
          ],
        }),
        headers: AUTH,
      }),
    ),
  );
  const saved = (await write.json()) as {
    ok: boolean;
    projects: Array<{
      id: string;
      category: string;
      tech: string;
      githubUrl: string;
      url: string;
      demoUrl: string;
    }>;
  };
  assert.equal(saved.ok, true);
  assert.equal(saved.projects[0].id, "pi-cli");
  assert.equal(saved.projects[0].category, "工具");
  assert.equal(saved.projects[0].tech, "Node,CLI");
  assert.equal(saved.projects[0].githubUrl, "https://github.com/owner/pi-cli");
  assert.equal(saved.projects[0].url, "私有部署地址");
  assert.equal(saved.projects[0].demoUrl, "私有部署地址");
  assert.equal(saved.projects[1].githubUrl, "");
  assert.equal(saved.projects[1].url, "demo.example.com/pi");

  const read = await projectsGet(context(new Request("https://example.com/api/projects")));
  const loaded = (await read.json()) as {
    projects: Array<{ id: string; title: string; githubUrl: string; url: string; demoUrl: string }>;
  };
  assert.equal(loaded.projects[0].title, "PI 终端助手");
  assert.equal(loaded.projects[0].githubUrl, "https://github.com/owner/pi-cli");
  assert.equal(loaded.projects[0].url, "私有部署地址");
  assert.equal(loaded.projects[0].demoUrl, "私有部署地址");
  assert.equal(loaded.projects[1].githubUrl, "");
  assert.equal(loaded.projects[1].url, "demo.example.com/pi");
});

test("about content round-trip", async () => {
  const aboutWrite = await aboutPut(
    context(
      new Request("https://example.com/api/about", {
        method: "PUT",
        body: JSON.stringify({ about: { name: "测试站长", bio: "写代码，也写文字。" } }),
        headers: AUTH,
      }),
    ),
  );
  const aboutSaved = (await aboutWrite.json()) as { ok: boolean; about: { name: string } };
  assert.equal(aboutSaved.ok, true);
  assert.equal(aboutSaved.about.name, "测试站长");

  const aboutRead = await aboutGet(context(new Request("https://example.com/api/about")));
  assert.equal(
    ((await aboutRead.json()) as { about: { bio: string } }).about.bio,
    "写代码，也写文字。",
  );
});

test("gallery round-trip and image upload validation", async () => {
  const write = await galleryPut(
    context(
      new Request("https://example.com/api/gallery", {
        method: "PUT",
        body: JSON.stringify([{ id: "shot-1", title: "像素点", imageData: "/uploads/dot.png" }]),
        headers: AUTH,
      }),
    ),
  );
  const saved = (await write.json()) as {
    ok: boolean;
    gallery: Array<{ title: string; imageData: string }>;
  };
  assert.equal(saved.ok, true);
  assert.equal(saved.gallery[0].title, "像素点");
  assert.equal(saved.gallery[0].imageData, "/uploads/dot.png");

  const readGallery = await galleryGet(context(new Request("https://example.com/api/gallery")));
  const loadedGallery = (await readGallery.json()) as {
    ok: boolean;
    gallery: Array<{ title: string; imageData: string }>;
  };
  assert.equal(loadedGallery.ok, true);
  assert.equal(loadedGallery.gallery[0].imageData, "/uploads/dot.png");

  const unauthorized = await uploadContentPost(
    context(
      new Request("https://example.com/api/upload/content", {
        method: "POST",
        body: new FormData(),
      }),
    ),
  );
  assert.equal(unauthorized.status, 401);

  const missingField = await uploadContentPost(
    context(
      new Request("https://example.com/api/upload/content", {
        method: "POST",
        body: new FormData(),
        headers: { cookie: COOKIE },
      }),
    ),
  );
  assert.equal(missingField.status, 400);

  const wrongType = await uploadContentPost(
    context(
      new Request("https://example.com/api/upload/content", {
        method: "POST",
        body: (() => {
          const form = new FormData();
          form.append("image", new Blob(["not an image"], { type: "text/plain" }), "note.txt");
          return form;
        })(),
        headers: { cookie: COOKIE },
      }),
    ),
  );
  assert.equal(wrongType.status, 400);

  const accepted = await uploadContentPost(
    context(
      new Request("https://example.com/api/upload/content", {
        method: "POST",
        body: (() => {
          const form = new FormData();
          form.append("image", new Blob([PNG_1PX], { type: "image/png" }), "dot.png");
          return form;
        })(),
        headers: { cookie: COOKIE },
      }),
    ),
  );
  assert.equal(accepted.status, 200);
  const uploaded = (await accepted.json()) as { ok: boolean; image: { url: string } };
  assert.equal(uploaded.ok, true);
  assert.match(uploaded.image.url, /^\/uploads\/.+\.png$/);

  const spoofedPng = await uploadContentPost(
    context(
      new Request("https://example.com/api/upload/content", {
        method: "POST",
        body: (() => {
          const form = new FormData();
          form.append(
            "image",
            new Blob(["<script>alert(1)</script>"], { type: "image/png" }),
            "evil.png",
          );
          return form;
        })(),
        headers: { cookie: COOKIE },
      }),
    ),
  );
  assert.equal(spoofedPng.status, 400);
});

test("sitemap uses structured multi-digit numeric publicIds for articles and projects", async () => {
  await articlesPut(
    context(
      new Request("https://example.com/api/articles", {
        method: "PUT",
        body: JSON.stringify([
          {
            id: "中文标识",
            title: "中文文章",
            content: "正文",
            date: "2026-12-23T00:00:00.000Z",
          },
        ]),
        headers: AUTH,
      }),
    ),
  );
  await projectsPut(
    context(
      new Request("https://example.com/api/projects", {
        method: "PUT",
        body: JSON.stringify([
          {
            id: "中文项目",
            title: "中文项目",
            description: "项目说明",
            date: "2026-12-23T00:00:00.000Z",
          },
        ]),
        headers: AUTH,
      }),
    ),
  );
  const sitemap = await (await sitemapGet()).text();

  assert.match(sitemap, /\/articles\/20261223\d{2,}/);
  assert.match(sitemap, /\/projects\/20261223\d{2,}/);
  assert.equal(sitemap.includes("%25"), false);
  assert.equal(sitemap.includes("/articles/local-"), false);
});

test("content PUT routes return 400 on malformed JSON instead of 500", async () => {
  const routes = [
    ["articles", articlesPut],
    ["projects", projectsPut],
    ["about", aboutPut],
    ["gallery", galleryPut],
  ] as const;

  for (const [name, handler] of routes) {
    const response = await handler(
      context(
        new Request(`https://example.com/api/${name}`, {
          method: "PUT",
          body: "{not-json",
          headers: AUTH,
        }),
      ),
    );
    assert.equal(response.status, 400, `${name} PUT must return 400 on malformed JSON`);
    const data = (await response.json()) as { ok: boolean };
    assert.equal(data.ok, false);
  }
});
