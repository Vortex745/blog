import { createFileRoute } from "@tanstack/react-router";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";
import {
  galleryPutSchema,
  jsonResponse,
  readContentGallery,
  requireAdminSession,
  storageConfigured,
  writeContentGallery,
} from "@blog/core";

export async function GET(_input?: RouteHandlerInput): Promise<Response> {
  try {
    const gallery = await readContentGallery();
    return jsonResponse({
      ok: true,
      gallery,
      storage: storageConfigured() ? "sqlite" : "unconfigured",
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        gallery: [],
        message: error instanceof Error ? error.message : "图库读取失败",
      },
      500,
    );
  }
}

export async function PUT(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  if (!storageConfigured()) {
    return jsonResponse(
      { ok: false, message: "缺少 SQLITE_DB_PATH，无法同步到 SQLite 数据库" },
      503,
    );
  }

  try {
    const body = await request.json();
    const parsed = galleryPutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: "图库数据格式无效" }, 400);
    }

    return jsonResponse({ ok: true, gallery: await writeContentGallery(parsed.data) });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "图库保存失败",
      },
      500,
    );
  }
}

export const Route = createFileRoute("/api/gallery")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
