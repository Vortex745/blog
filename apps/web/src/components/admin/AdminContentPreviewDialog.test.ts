import assert from "node:assert/strict";
import { createServerEntry } from "@tanstack/react-start/server";
import { describe, test } from "vitest";
import { buildPublicArticleHref, buildPublicProjectHref } from "../../lib/admin-content";
import { buildArticlePreviewData, buildProjectPreviewData } from "./AdminContentPreviewDialog";

describe("buildArticlePreviewData", () => {
  test("falls back title, placeholder html, date, and minimum reading minutes for empty drafts", () => {
    const data = buildArticlePreviewData({
      kind: "article",
      title: "   ",
      cover: "  ",
      tags: ["", "  "],
      content: "   ",
    });

    assert.equal(data.title, "未命名文章");
    assert.equal(data.cover, "");
    assert.deepEqual(data.tags, []);
    assert.equal(data.html, "<p>暂无正文内容。</p>");
    assert.deepEqual(data.toc, []);
    assert.equal(data.readingMinutes, 1);
    assert.equal(Number.isNaN(new Date(data.date).getTime()), false);
    assert.equal(data.updatedAt, undefined);
  });

  test("renders markdown tables, filters TOC strictly to h2-h3, and calculates readingMinutes", () => {
    const words = Array.from({ length: 481 }, (_, i) => `word${i}`).join(" ");
    const content = [
      "# 一级标题不应入目录",
      "## 核心架构",
      "### 子模块设计",
      "#### 四级标题不应入目录",
      "",
      "| 指标 | 数值 |",
      "| --- | --- |",
      "| 延迟 | 12ms |",
      "",
      words,
    ].join("\n");

    const data = buildArticlePreviewData({
      kind: "article",
      title: "  草稿文章  ",
      cover: "/uploads/cover.webp",
      tags: [" React ", "TypeScript", "React"],
      content,
      date: "2026-05-01T10:00:00.000Z",
      updatedAt: "2026-05-02T12:00:00.000Z",
    });

    assert.equal(data.title, "草稿文章");
    assert.equal(data.cover, "/uploads/cover.webp");
    assert.deepEqual(data.tags, ["React", "TypeScript"]);
    assert.equal(data.date, "2026-05-01T10:00:00.000Z");
    assert.equal(data.updatedAt, "2026-05-02T12:00:00.000Z");
    assert.equal(data.readingMinutes, 3);
    assert.deepEqual(data.toc, [
      { depth: 2, id: "preview-heading-2", text: "核心架构" },
      { depth: 3, id: "preview-heading-3", text: "子模块设计" },
    ]);
    assert.match(data.html, /<h2 id="preview-heading-2">核心架构<\/h2>/);
    assert.match(data.html, /<div class="markdown-table-wrap"><table>/);
    assert.match(data.html, /<td>12ms<\/td>/);
  });
});

