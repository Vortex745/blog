import { createFileRoute } from "@tanstack/react-router";
import {
  aiChatSchema,
  getClientKeyFromRequest,
  jsonResponse,
  log,
  readContentArticles,
  readContentProjects,
  readServerEnv,
  retrieveSiteContext,
  SlidingWindowRateLimiter,
  type RetrievalItem,
} from "@blog/core";
import type { RouteHandlerInput } from "../../../lib/server/route-utils";
import { toRequest } from "../../../lib/server/route-utils";

// 访客聊天限流：每客户端 IP 每分钟最多 10 次，单例供全部请求共享。
const chatLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, max: 10 });

// 内容集合源随 Astro 移除；站内检索与 /api/search 同源，只读 SQLite 内容。
async function gatherRetrievalContent(): Promise<{
  articles: RetrievalItem[];
  projects: RetrievalItem[];
}> {
  const [sqliteArticles, sqliteProjects] = await Promise.all([
    readContentArticles().catch((e) => {
      log("warn", "content read failed", {
        err: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      });
      return [];
    }),
    readContentProjects().catch((e) => {
      log("warn", "content read failed", {
        err: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      });
      return [];
    }),
  ]);

  return {
    articles: sqliteArticles.map((a) => ({
      id: `local-${a.id || a.title || ""}`,
      title: a.title || "",
      description: a.description || "无简介",
      tags: a.tags,
      date: a.date.toISOString(),
      url: `/articles/local-${encodeURIComponent(a.id || a.title || "")}`,
    })),
    projects: sqliteProjects.map((p) => ({
      id: `local-${p.id || p.title || ""}`,
      title: p.title || "",
      description: p.description || "",
      tags: p.tags,
      date: p.date.toISOString(),
      url: `/projects/local-${encodeURIComponent(p.id || p.title || "")}`,
    })),
  };
}

export async function POST(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const ip = getClientKeyFromRequest(request);
  // 限流在 body 解析之前：无效请求同样计数。
  const limit = chatLimiter.check(ip);
  if (!limit.allowed) {
    log("warn", "chat rate limited", { ip });
    return new Response(JSON.stringify({ ok: false, message: "请求过于频繁，请稍后再试。" }), {
      status: 429,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "retry-after": String(limit.retryAfterSeconds),
      },
    });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    log("warn", "chat body parse failed", { ip });
    return jsonResponse({ ok: false, message: "请求内容不是有效的 JSON" }, 400);
  }

  const parsed = aiChatSchema.safeParse(payload);
  if (!parsed.success) {
    // 会话标识的检查在前（与既有校验顺序一致）。
    const messageFailed = !parsed.error.issues.some((issue) => issue.path[0] === "sessionId");
    return jsonResponse(
      {
        ok: false,
        message: messageFailed ? "消息内容不能为空，且不超过 4000 字" : "会话标识不合法",
      },
      400,
    );
  }

  const { sessionId, message } = parsed.data;

  const retrieval = retrieveSiteContext(await gatherRetrievalContent(), message, 6);
  const composed = `${retrieval}\n\n[用户问题]\n${message}`;

  const bridgeUrl = (readServerEnv("AGENT_BRIDGE_URL") || "").replace(/\/+$/, "");
  if (!bridgeUrl) {
    return jsonResponse({ ok: false, message: "AI 助手暂时不可用，请稍后再试。" }, 502);
  }

  try {
    const upstream = await fetch(`${bridgeUrl}/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-agent-token": readServerEnv("AGENT_BRIDGE_TOKEN") ?? "",
      },
      body: JSON.stringify({ session_key: `visitor:${sessionId}`, message: composed }),
      // 访客断连立即传导到 bridge 取消 run；300s 与 nginx proxy_read_timeout 对齐。
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(300_000)]),
    });
    if (!upstream.ok || !upstream.body) {
      log("error", "bridge upstream error", { status: upstream.status });
      return jsonResponse({ ok: false, message: "AI 助手暂时不可用，请稍后再试。" }, 502);
    }
    // bridge 的 SSE 响应体字节级透传，不重新序列化。
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
      },
    });
  } catch (e) {
    if (request.signal.aborted) {
      log("info", "chat aborted by client", { ip });
    } else {
      log("error", "chat fetch failed", {
        err: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
      });
    }
    return jsonResponse({ ok: false, message: "AI 助手暂时不可用，请稍后再试。" }, 502);
  }
}

export const Route = createFileRoute("/api/ai/chat")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
