import { test } from "vitest";
import assert from "node:assert/strict";

import {
  buildProjectLinks,
  normalizeDomainAbout,
  normalizeDomainArticle,
  normalizeDomainGallery,
  normalizeDomainProject,
  resolveProjectLink,
  splitTags,
} from "./domain-types";

test("normalizeDomainArticle hydrates deep domain object", () => {
  const rawArticle = {
    id: "test-1",
    title: "Test Article",
    content: "This is a **markdown** content.",
    description: "Explicit description",
    coverImage: "/images/test.jpg",
    tags: '["tag1", "tag2"]',
    date: "2026-06-05T00:00:00.000Z",
  };

  const article = normalizeDomainArticle(rawArticle, 0);

  assert.equal(article?.id, "test-1");
  assert.equal(article?.title, "Test Article");
  assert.equal(
    article?.summary,
    "Explicit description",
    "Should use explicit description as summary",
  );
  assert.deepEqual(article?.tags, ["tag1", "tag2"], "Should parse tags string into array");
  assert.ok(article?.date instanceof Date, "Date should be a Date object");
  assert.equal(article?.coverImage, "/images/test.jpg");
  assert.equal(article?.href, "/articles/local-test-1", "Should compute local href correctly");
  const withPublicId = normalizeDomainArticle({ ...rawArticle, publicId: "2026122301" }, 0);
  assert.equal(withPublicId?.href, "/articles/2026122301");
});

test("normalizeDomainArticle computes summary from content if no description", () => {
  const rawArticle = {
    id: "test-2",
    content: "This is some long content that should be stripped of markdown like **bold**.",
  };

  const article = normalizeDomainArticle(rawArticle, 1);
  assert.equal(
    article?.summary,
    "This is some long content that should be stripped of markdown like bold.",
  );
});

test("normalizeDomainGallery falls back to url for admin-shaped items", () => {
  const adminItem = {
    id: "g1",
    url: "/uploads/photo.jpg",
    title: "测试图片",
    filename: "photo.jpg",
    size: 12345,
    type: "image/jpeg",
    source: "admin",
    date: "2026-09-01T00:00:00.000Z",
    downloadCount: 0,
  };

  const gallery = normalizeDomainGallery(adminItem, 0);

  assert.equal(gallery?.imageData, "/uploads/photo.jpg", "Should preserve admin url as imageData");
});

test("normalizeDomainGallery prefers imageData over url", () => {
  const domainItem = {
    id: "g2",
    title: "域形状",
    imageData: "/images/from-domain.jpg",
    url: "/uploads/should-be-ignored.jpg",
  };

  const gallery = normalizeDomainGallery(domainItem, 0);

  assert.equal(gallery?.imageData, "/images/from-domain.jpg", "imageData should win over url");
});

test("normalizeDomainProject hydrates deep domain object", () => {
  const rawProject = {
    title: "Test Project",
    category: "Web",
    tech: "React, Next.js",
    url: "https://example.com",
    description: "A cool project",
    image_data: "/images/project.jpg",
    tags: '["tag1"]',
    date: "2026-06-05T00:00:00.000Z",
  };

  const project = normalizeDomainProject(rawProject, 0);

  assert.equal(project?.title, "Test Project");
  assert.deepEqual(
    project?.tags,
    ["Web", "React", "Next.js", "tag1"],
    "Should combine category, tech, and tags uniquely",
  );
  assert.equal(project?.coverImage, "/images/project.jpg");
  assert.equal(project?.href, "/projects/local-Test%20Project");
  const withPublicId = normalizeDomainProject({ ...rawProject, publicId: "2026122302" }, 0);
  assert.equal(withPublicId?.href, "/projects/2026122302");
});

test("splitTags and normalizeDomainAbout treat empty JSON array strings as empty lists", () => {
  assert.deepEqual(splitTags("[]"), []);
  assert.deepEqual(splitTags(" [] "), []);
  const article = normalizeDomainArticle({ id: "a-empty", title: "无标签", tags: "[]" }, 0);
  assert.deepEqual(article?.tags, []);
  const about = normalizeDomainAbout({ philosophy: "[]", skills: "[]" }, { avatar: "/a.png" });
  assert.deepEqual(about.philosophy, []);
  assert.deepEqual(about.skills, []);
});

