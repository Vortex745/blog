import { createFileRoute } from "@tanstack/react-router";
import { aboutPutSchema, normalizeAbout, readContentAbout, writeContentAbout } from "@blog/core";
import { createContentRouteHandlers } from "../../lib/server/content-route";

export const { GET, PUT } = createContentRouteHandlers({
  key: "about",
  read: async () => (await readContentAbout()) ?? normalizeAbout({}),
  write: writeContentAbout,
  schema: aboutPutSchema,
  fallback: () => normalizeAbout({}),
  messages: {
    readFailed: "关于内容读取失败",
    invalid: "关于内容格式无效",
    saveFailed: "关于内容保存失败",
  },
});

export const Route = createFileRoute("/api/about")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
