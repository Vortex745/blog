import { createFileRoute } from "@tanstack/react-router";
import {
  CONFIGURABLE_KEYS,
  envConfigUpdateSchema,
  jsonResponse,
  maskSensitiveValues,
  readEnvFile,
  requireAdminSession,
  writeEnvFile,
} from "@blog/core";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";

export async function GET(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  const envMap = readEnvFile();
  const values: Record<string, string> = {};
  for (const key of CONFIGURABLE_KEYS) {
    values[key] = envMap.get(key) ?? process.env[key] ?? "";
  }

  return jsonResponse({ ok: true, config: maskSensitiveValues(values) });
}

export async function POST(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  let payload: Record<string, unknown>;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: "请求内容不是有效的 JSON" }, 400);
  }

  if (!payload || typeof payload !== "object") {
    return jsonResponse({ ok: false, message: "请求内容无效" }, 400);
  }

  const parsed = envConfigUpdateSchema.safeParse(payload);
  if (!parsed.success) {
    return jsonResponse({ ok: false, message: "请求内容无效" }, 400);
  }

  const updates: Record<string, string> = {};
  for (const key of CONFIGURABLE_KEYS) {
    const value = parsed.data[key];
    if (value !== undefined) {
      updates[key] = value;
    }
  }

  if (Object.keys(updates).length === 0) {
    return jsonResponse({ ok: false, message: "没有需要更新的配置项" }, 400);
  }

  try {
    writeEnvFile(updates);
    const envMap = readEnvFile();
    const values: Record<string, string> = {};
    for (const key of CONFIGURABLE_KEYS) {
      values[key] = envMap.get(key) ?? process.env[key] ?? "";
    }
    return jsonResponse({ ok: true, config: maskSensitiveValues(values) });
  } catch (error) {
    return jsonResponse(
      { ok: false, message: error instanceof Error ? error.message : "写入配置失败" },
      500,
    );
  }
}

export const Route = createFileRoute("/api/env-config")({
  server: {
    handlers: {
      GET: ({ request }) => GET(request),
      POST: ({ request }) => POST(request),
    },
  },
});
