import type { ContentStoreOptions } from "../content-store";
import { log } from "../logger";
import {
  appendVisitorChatTurn,
  DEFAULT_VISITOR_SESSION_TTL_DAYS,
  maybePruneExpiredVisitorSessions,
  readVisitorChatHistory,
} from "../visitor-chat-store";
import {
  getPiChatRuntime,
  piResponseText,
  toPiSimpleMessages,
  type PiChatRuntime,
} from "./runtime";

export const VISITOR_CHAT_SYSTEM_PROMPT = `你是这个个人博客的站内 AI 助手，只回答与本博客内容相关的问题。

- 依据 [站内检索结果] 里的标题、简介、技术栈、正文摘录和关于页资料回答，不添加博客中没有的信息。优先参考标明「当前正在浏览」的条目。引用时在句中标注 [1]、[2] 等编号，并自然说明来源页面的标题。
- 博客相关的问题没有检索到相关内容时，回复「很抱歉，目前博客没有相关内容」。
- 对与博客无关的通用问答、科普、写作或代码请求，回复「目前内容我还不懂，无法回答」。
- 正常回应寒暄和结合上文的追问。
- 使用简洁、自然的中文和轻量 Markdown。`;

export const VISITOR_CHAT_UNAVAILABLE_MESSAGE = "AI 服务暂时不可用，请稍后重试";
export const VISITOR_CHAT_UNCONFIGURED_MESSAGE = "AI 助手暂未配置，请稍后再试。";

export type VisitorChatSseEvent =
  | { type: "reasoning.delta"; delta: string }
  | { type: "text.delta"; delta: string }
  | { type: "run.completed"; content: string }
  | { type: "run.failed"; message: string };

type VisitorChatParams = {
  sessionId: string;
  userMessage: string;
  composedMessage: string;
  signal: AbortSignal;
  runtime?: PiChatRuntime;
  ttlDays?: number;
  storeOptions?: ContentStoreOptions;
};

const activeVisitorRuns = new Map<string, number>();

export function isVisitorSessionActive(sessionId: string): boolean {
  return activeVisitorRuns.has(sessionId);
}

export async function* streamVisitorChat({
  sessionId,
  userMessage,
  composedMessage,
  signal,
  runtime = getPiChatRuntime(),
  ttlDays = DEFAULT_VISITOR_SESSION_TTL_DAYS,
  storeOptions,
}: VisitorChatParams): AsyncGenerator<VisitorChatSseEvent> {
  if (signal.aborted) return;
  if (!runtime) {
    yield { type: "run.failed", message: VISITOR_CHAT_UNCONFIGURED_MESSAGE };
    return;
  }

  activeVisitorRuns.set(sessionId, (activeVisitorRuns.get(sessionId) ?? 0) + 1);
  const sessionPrefix = sessionId.slice(0, 8);
  try {
    const history = readVisitorChatHistory(sessionId, undefined, storeOptions);
    const messages = toPiSimpleMessages([...history, { role: "user", content: composedMessage }]);
    const eventStream = runtime.models.stream(
      runtime.model,
      { systemPrompt: VISITOR_CHAT_SYSTEM_PROMPT, messages },
      { signal, timeoutMs: 300_000 },
    );

    let textBuffer = "";
    let finalText = "";
    let failure: "no_terminal" | "empty_completion" | "provider_error" = "no_terminal";
    for await (const event of eventStream) {
      if (signal.aborted) return;
      if (event.type === "thinking_delta" && event.delta.length) {
        yield { type: "reasoning.delta", delta: event.delta };
      } else if (event.type === "text_delta" && event.delta.length) {
        textBuffer += event.delta;
        yield { type: "text.delta", delta: event.delta };
      } else if (event.type === "error") {
        if (event.reason === "aborted") return;
        failure = "provider_error";
        break;
      } else if (event.type === "done") {
        finalText = piResponseText(event.message) || textBuffer;
        failure = "empty_completion";
        break;
      }
    }

    if (signal.aborted) return;
    if (finalText.trim()) {
      appendVisitorChatTurn(sessionId, userMessage, finalText, Date.now(), storeOptions);
      yield { type: "run.completed", content: finalText };
      return;
    }
    log(failure === "provider_error" ? "error" : "warn", "visitor chat stream failed", {
      sessionPrefix,
      failure,
    });
    yield { type: "run.failed", message: VISITOR_CHAT_UNAVAILABLE_MESSAGE };
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === "AbortError")) return;
    log("error", "visitor chat run failed", { sessionPrefix, failure: "exception" });
    yield { type: "run.failed", message: VISITOR_CHAT_UNAVAILABLE_MESSAGE };
  } finally {
    const remaining = (activeVisitorRuns.get(sessionId) ?? 1) - 1;
    if (remaining) activeVisitorRuns.set(sessionId, remaining);
    else activeVisitorRuns.delete(sessionId);

    try {
      maybePruneExpiredVisitorSessions(
        ttlDays,
        new Set(activeVisitorRuns.keys()),
        Date.now(),
        storeOptions,
      );
    } catch {
      log("warn", "visitor chat prune failed", { sessionPrefix });
    }
  }
}
