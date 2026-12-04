import { createFileRoute } from "@tanstack/react-router";
import { articlesPutSchema, readContentArticles, writeContentArticles } from "@blog/core";
import { createContentRouteHandlers } from "../../lib/server/content-route";

export const { GET, PUT } = createContentRouteHandlers({
  key: "articles",
  read: readContentArticles,
  write: writeContentArticles,
  schema: articlesPutSchema,
  fallback: () => [],
  messages: {
    readFailed: "文章读取失败",
    invalid: "文章数据格式无效",
    saveFailed: "文章保存失败",
  },
});

export const Route = createFileRoute("/api/articles")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
