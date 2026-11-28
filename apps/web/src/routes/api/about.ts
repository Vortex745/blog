import { createFileRoute } from "@tanstack/react-router";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";
import {
  aboutPutSchema,
  jsonResponse,
  normalizeAbout,
  readContentAbout,
  requireAdminSession,
  storageConfigured,
  writeContentAbout,
} from "@blog/core";

export async function GET(_input?: RouteHandlerInput): Promise<Response> {
  try {
    const about = await readContentAbout();
    return jsonResponse({
      ok: true,
      about: about ?? normalizeAbout({}),
      storage: storageConfigured() ? "sqlite" : "unconfigured",
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        about: normalizeAbout({}),
        message: error instanceof Error ? error.message : "关于内容读取失败",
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
    const parsed = aboutPutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: "关于内容格式无效" }, 400);
    }

    return jsonResponse({ ok: true, about: await writeContentAbout(parsed.data) });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "关于内容保存失败",
      },
      500,
    );
  }
}

export const Route = createFileRoute("/api/about")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
