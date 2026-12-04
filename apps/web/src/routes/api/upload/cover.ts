import { createFileRoute } from "@tanstack/react-router";
import { createImageUploadHandler } from "../../../lib/server/content-route";

export const POST = createImageUploadHandler("cover", "封面图片上传失败");

export const Route = createFileRoute("/api/upload/cover")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
