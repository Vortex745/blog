import { createFileRoute } from "@tanstack/react-router";
import {
  buildOpenAiCompatibleEndpoint,
  createOpenAiCompatibleRuntime,
  jsonResponse,
  llmChatSchema,
  llmMessagesSchema,
  piResponseText,
  readServerEnv,
  requireAdminSession,
  toPiSimpleMessages,
} from "@blog/core";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";

export async function POST(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  // Admin-only proxy: forwards caller-supplied baseUrl/apiKey to an LLM API,
  // so it must never be reachable without an admin session.
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ ok: false, message: "请求内容不是有效的 JSON" }, 400);
  }

  const parsed = llmChatSchema.safeParse(payload);
  if (!parsed.success) {
    return jsonResponse({ ok: false, message: "请求内容无效" }, 400);
  }

  const baseUrlRaw = (parsed.data.baseUrl || readServerEnv("LLM_BASE_URL") || "").replace(
    /\/+$/,
    "",
  );
  const model = parsed.data.model || readServerEnv("LLM_MODEL") || "";
  const temperature = parsed.data.temperature ?? 0.7;
  const maxTokens = parsed.data.maxTokens;

  const apiKey = parsed.data.apiKey || readServerEnv("LLM_API_KEY");
  if (!baseUrlRaw || !model) {
    return jsonResponse({ ok: false, message: "LLM API 设置不完整" }, 400);
  }

  if (!apiKey) {
    return jsonResponse({ ok: false, message: "未提供 API Key 且服务端未配置" }, 500);
  }

  // messages 在既定位置校验（保持既有错误优先级），替代手写的 isMessageList。
  const messages = llmMessagesSchema.safeParse(parsed.data.messages);
  if (!messages.success) {
    return jsonResponse({ ok: false, message: "缺少有效的对话内容" }, 400);
  }

  const endpointResult = buildOpenAiCompatibleEndpoint(baseUrlRaw, "chat/completions");
  if ("error" in endpointResult) {
    return jsonResponse({ ok: false, message: endpointResult.error }, 400);
  }
  // The endpoint builder returns the full chat/completions URL; the pi runtime wants the base.
  const baseUrl = endpointResult.endpoint.href.replace(/\/chat\/completions$/, "");
  const runtime = createOpenAiCompatibleRuntime({ baseUrl, apiKey, model }, "admin-llm");

  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]);
    const message = await runtime.models.complete(
      runtime.model,
      { messages: toPiSimpleMessages(messages.data) },
      { temperature, maxTokens, signal },
    );

    const content = piResponseText(message);
    if (!content.trim()) {
      return jsonResponse({ ok: false, message: "LLM API 返回内容为空" }, 502);
    }

    return jsonResponse({ ok: true, content });
  } catch (error) {
    return jsonResponse(
      { ok: false, message: error instanceof Error ? error.message : "LLM API 请求失败" },
      502,
    );
  }
}

export const Route = createFileRoute("/api/llm")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