test("normalizeDomainProject preserves githubUrl and arbitrary url", () => {
  const bareDomainProject = normalizeDomainProject(
    {
      id: "p-bare",
      title: "Bare Domain Project",
      githubUrl: "  https://github.com/owner/repo  ",
      url: "  demo.example.com/path  ",
    },
    0,
  );
  assert.equal(bareDomainProject?.githubUrl, "https://github.com/owner/repo");
  assert.equal(bareDomainProject?.url, "demo.example.com/path");
  assert.equal(bareDomainProject?.demoUrl, "demo.example.com/path");

  const arbitraryProject = normalizeDomainProject(
    {
      id: "p-text",
      title: "Internal Project",
      github_url: "github.com/owner/internal",
      url: "内部站点",
    },
    1,
  );
  assert.equal(arbitraryProject?.githubUrl, "github.com/owner/internal");
  assert.equal(arbitraryProject?.url, "内部站点");
  assert.equal(arbitraryProject?.demoUrl, "内部站点");

  const demoFallbackProject = normalizeDomainProject(
    {
      id: "p-demo",
      title: "Demo Fallback",
      demoUrl: "https://demo.example.com",
    },
    2,
  );
  assert.equal(demoFallbackProject?.url, "https://demo.example.com");
  assert.equal(demoFallbackProject?.demoUrl, "https://demo.example.com");
  assert.equal(demoFallbackProject?.githubUrl, "");
});

test("resolveProjectLink classifies http URLs, bare domains, non-URL labels, and unsafe schemes", () => {
  assert.equal(resolveProjectLink(""), null);
  assert.equal(resolveProjectLink("   "), null);
  assert.equal(resolveProjectLink(null), null);
  assert.equal(resolveProjectLink(undefined), null);

  assert.deepEqual(resolveProjectLink("https://example.com/demo"), {
    label: "https://example.com/demo",
    href: "https://example.com/demo",
  });
  assert.deepEqual(resolveProjectLink("http://localhost:3000/app"), {
    label: "http://localhost:3000/app",
    href: "http://localhost:3000/app",
  });
  assert.deepEqual(resolveProjectLink("demo.example.com/path"), {
    label: "demo.example.com/path",
    href: "https://demo.example.com/path",
  });
  assert.deepEqual(resolveProjectLink("localhost:3000/app"), {
    label: "localhost:3000/app",
    href: "http://localhost:3000/app",
  });
  assert.deepEqual(resolveProjectLink("github.com/owner/repo"), {
    label: "github.com/owner/repo",
    href: "https://github.com/owner/repo",
  });
  assert.deepEqual(resolveProjectLink("内部站点"), {
    label: "内部站点",
    href: null,
  });
  assert.deepEqual(resolveProjectLink("https://"), {
    label: "https://",
    href: null,
  });
  assert.deepEqual(resolveProjectLink("/admin/projects"), {
    label: "/admin/projects",
    href: null,
  });
  assert.deepEqual(resolveProjectLink("mailto:dev@example.com"), {
    label: "mailto:dev@example.com",
    href: null,
  });
  assert.deepEqual(resolveProjectLink("ssh://git@github.com/owner/repo"), {
    label: "ssh://git@github.com/owner/repo",
    href: null,
  });

  assert.equal(resolveProjectLink("javascript:alert(1)"), null);
  assert.equal(resolveProjectLink("data:text/html,hi"), null);
  assert.equal(resolveProjectLink("vbscript:msgbox(1)"), null);
});

test("buildProjectLinks emits github before web and omits empty or unsafe links", () => {
  assert.deepEqual(
    buildProjectLinks({
      githubUrl: "github.com/owner/repo",
      url: "内部站点",
    }),
    [
      {
        kind: "github",
        label: "github.com/owner/repo",
        href: "https://github.com/owner/repo",
      },
      {
        kind: "web",
        label: "内部站点",
        href: null,
      },
    ],
  );

  assert.deepEqual(
    buildProjectLinks({
      githubUrl: "javascript:alert(1)",
      url: "demo.example.com/path",
    }),
    [
      {
        kind: "web",
        label: "demo.example.com/path",
        href: "https://demo.example.com/path",
      },
    ],
  );

  assert.deepEqual(buildProjectLinks({ githubUrl: "   ", url: "" }), []);
});

test("image sanitization rejects protocol-relative URLs and unsafe gallery schemes", () => {
  const article = normalizeDomainArticle(
    { id: "a", title: "T", coverImage: "//evil.com/x.png" },
    0,
  );
  assert.equal(article?.coverImage, "");

  const unsafeGallery = normalizeDomainGallery(
    { id: "g", title: "Unsafe", imageData: "javascript:alert(1)" },
    0,
  );
  assert.equal(unsafeGallery?.imageData, "");

  const protoRelGallery = normalizeDomainGallery(
    { id: "g2", title: "Rel", imageData: "//evil.com/x.png" },
    1,
  );
  assert.equal(protoRelGallery?.imageData, "");

  const dataImgGallery = normalizeDomainGallery(
    { id: "g3", title: "Data", imageData: "data:image/png;base64,iVBORw0KGgo=" },
    2,
  );
  assert.equal(dataImgGallery?.imageData, "data:image/png;base64,iVBORw0KGgo=");
});
