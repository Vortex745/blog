import { createFileRoute } from "@tanstack/react-router";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";
import {
  imageUrlProtocolSchema,
  imageUrlSyntaxSchema,
  jsonResponse,
  requireAdminSession,
} from "@blog/core";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "image/tiff",
]);

export async function GET(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  // Admin-only helper: performs server-side HEAD requests to arbitrary URLs.
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  const url = new URL(request.url).searchParams.get("url") ?? "";

  const syntax = imageUrlSyntaxSchema.safeParse(url);
  if (!syntax.success) {
    return jsonResponse({ ok: false, message: "请输入有效的图片 URL" }, 400);
  }

  const withProtocol = imageUrlProtocolSchema.safeParse(url);
  if (!withProtocol.success) {
    return jsonResponse({ ok: false, message: "URL 必须以 http:// 或 https:// 开头" }, 400);
  }

  const imageUrl = new URL(withProtocol.data);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(imageUrl, { method: "HEAD", signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      return jsonResponse(
        { ok: false, message: `图片链接不可访问（HTTP ${response.status}）` },
        400,
      );
    }

    const contentType = response.headers.get("content-type")?.split(";")[0].toLowerCase() || "";
    if (!ALLOWED_TYPES.has(contentType)) {
      return jsonResponse({ ok: false, message: "链接返回的内容不是受支持的图片格式" }, 400);
    }

    return jsonResponse({
      ok: true,
      image: {
        url: imageUrl.toString(),
        type: contentType,
        size: response.headers.get("content-length"),
      },
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message:
          error instanceof Error && error.name === "AbortError"
            ? "链接验证超时"
            : "图片链接验证失败",
      },
      400,
    );
  }
}

export const Route = createFileRoute("/api/validate-image-url")({
  server: {
    handlers: {
      GET: ({ request }) => GET(request),
    },
  },
});
