import { createFileRoute } from "@tanstack/react-router";
import { projectsPutSchema, readContentProjects, writeContentProjects } from "@blog/core";
import { createContentRouteHandlers } from "../../lib/server/content-route";

export const { GET, PUT } = createContentRouteHandlers({
  key: "projects",
  read: readContentProjects,
  write: writeContentProjects,
  schema: projectsPutSchema,
  fallback: () => [],
  messages: {
    readFailed: "项目读取失败",
    invalid: "项目数据格式无效",
    saveFailed: "项目保存失败",
  },
});

export const Route = createFileRoute("/api/projects")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
