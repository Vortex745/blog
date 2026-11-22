import type { APIRoute } from "astro";
import { storageConfigured, readContentArticles, writeContentArticles } from "@blog/core";
import { articlesPutSchema } from "@blog/core";
import { hasAdminWriteAccess } from "@blog/core";
import { jsonResponse } from "@blog/core";

export const GET: APIRoute = async () => {
  try {
    const articles = await readContentArticles();
    return jsonResponse({
      ok: true,
      articles,
      storage: storageConfigured() ? "sqlite" : "unconfigured",
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        articles: [],
        message: error instanceof Error ? error.message : "文章读取失败",
      },
      500,
    );
  }
};

export const PUT: APIRoute = async ({ request }) => {
  if (!(await hasAdminWriteAccess(request))) {
    return jsonResponse({ ok: false, message: "请先登录后台" }, 401);
  }

  if (!storageConfigured()) {
    return jsonResponse(
      { ok: false, message: "缺少 SQLITE_DB_PATH，无法同步到 SQLite 数据库" },
      503,
    );
  }

  try {
    const body = await request.json();
    const parsed = articlesPutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: "文章数据格式无效" }, 400);
    }

    return jsonResponse({ ok: true, articles: await writeContentArticles(parsed.data) });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "文章保存失败",
      },
      500,
    );
  }
};
