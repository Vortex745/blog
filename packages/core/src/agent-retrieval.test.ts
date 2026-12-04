import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { retrieveSiteMatches } from "./agent-retrieval";

type RetrievalContent = Parameters<typeof retrieveSiteMatches>[0];

const SAMPLE_CONTENT: RetrievalContent = {
  about: {
    name: "子衿",
    role: "全栈工程师",
    bio: "专注性能、编译工具链与简洁设计。",
    description: "长期研究 SQLite、TanStack Router 与 C++17。",
    skills: ["TypeScript", "SQLite", "Go", "C++17"],
    philosophy: ["删繁就简，先测后改。"],
  },
  articles: [
    {
      id: "local-react",
      title: "react-router 与 Next.js 性能对比",
      description: "探讨 B-tree 索引与 snake_case 命名约定。",
      tags: ["React", "Next.js", "v1.0"],
      content: "在 v1.0 里程碑中，我们用 foo+bar.baz 与 C++17 基准对比了 react-router 和 Next.js。",
      date: "2026-06-01T00:00:00.000Z",
      url: "/articles/local-react",
    },
    {
      id: "local-django",
      title: "Django 后端服务指南",
      description: "包含 +foo 与 foo+ 边界测试，不含独立 Go 或 foo。",
      tags: ["Python", "Django"],
      content: "深入介绍 Django ORM、数据库迁移和中文长词搜索引擎优化实践。",
      date: "2026-06-02T00:00:00.000Z",
      url: "/articles/local-django",
    },
    {
      id: "local-zh",
      title: "中文全文检索与葡萄种植笔记",
      description: "测试单字、双字、三字及四字中文切分。",
      tags: ["检索", "葡萄"],
      content: "阳光充足时葡萄生长更快。全文检索引擎依赖二元切词与边界匹配。",
      date: "2026-06-03T00:00:00.000Z",
      url: "/articles/local-中文",
    },
  ],
  projects: [
    {
      id: "local-go",
      title: "Go CLI 工具集",
      description: "用 Go 编写的轻量命令行工具。",
      tags: ["Go", "CLI"],
      tech: "Go, SQLite",
      category: "工具",
      date: "2026-06-04T00:00:00.000Z",
      url: "/projects/local-go",
    },
  ],
};

describe("retrieveSiteMatches adaptive index parity", () => {
  test("first linear hit and subsequent indexed hits return identical items and prompt blocks", () => {
    const queries: Array<{ query: string; currentPath?: string }> = [
      { query: "Next.js" },
      { query: "react-router" },
      { query: "B-tree snake_case" },
      { query: "C++17" },
      { query: "v1.0" },
      { query: "foo+bar.baz" },
      { query: "Go" },
      { query: "foo" },
      { query: "葡萄" },
      { query: "全文检索" },
      { query: "搜索引擎优化" },
      { query: "你是谁？介绍一下作者" },
      { query: "这篇文章写了什么", currentPath: "/articles/local-%E4%B8%AD%E6%96%87" },
      { query: "这篇文章写了什么", currentPath: "/articles/local-中文" },
      { query: "没有命中的词xyz999" },
    ];

    const reused: RetrievalContent = structuredClone(SAMPLE_CONTENT);
    retrieveSiteMatches(reused, "warmup", 6);

    for (const { query, currentPath } of queries) {
      const fresh: RetrievalContent = structuredClone(SAMPLE_CONTENT);
      const linear = retrieveSiteMatches(fresh, query, 6, { currentPath });
      const indexed = retrieveSiteMatches(reused, query, 6, { currentPath });

      assert.deepEqual(indexed.items, linear.items, `items mismatch for query=${query}`);
      assert.equal(indexed.promptBlock, linear.promptBlock, `prompt mismatch for query=${query}`);
    }
  });
});
