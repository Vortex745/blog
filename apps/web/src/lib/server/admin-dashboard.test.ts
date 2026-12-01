import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { normalizeAbout, normalizeArticles, normalizeGallery, normalizeProjects } from "@blog/core";
import { buildAdminDashboardSummary } from "./admin-dashboard";

describe("buildAdminDashboardSummary", () => {
  const fixedNow = new Date("2026-11-24T10:00:00+08:00");

  test("handles empty database cleanly with zero metrics and 12 monthly buckets", () => {
    const summary = buildAdminDashboardSummary({
      articles: [],
      projects: [],
      gallery: [],
      about: normalizeAbout({ name: "", bio: "", skills: [], philosophy: [] }),
      llmBaseUrl: "",
      llmModel: "",
      llmApiKeyPresent: false,
      visitorChatConfigured: false,
      uploads: { fileCount: 0, totalBytes: 0 },
      now: fixedNow,
    });

    assert.equal(summary.counts.articles, 0);
    assert.equal(summary.counts.projects, 0);
    assert.equal(summary.counts.gallery, 0);
    assert.equal(summary.counts.totalItems, 0);
    assert.equal(summary.counts.totalWords, 0);
    assert.equal(summary.monthlySeries.length, 12);
    assert.equal(summary.monthlySeries[11]?.id, "2026-11");
    assert.equal(summary.monthlySeries[0]?.id, "2025-12");
    assert.equal(summary.health.llmConfigured, false);
    assert.equal(summary.health.visitorChatConfigured, false);
    assert.equal(summary.recentActivity.length, 0);
    assert.equal(summary.topTags.length, 0);
  });

  test("aggregates real counts, scopes, health checks, tags, and masked host safely", () => {
    const articles = normalizeArticles([
      {
        id: "a1",
        title: "近期文章",
        content: "# 标题\n这是一篇测试文章正文。",
        description: "摘要",
        coverImage: "/uploads/cover.png",
        tags: ["TypeScript", "设计"],
        date: "2026-11-20T08:00:00.000Z",
      },
      {
        id: "a2",
        title: "历史文章",
        content: "早期文章内容",
        description: "",
        coverImage: "",
        tags: [],
        date: "2026-07-10T08:00:00.000Z",
      },
    ]);
    const projects = normalizeProjects([
      {
        id: "p1",
        title: "测试项目",
        category: "工具",
        tech: "TypeScript,React",
        url: "",
        description: "项目说明文本",
        date: "2026-10-01T08:00:00.000Z",
      },
    ]);
    const gallery = normalizeGallery([
      {
        id: "g1",
        title: "测试截图",
        imageData: "/uploads/shot.png",
        date: "2026-11-22T08:00:00.000Z",
      },
    ]);
    const about = normalizeAbout({
      name: "子衿",
      bio: "全栈工程师",
      skills: ["TypeScript", "React"],
      philosophy: ["简洁优先"],
    });

    const summary = buildAdminDashboardSummary({
      articles,
      projects,
      gallery,
      about,
      llmBaseUrl: "https://api.siliconflow.cn/v1?secret=do-not-leak",
      llmModel: "deepseek-ai/DeepSeek-V4.1-Flash",
      llmApiKeyPresent: true,
      visitorChatConfigured: true,
      uploads: { fileCount: 3, totalBytes: 20480 },
      now: fixedNow,
    });

    assert.equal(summary.counts.articles, 2);
    assert.equal(summary.counts.projects, 1);
    assert.equal(summary.counts.gallery, 1);
    assert.equal(summary.counts.totalItems, 4);
    assert.ok(summary.counts.totalWords > 0);

    // 30-day scope includes a1 (Nov 20) + g1 (Nov 22), excludes p1 (Oct 1) + a2 (Jul 10)
    assert.equal(summary.ranges.last30Days.articles, 1);
    assert.equal(summary.ranges.last30Days.projects, 0);
    assert.equal(summary.ranges.last30Days.gallery, 1);

    // 90-day scope includes a1 + p1 + g1, excludes a2 (Jul 10)
    assert.equal(summary.ranges.last90Days.articles, 1);
    assert.equal(summary.ranges.last90Days.projects, 1);
    assert.equal(summary.ranges.last90Days.gallery, 1);

    // Monthly series tracks Nov 2026 and Oct 2026 accurately
    const nov = summary.monthlySeries.find((m) => m.id === "2026-11");
    assert.deepEqual(
      { articles: nov?.articles, projects: nov?.projects, gallery: nov?.gallery },
      { articles: 1, projects: 0, gallery: 1 },
    );

    // Health checks and safe host extraction (never leaks query string)
    assert.equal(summary.health.llmConfigured, true);
    assert.equal(summary.health.llmHost, "api.siliconflow.cn");
    assert.equal(summary.health.visitorChatConfigured, true);
    assert.equal(summary.health.aboutComplete, true);
    assert.equal(summary.health.articlesMissingCover, 1);
    assert.equal(summary.health.articlesMissingTags, 1);
    assert.equal(summary.health.projectsMissingUrl, 1);
    assert.equal(summary.health.uploadsFileCount, 3);
    assert.equal(summary.health.uploadsTotalBytes, 20480);

    // Tag leaderboard puts shared tag "TypeScript" on top
    assert.equal(summary.topTags[0]?.tag, "TypeScript");
    assert.equal(summary.topTags[0]?.count, 2);

    // Recent activity sorted newest first
    assert.equal(summary.recentActivity[0]?.id, "gallery:g1");
    assert.equal(summary.recentActivity[1]?.id, "article:a1");
  });

  test("counts projectsMissingUrl only when both url and githubUrl are empty", () => {
    const projects = normalizeProjects([
      {
        id: "p-github-only",
        title: "仅 GitHub 项目",
        githubUrl: "https://github.com/owner/repo",
        url: "",
        date: "2026-11-20T08:00:00.000Z",
      },
      {
        id: "p-url-only",
        title: "仅普通链接项目",
        githubUrl: "",
        url: "内部站点",
        date: "2026-11-19T08:00:00.000Z",
      },
      {
        id: "p-none",
        title: "无链接项目",
        githubUrl: "",
        url: "",
        date: "2026-11-18T08:00:00.000Z",
      },
    ]);

    const summary = buildAdminDashboardSummary({
      articles: [],
      projects,
      gallery: [],
      about: normalizeAbout({}),
      llmBaseUrl: "",
      llmModel: "",
      llmApiKeyPresent: false,
      visitorChatConfigured: false,
      uploads: { fileCount: 0, totalBytes: 0 },
      now: fixedNow,
    });

    assert.equal(summary.health.projectsMissingUrl, 1);
  });
});
