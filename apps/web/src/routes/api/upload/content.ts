import { createFileRoute } from "@tanstack/react-router";
import { createImageUploadHandler } from "../../../lib/server/content-route";

export const POST = createImageUploadHandler("content", "正文图片上传失败");

export const Route = createFileRoute("/api/upload/content")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
