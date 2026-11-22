import type { APIRoute } from "astro";
import { storageConfigured, normalizeAbout, readContentAbout, writeContentAbout } from "@blog/core";
import { aboutPutSchema } from "@blog/core";
import { requireAdminSession } from "@blog/core";
import { jsonResponse } from "@blog/core";

export const GET: APIRoute = async () => {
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
};

export const PUT: APIRoute = async ({ request }) => {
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
};
