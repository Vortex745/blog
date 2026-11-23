import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircleIcon,
  ArrowUpIcon,
  MessageCircleIcon,
  RotateCcwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import { Card, CardAction, CardFooter, CardHeader, CardPanel, CardTitle } from "../ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { ScrollArea } from "../ui/scroll-area";

type ChatMessage = { role: "user" | "assistant"; content: string };
type ChatEvent =
  | { type: "text.delta"; delta: string }
  | { type: "run.completed"; content: string }
  | { type: "run.failed"; message: string };

const SESSION_KEY = "agent-chat-session-id";
const HISTORY_KEY = "agent-chat-history";
const HISTORY_LIMIT = 50;
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK_ERROR = "AI 助手暂时不可用，请稍后再试。";
const INTERRUPTED_ERROR = "连接中断，请稍后重试";

function ensureSessionId(): string {
  try {
    const existing = localStorage.getItem(SESSION_KEY);
    if (existing && SESSION_ID_PATTERN.test(existing)) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function loadHistory(): ChatMessage[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid = parsed.filter(
      (item): item is ChatMessage =>
        typeof item === "object" &&
        item !== null &&
        ((item as ChatMessage).role === "user" || (item as ChatMessage).role === "assistant") &&
        typeof (item as ChatMessage).content === "string",
    );
    return valid
      .filter((item) => !(item.role === "assistant" && !item.content))
      .slice(-HISTORY_LIMIT);
  } catch {
    return [];
  }
}

function saveHistory(messages: ChatMessage[]) {
  try {
    localStorage.setItem(
      HISTORY_KEY,
      JSON.stringify(
        messages
          .filter((item) => !(item.role === "assistant" && !item.content))
          .slice(-HISTORY_LIMIT),
      ),
    );
  } catch {}
}

const EMPTY_MESSAGES: ChatMessage[] = [];
let cachedHistory: ChatMessage[] | null = null;
const historyListeners = new Set<() => void>();

function getHistorySnapshot(): ChatMessage[] {
  if (typeof window === "undefined") return EMPTY_MESSAGES;
  if (cachedHistory === null) {
    cachedHistory = loadHistory();
  }
  return cachedHistory;
}

function getHistoryServerSnapshot(): ChatMessage[] {
  return EMPTY_MESSAGES;
}

function subscribeHistory(listener: () => void): () => void {
  historyListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === HISTORY_KEY) {
      cachedHistory = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    historyListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function commitHistory(updater: (current: ChatMessage[]) => ChatMessage[]): void {
  const prev = getHistorySnapshot();
  const next = updater(prev);
  if (next === prev) return;
  cachedHistory = next;
  saveHistory(next);
  for (const listener of historyListeners) {
    listener();
  }
}

export function AgentChat() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const messages = useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getHistoryServerSnapshot,
  );
  const [error, setError] = useState("");

  const controllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(true);
  const escapeHandlerRef = useRef<((event: KeyboardEvent) => void) | null>(null);

  const scrollBottom = useCallback(() => {
    window.requestAnimationFrame(() => {
      if (mountedRef.current && panelRef.current?.hasAttribute("data-open")) {
        bottomRef.current?.scrollIntoView({ block: "end" });
      }
    });
  }, []);

  const detachEscape = useCallback(() => {
    if (escapeHandlerRef.current) {
      document.removeEventListener("keydown", escapeHandlerRef.current);
      escapeHandlerRef.current = null;
    }
  }, []);

  const closePanel = useCallback(() => {
    setOpen(false);
    detachEscape();
    window.requestAnimationFrame(() => fabRef.current?.focus());
  }, [detachEscape]);

  const openPanel = useCallback(() => {
    setOpen(true);
    if (!escapeHandlerRef.current) {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") closePanel();
      };
      escapeHandlerRef.current = onKeyDown;
      document.addEventListener("keydown", onKeyDown);
    }
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      bottomRef.current?.scrollIntoView({ block: "end" });
    });
  }, [closePanel]);

  const rootRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        controllerRef.current?.abort();
        detachEscape();
      };
    },
    [detachEscape],
  );

  function startNewChat() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    try {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(HISTORY_KEY);
    } catch {}
    ensureSessionId();
    commitHistory(() => []);
    setError("");
    setBusy(false);
    openPanel();
  }

  async function sendMessage(text: string) {
    const sessionId = ensureSessionId();
    setError("");
    setBusy(true);
    commitHistory((current) => [
      ...current,
      { role: "user", content: text },
      { role: "assistant", content: "" },
    ]);
    scrollBottom();

    const controller = new AbortController();
    controllerRef.current = controller;
    let completed = false;
    let failed = false;

    const patchLastAssistant = (updater: (current: string) => string) => {
      if (!mountedRef.current) return;
      commitHistory((current) => {
        if (current.length === 0) return current;
        const lastIdx = current.length - 1;
        const last = current[lastIdx];
        if (last.role !== "assistant") return current;
        const next = current.slice();
        next[lastIdx] = { role: "assistant", content: updater(last.content) };
        return next;
      });
      scrollBottom();
    };

    const dropEmptyAssistant = () => {
      if (!mountedRef.current) return;
      commitHistory((current) => {
        if (current.length === 0) return current;
        const last = current[current.length - 1];
        if (last.role === "assistant" && !last.content) {
          return current.slice(0, -1);
        }
        return current;
      });
    };

    const processEventBlock = (eventBlock: string) => {
      for (const line of eventBlock.split("\n")) {
        if (!line.startsWith("data:")) continue;
        let payload: ChatEvent;
        try {
          payload = JSON.parse(line.slice(5).trim()) as ChatEvent;
        } catch {
          continue;
        }

        if (payload.type === "text.delta" && typeof payload.delta === "string") {
          patchLastAssistant((current) => current + payload.delta);
        } else if (payload.type === "run.completed" && typeof payload.content === "string") {
          patchLastAssistant(() => payload.content);
          completed = true;
        } else if (payload.type === "run.failed" && typeof payload.message === "string") {
          failed = true;
          if (mountedRef.current) setError(payload.message || FALLBACK_ERROR);
          dropEmptyAssistant();
        }
      }
    };

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId, message: text }),
        signal: controller.signal,
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
        let message = FALLBACK_ERROR;
        try {
          const data: unknown = await response.json();
          const serverMsg = (data as { message?: unknown })?.message;
          if (typeof serverMsg === "string" && serverMsg) message = serverMsg;
        } catch {}
        if (mountedRef.current) setError(message);
        dropEmptyAssistant();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replaceAll("\r\n", "\n");
        let sep = buffer.indexOf("\n\n");
        while (sep !== -1) {
          const eventBlock = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          sep = buffer.indexOf("\n\n");
          processEventBlock(eventBlock);
        }
      }

      buffer += decoder.decode().replaceAll("\r\n", "\n");
      if (buffer.trim()) {
        processEventBlock(buffer);
      }

      if (!completed && !failed) {
        if (mountedRef.current) setError(INTERRUPTED_ERROR);
      }
      dropEmptyAssistant();
    } catch (err) {
      if ((err as Error)?.name !== "AbortError" && mountedRef.current) {
        setError(INTERRUPTED_ERROR);
      }
      dropEmptyAssistant();
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      if (mountedRef.current) {
        setBusy(false);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) {
      controllerRef.current?.abort();
      return;
    }
    const text = input.trim();
    if (!text) return;
    setInput("");
    void sendMessage(text);
  }

  return (
    <div
      ref={rootRef}
      id="agent-chat-root"
      className="fixed right-4 bottom-4 z-40 sm:right-6 sm:bottom-6"
    >
      <Card
        ref={panelRef}
        id="agent-chat-panel"
        role="dialog"
        aria-label="AI 助手"
        data-open={open ? "" : undefined}
        inert={!open}
        aria-hidden={!open || undefined}
        className={
          open
            ? "visible pointer-events-auto flex h-[min(34rem,calc(100svh-5.5rem))] w-[min(calc(100vw-2rem),24rem)] origin-bottom-right translate-y-0 scale-100 flex-col opacity-100 shadow-xl/10 transition-[transform,opacity,visibility] duration-[220ms,180ms,0ms] ease-(--ease-out) motion-reduce:transition-opacity motion-reduce:duration-150"
            : "invisible pointer-events-none absolute right-0 bottom-0 flex h-[min(34rem,calc(100svh-5.5rem))] w-[min(calc(100vw-2rem),24rem)] origin-bottom-right translate-y-2 scale-95 flex-col opacity-0 shadow-xl/10 transition-[transform,opacity,visibility] [transition-delay:0ms,0ms,160ms] duration-[160ms,140ms,0ms] ease-(--ease-out) motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:[transition-delay:0ms,0ms,150ms] motion-reduce:transition-opacity motion-reduce:duration-150"
        }
      >
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b px-4 py-3">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <MessageCircleIcon className="size-4 text-muted-foreground" />
            <span>AI 助手</span>
          </CardTitle>
          <CardAction className="row-span-1 flex items-center gap-1">
            <Button
              id="agent-chat-new"
              type="button"
              variant="ghost"
              size="xs"
              onClick={startNewChat}
            >
              <RotateCcwIcon className="size-3.5" />
              <span>新对话</span>
            </Button>
            <Button
              id="agent-chat-close"
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="关闭"
              onClick={closePanel}
            >
              <XIcon className="size-4" />
            </Button>
          </CardAction>
        </CardHeader>

        <CardPanel className="min-h-0 flex-1 overflow-hidden p-0">
          <ScrollArea overscrollContain className="h-full px-4 py-3">
            <div id="agent-chat-messages" className="flex flex-col gap-3" aria-live="polite">
              {messages.length === 0 ? (
                <Empty className="px-2 py-12">
                  <EmptyMedia variant="icon">
                    <MessageCircleIcon />
                  </EmptyMedia>
                  <EmptyHeader>
                    <EmptyTitle className="text-base">向 AI 助手提问</EmptyTitle>
                    <EmptyDescription>可询问博客文章、项目详情或站点信息。</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                messages.map((msg, idx) => (
                  <div
                    key={`${msg.role}-${idx}`}
                    className={
                      msg.role === "user"
                        ? "max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-primary-foreground"
                        : "max-w-[88%] self-start rounded-2xl rounded-bl-sm border bg-muted/60 px-3.5 py-2 text-sm break-words whitespace-pre-wrap text-foreground"
                    }
                  >
                    {msg.content ? (
                      msg.content
                    ) : busy && idx === messages.length - 1 ? (
                      <span
                        className="agent-chat-thinking inline-flex items-center gap-1 py-1"
                        role="status"
                        aria-label="正在思考"
                      >
                        <span className="agent-chat-thinking-dot" />
                        <span className="agent-chat-thinking-dot" />
                        <span className="agent-chat-thinking-dot" />
                      </span>
                    ) : (
                      ""
                    )}
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>
          </ScrollArea>
        </CardPanel>

        {error && (
          <div className="px-3 pb-2">
            <Alert id="agent-chat-error" variant="error">
              <AlertCircleIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          </div>
        )}

        <CardFooter className="border-t p-3">
          <form id="agent-chat-form" className="w-full" onSubmit={handleSubmit}>
            <InputGroup>
              <InputGroupInput
                ref={inputRef}
                id="agent-chat-input"
                type="text"
                maxLength={4000}
                disabled={busy}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="输入消息…"
                aria-label="输入消息"
                autoComplete="off"
              />
              <InputGroupAddon align="inline-end">
                <Button
                  id="agent-chat-send"
                  type="submit"
                  size="icon-xs"
                  variant={busy ? "destructive-outline" : "default"}
                  disabled={!busy && !input.trim()}
                  aria-label={busy ? "停止生成" : "发送"}
                >
                  {busy ? <SquareIcon className="size-3.5" /> : <ArrowUpIcon className="size-4" />}
                </Button>
              </InputGroupAddon>
            </InputGroup>
          </form>
        </CardFooter>
      </Card>

      <Button
        ref={fabRef}
        id="agent-chat-fab"
        type="button"
        size="icon-xl"
        onClick={openPanel}
        aria-label="打开 AI 助手"
        inert={open}
        aria-hidden={open || undefined}
        tabIndex={open ? -1 : undefined}
        className={
          open
            ? "invisible pointer-events-none absolute right-0 bottom-0 scale-90 rounded-full opacity-0 shadow-lg transition-[transform,opacity,visibility] [transition-delay:0ms,0ms,140ms] duration-140 ease-(--ease-out) motion-reduce:scale-100"
            : "visible pointer-events-auto scale-100 rounded-full opacity-100 shadow-lg transition-[transform,opacity,visibility] duration-160 ease-(--ease-out)"
        }
      >
        <MessageCircleIcon className="size-5" />
      </Button>
    </div>
  );
}