describe("buildProjectPreviewData", () => {
  test("deduplicates category and techTags keeping category first, renders table, and allows http/https URLs", () => {
    const data = buildProjectPreviewData({
      kind: "project",
      title: "  博客预览器  ",
      cover: "/uploads/project.webp",
      category: "Web",
      techTags: ["React", "Web", "TanStack", "React"],
      url: "https://example.com/demo",
      description: "| 能力 | 状态 |\n| --- | --- |\n| 预览 | 完成 |",
      date: "2026-06-01T00:00:00.000Z",
    });

    assert.equal(data.title, "博客预览器");
    assert.equal(data.cover, "/uploads/project.webp");
    assert.deepEqual(data.tags, ["Web", "React", "TanStack"]);
    assert.equal(data.url, "https://example.com/demo");
    assert.equal(data.githubUrl, "");
    assert.deepEqual(data.links, [
      { kind: "web", label: "https://example.com/demo", href: "https://example.com/demo" },
    ]);
    assert.equal(data.date, "2026-06-01T00:00:00.000Z");
    assert.match(data.html, /<div class="markdown-table-wrap"><table>/);
    assert.match(data.html, /<th>能力<\/th>/);
  });

  test("rejects javascript: and invalid URLs and falls back empty title/description", () => {
    const xss = buildProjectPreviewData({
      kind: "project",
      title: "",
      category: "",
      techTags: [],
      url: "javascript:alert(1)",
      description: "   ",
    });
    assert.equal(xss.title, "未命名项目");
    assert.equal(xss.url, "");
    assert.equal(xss.githubUrl, "");
    assert.deepEqual(xss.links, []);
    assert.equal(xss.html, "<p>暂无项目说明。</p>");
    assert.deepEqual(xss.tags, []);
    assert.equal(Number.isNaN(new Date(xss.date).getTime()), false);

    const invalid = buildProjectPreviewData({
      kind: "project",
      title: "坏链接项目",
      category: "工具",
      techTags: ["CLI"],
      url: "https://",
      description: "说明",
    });
    assert.equal(invalid.url, "");
    assert.deepEqual(invalid.links, [{ kind: "web", label: "https://", href: null }]);

    const relative = buildProjectPreviewData({
      kind: "project",
      title: "相对链接项目",
      category: "工具",
      techTags: [],
      url: "/admin/projects",
      description: "说明",
    });
    assert.equal(relative.url, "");
    assert.deepEqual(relative.links, [{ kind: "web", label: "/admin/projects", href: null }]);

    const httpOk = buildProjectPreviewData({
      kind: "project",
      title: "本地演示",
      category: "Web",
      techTags: [],
      url: "http://localhost:3000/app",
      description: "说明",
    });
    assert.equal(httpOk.url, "http://localhost:3000/app");
    assert.deepEqual(httpOk.links, [
      { kind: "web", label: "http://localhost:3000/app", href: "http://localhost:3000/app" },
    ]);
  });

  test("resolves githubUrl, normalizes bare domains, and preserves arbitrary non-URL link labels", () => {
    const dual = buildProjectPreviewData({
      kind: "project",
      title: "双链接项目",
      category: "开源",
      techTags: ["TypeScript"],
      githubUrl: "github.com/owner/repo",
      url: "demo.example.com/app",
      description: "说明",
    });
    assert.equal(dual.githubUrl, "https://github.com/owner/repo");
    assert.equal(dual.url, "https://demo.example.com/app");
    assert.deepEqual(dual.links, [
      { kind: "github", label: "github.com/owner/repo", href: "https://github.com/owner/repo" },
      { kind: "web", label: "demo.example.com/app", href: "https://demo.example.com/app" },
    ]);

    const plainText = buildProjectPreviewData({
      kind: "project",
      title: "内网项目",
      category: "工具",
      techTags: ["CLI"],
      githubUrl: "javascript:alert(1)",
      url: "内部预览地址",
      description: "说明",
    });
    assert.equal(plainText.githubUrl, "");
    assert.equal(plainText.url, "");
    assert.deepEqual(plainText.links, [{ kind: "web", label: "内部预览地址", href: null }]);
  });
});

describe("buildPublicArticleHref & buildPublicProjectHref", () => {
  const { fetch: renderLinks } = createServerEntry({
    fetch: () =>
      Response.json([
        buildPublicArticleHref({ id: "post 1/a", title: "标题" }, 0),
        buildPublicArticleHref({ id: "  ", title: "中文标题" }, 1),
        buildPublicArticleHref({ id: "", title: "" }, 4),
        buildPublicProjectHref({ id: "proj#2", title: "项目" }, 0),
        buildPublicProjectHref({ id: undefined, title: "我的项目" }, 2),
        buildPublicProjectHref({}, 7),
      ]),
  });

  test("prefers structured numeric publicId and falls back to local-* token for legacy items", async () => {
    const { fetch: renderPublicIds } = createServerEntry({
      fetch: () =>
        Response.json([
          buildPublicArticleHref({ publicId: "2026122301", id: "post-a", title: "标题" }, 0),
          buildPublicProjectHref({ publicId: "2026122302", id: "proj-b", title: "项目" }, 0),
        ]),
    });
    const publicRes = await renderPublicIds(new Request("http://127.0.0.1:4321/admin"));
    assert.deepEqual(await publicRes.json(), ["/articles/2026122301", "/projects/2026122302"]);

    const response = await renderLinks(new Request("http://127.0.0.1:4321/admin"));
    assert.deepEqual(await response.json(), [
      "/articles/local-post%201%2Fa",
      `/articles/local-${encodeURIComponent("中文标题")}`,
      "/articles/local-4",
      "/projects/local-proj%232",
      `/projects/local-${encodeURIComponent("我的项目")}`,
      "/projects/local-7",
    ]);
  });

  test("links published detail pages to the blog from the admin host", async () => {
    const response = await renderLinks(new Request("https://admin.zijin.online/admin"));
    const links = await response.json();
    assert.equal(links[0], "https://blog.zijin.online/articles/local-post%201%2Fa");
    assert.equal(links[3], "https://blog.zijin.online/projects/local-proj%232");
  });
});
