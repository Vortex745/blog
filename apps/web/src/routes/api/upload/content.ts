import { createFileRoute } from "@tanstack/react-router";
import type { RouteHandlerInput } from "../../../lib/server/route-utils";
import { toRequest } from "../../../lib/server/route-utils";
import { jsonResponse, requireAdminSession } from "@blog/core";
import { readImageFormData, saveUploadedImage } from "../../../lib/server/uploads";

export async function POST(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  try {
    const result = await readImageFormData(request);
    if ("error" in result) return jsonResponse({ ok: false, message: result.error }, 400);

    const image = await saveUploadedImage(result.file, "content", result.bytes);
    return jsonResponse({ ok: true, image });
  } catch (error) {
    return jsonResponse(
      { ok: false, message: error instanceof Error ? error.message : "正文图片上传失败" },
      500,
    );
  }
}

export const Route = createFileRoute("/api/upload/content")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
