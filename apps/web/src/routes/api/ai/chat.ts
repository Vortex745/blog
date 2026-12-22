import { createFileRoute } from "@tanstack/react-router";
import {
  aiChatSchema,
  DEFAULT_VISITOR_SESSION_TTL_DAYS,
  getClientKeyFromRequest,
  getContentRevision,
  getPiChatRuntime,
  jsonResponse,
  log,
  readContentAbout,
  readContentArticles,
  readContentProjects,
  readNumberServerEnv,
  retrieveSiteMatches,
  SlidingWindowRateLimiter,
  streamVisitorChat,
  VISITOR_CHAT_UNCONFIGURED_MESSAGE,
} from "@blog/core";
import type { RouteHandlerInput } from "../../../lib/server/route-utils";
import { toRequest } from "../../../lib/server/route-utils";

const chatLimiter = new SlidingWindowRateLimiter({ windowMs: 60_000, max: 10 });

let retrievalCache: {
  rev: string;
  content: Awaited<ReturnType<typeof buildRetrievalContent>>;
} | null = null;

async function buildRetrievalContent() {
  const [sqliteArticles, sqliteProjects, about] = await Promise.all([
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
    readContentAbout().catch(() => undefined),
  ]);

  return {
    about,
    articles: sqliteArticles.map((a) => ({
      id: `local-${a.id || a.title || ""}`,
      title: a.title || "",
      description: a.description || "无简介",
      tags: a.tags,
      content: a.content,
      date: a.date.toISOString(),
      url: a.href,
    })),
    projects: sqliteProjects.map((p) => ({
      id: `local-${p.id || p.title || ""}`,
      title: p.title || "",
      description: p.description || "",
      tags: p.tags,
      tech: p.tech,
      category: p.category,
      date: p.date.toISOString(),
      url: p.href,
    })),
  };
}

async function gatherRetrievalContent() {
  const rev = getContentRevision();
  if (retrievalCache && retrievalCache.rev === rev) {
    return retrievalCache.content;
  }
  const content = await buildRetrievalContent();
  retrievalCache = { rev, content };
  return content;
}

function resolveCanonicalCurrentPath(
  currentPath: string | undefined,
  content: Awaited<ReturnType<typeof buildRetrievalContent>>,
): string | undefined {
  if (!currentPath) return undefined;
  const legacyMatch = /^\/(articles|projects)\/local-([^/]+?)\/?$/.exec(currentPath);
  if (!legacyMatch) return currentPath;
  const list = legacyMatch[1] === "articles" ? content.articles : content.projects;
  let decoded = legacyMatch[2];
  try {
    decoded = decodeURIComponent(legacyMatch[2]);
  } catch {}
  const hit = list.find(
    (item) => item.id === `local-${decoded}` || item.id === `local-${legacyMatch[2]}`,
  );
  return hit ? hit.url : currentPath;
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

  const { sessionId, message, currentPath } = parsed.data;

  const runtime = getPiChatRuntime();
  if (!runtime) {
    return jsonResponse({ ok: false, message: VISITOR_CHAT_UNCONFIGURED_MESSAGE }, 503);
  }

  const retrievalContent = await gatherRetrievalContent();
  const { items: matchedSources, promptBlock: retrieval } = retrieveSiteMatches(
    retrievalContent,
    message,
    6,
    { currentPath: resolveCanonicalCurrentPath(currentPath, retrievalContent) },
  );
  const composed = `${retrieval}\n\n[用户问题]\n${message}`;

  const ttlDays = Math.max(
    0,
    Math.floor(readNumberServerEnv("AGENT_SESSION_TTL_DAYS", DEFAULT_VISITOR_SESSION_TTL_DAYS)),
  );
  const streamAbort = new AbortController();
  const signal = AbortSignal.any([
    request.signal,
    streamAbort.signal,
    AbortSignal.timeout(300_000),
  ]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const event of streamVisitorChat({
          sessionId,
          userMessage: message,
          composedMessage: composed,
          runtime,
          signal,
          ttlDays,
        })) {
          if (signal.aborted) break;
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        }
      } catch {
        streamAbort.abort();
      } finally {
        if (!streamAbort.signal.aborted) {
          try {
            controller.close();
          } catch {}
        }
      }
    },
    cancel() {
      streamAbort.abort();
    },
  });

  const headers: Record<string, string> = {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
  };
  if (matchedSources.length > 0) {
    headers["x-agent-sources"] = Buffer.from(JSON.stringify(matchedSources), "utf8").toString(
      "base64url",
    );
  }
  return new Response(body, { headers });
}

export const Route = createFileRoute("/api/ai/chat")({
  server: {
    handlers: {
      POST: ({ request }) => POST(request),
    },
  },
});
