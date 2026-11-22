import type { APIRoute } from "astro";
import { storageConfigured, normalizeHome, readContentHome, writeContentHome } from "@blog/core";
import { homePutSchema } from "@blog/core";
import { requireAdminSession } from "@blog/core";
import { jsonResponse } from "@blog/core";

export const GET: APIRoute = async () => {
  try {
    const home = await readContentHome();
    return jsonResponse({
      ok: true,
      home: home ?? normalizeHome({}),
      storage: storageConfigured() ? "sqlite" : "unconfigured",
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        home: normalizeHome({}),
        message: error instanceof Error ? error.message : "首页内容读取失败",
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
    const parsed = homePutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: "首页内容格式无效" }, 400);
    }

    return jsonResponse({ ok: true, home: await writeContentHome(parsed.data) });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "首页内容保存失败",
      },
      500,
    );
  }
};
