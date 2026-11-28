import { createFileRoute } from "@tanstack/react-router";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";
import {
  jsonResponse,
  projectsPutSchema,
  readContentProjects,
  requireAdminSession,
  storageConfigured,
  writeContentProjects,
} from "@blog/core";

export async function GET(_input?: RouteHandlerInput): Promise<Response> {
  try {
    const projects = await readContentProjects();
    return jsonResponse({
      ok: true,
      projects,
      storage: storageConfigured() ? "sqlite" : "unconfigured",
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        projects: [],
        message: error instanceof Error ? error.message : "项目读取失败",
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
    const parsed = projectsPutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: "项目数据格式无效" }, 400);
    }

    return jsonResponse({ ok: true, projects: await writeContentProjects(parsed.data) });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "项目保存失败",
      },
      500,
    );
  }
}

export const Route = createFileRoute("/api/projects")({
  server: {
    handlers: {
      GET: () => GET(),
      PUT: ({ request }) => PUT(request),
    },
  },
});
