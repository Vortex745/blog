import { createFileRoute } from "@tanstack/react-router";
import { galleryPutSchema, readContentGallery, writeContentGallery } from "@blog/core";
import { createContentRouteHandlers } from "../../lib/server/content-route";

export const { GET, PUT } = createContentRouteHandlers({
  key: "gallery",
  read: readContentGallery,
  write: writeContentGallery,
  schema: galleryPutSchema,
  fallback: () => [],
  messages: {
    readFailed: "图库读取失败",
    invalid: "图库数据格式无效",
    saveFailed: "图库保存失败",
  },
});

export const Route = createFileRoute("/api/gallery")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
