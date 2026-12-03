import { createFileRoute } from "@tanstack/react-router";
import {
  buildOpenAiCompatibleEndpoint,
  filterModelsByType,
  getApiKeyEnvName,
  jsonResponse,
  readServerEnv,
  readString,
  requireAdminSession,
} from "@blog/core";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";

function readErrorMessage(data: any, fallback: string) {
  return readString(data?.error?.message) || readString(data?.message) || fallback;
}

function normalizeModelIds(value: unknown) {
  if (!Array.isArray(value)) return [];

  const ids = value
    .map((model) => {
      if (typeof model === "string") return model.trim();
      if (!model || typeof model !== "object") return "";
      return readString((model as { id?: unknown }).id);
    })
    .filter((id): id is string => id.length > 0);

  return Array.from(new Set(ids));
}

export async function GET(input?: RouteHandlerInput): Promise<Response> {
  if (input) {
    const denied = await requireAdminSession(toRequest(input));
    if (denied) return denied;
  }
  const apiKey = readServerEnv("LLM_API_KEY");
  const baseUrl = readServerEnv("LLM_BASE_URL");
  return jsonResponse({
    configured: Boolean(apiKey),
    hasBaseUrl: Boolean(baseUrl),
  });
}

export async function POST(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  // Admin-only proxy: forwards caller-supplied baseUrl/apiKey to an LLM API,
  // so it must never be reachable without an admin session.
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  let payload: Record<string, unknown> = {};
  try {
    if (request.headers.get("Content-Type")?.includes("application/json")) {
      payload = await request.json();
    }
  } catch {
    return jsonResponse({ ok: false, message: "请求内容不是有效的 JSON" }, 400);
  }

  const type = readString(payload.type);
  const apiKeyEnvName = getApiKeyEnvName(type);
  const apiKey = readString(payload.apiKey) || readServerEnv(apiKeyEnvName);
  if (!apiKey) {
    return jsonResponse({ ok: false, message: "未提供 API Key 且服务端未配置" }, 400);
  }

  const baseUrl = readString(payload.baseUrl) || readServerEnv("LLM_BASE_URL");

  if (!baseUrl) {
    return jsonResponse({ ok: false, message: "请先填写 Base URL" }, 400);
  }

  const endpointResult = buildOpenAiCompatibleEndpoint(baseUrl, "models");
  if ("error" in endpointResult) {
    return jsonResponse({ ok: false, message: endpointResult.error }, 400);
  }

  try {
    const response = await fetch(endpointResult.endpoint, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(15_000),
    });

    const text = await response.text();
    let data: any = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }

    if (!response.ok) {
      return jsonResponse(
        {
          ok: false,
          message: readErrorMessage(data, text || `获取模型失败 (HTTP ${response.status})`),
        },
        502,
      );
    }

    const modelIds = filterModelsByType(normalizeModelIds(data.data), type);

    return jsonResponse({ ok: true, models: modelIds.map((id) => ({ id })) });
  } catch (error) {
    return jsonResponse(
      { ok: false, message: error instanceof Error ? error.message : "获取模型失败" },
      502,
    );
  }
}

export const Route = createFileRoute("/api/llm-models")({
  server: {
    handlers: {
      GET: ({ request }) => GET(request),
      POST: ({ request }) => POST(request),
    },
  },
});
