import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircleIcon,
  ArrowDownIcon,
  MessageCircleIcon,
  RotateCcwIcon,
  XIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AgentMessageRow,
  AgentPromptComposer,
  AgentStreamingResponse,
} from "../motion/agent-primitives";
import { EASE_OUT, SPRING_PRESS, SPRING_SWAP } from "../motion/ease";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";

type ChatMessage = { role: "user" | "assistant"; content: string };
type ChatEvent =
  | { type: "text.delta"; delta: string }
  | { type: "run.completed"; content: string }
  | { type: "run.failed"; message: string };

const SESSION_KEY = "agent-chat-session-id";
const HISTORY_KEY = "agent-chat-history";
const HISTORY_LIMIT = 50;
const FOLLOW_THRESHOLD_PX = 56;
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK_ERROR = "AI 助手暂时不可用，请稍后再试。";
const INTERRUPTED_ERROR = "连接中断，请稍后重试";

// Panel morph timing adapted from beui.dev/components/blocks/feedback-widget.
const PANEL_OPEN_EASE = [0.34, 1.16, 0.64, 1] as const;
const PANEL_CLOSE_EASE = [0.22, 1, 0.36, 1] as const;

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
  const reduce = useReducedMotion() ?? false;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const messages = useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getHistoryServerSnapshot,
  );

  // Track how many messages already existed before the user sent one in this mount,
  // so persisted history never replays entrance pop animations.
  const [animatedFromIndex, setAnimatedFromIndex] = useState<number>(() => messages.length);

  const controllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const followingRef = useRef(true);
  const mountedRef = useRef(true);
  const escapeHandlerRef = useRef<((event: KeyboardEvent) => void) | null>(null);

  const scrollBottom = useCallback((force = false) => {
    window.requestAnimationFrame(() => {
      if (!mountedRef.current || !panelRef.current?.hasAttribute("data-open")) return;
      if (!force && !followingRef.current) return;
      const viewport = viewportRef.current;
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      } else {
        bottomRef.current?.scrollIntoView({ block: "end" });
      }
      followingRef.current = true;
      setShowJumpToBottom(false);
    });
  }, []);

  const handleViewportScroll = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const distanceFromBottom = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    const nearBottom = distanceFromBottom <= FOLLOW_THRESHOLD_PX;
    followingRef.current = nearBottom;
    setShowJumpToBottom(!nearBottom && viewport.scrollHeight > viewport.clientHeight + 24);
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
    setAnimatedFromIndex(getHistorySnapshot().length);
    if (!escapeHandlerRef.current) {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape") closePanel();
      };
      escapeHandlerRef.current = onKeyDown;
      document.addEventListener("keydown", onKeyDown);
    }
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      scrollBottom(true);
    });
  }, [closePanel, scrollBottom]);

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
    setAnimatedFromIndex(0);
    setError("");
    setBusy(false);
    followingRef.current = true;
    setShowJumpToBottom(false);
    openPanel();
  }

  async function sendMessage(text: string) {
    const sessionId = ensureSessionId();
    setError("");
    setBusy(true);
    followingRef.current = true;
    setShowJumpToBottom(false);
    commitHistory((current) => [
      ...current,
      { role: "user", content: text },
      { role: "assistant", content: "" },
    ]);
    scrollBottom(true);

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
      scrollBottom(false);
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
      <motion.div
        ref={panelRef}
        id="agent-chat-panel"
        data-slot="agent-chat-panel"
        role="dialog"
        aria-label="AI 助手"
        data-open={open ? "" : undefined}
        inert={!open}
        aria-hidden={!open || undefined}
        initial={false}
        animate={
          open
            ? { opacity: 1, scale: 1, y: 0 }
            : { opacity: 0, scale: reduce ? 1 : 0.94, y: reduce ? 0 : 12 }
        }
        transition={
          reduce
            ? { duration: 0.14 }
            : open
              ? { duration: 0.3, ease: PANEL_OPEN_EASE }
              : { duration: 0.2, ease: PANEL_CLOSE_EASE }
        }
        className={
          open
            ? "visible pointer-events-auto flex h-[min(30rem,calc(100svh-5rem))] w-[min(calc(100vw-2rem),23rem)] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-lg/10"
            : "invisible pointer-events-none absolute right-0 bottom-0 flex h-[min(30rem,calc(100svh-5rem))] w-[min(calc(100vw-2rem),23rem)] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-lg/10"
        }
      >
        {/* Minimal header */}
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3.5">
          <h2 className="truncate font-heading text-sm font-medium tracking-tight text-foreground">
            AI 助手
          </h2>

          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              id="agent-chat-new"
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="新对话"
              title="新对话"
              onClick={startNewChat}
              className="text-muted-foreground hover:text-foreground"
            >
              <RotateCcwIcon className="size-3.5" />
            </Button>
            <Button
              id="agent-chat-close"
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="关闭"
              title="关闭"
              onClick={closePanel}
              className="text-muted-foreground hover:text-foreground"
            >
              <XIcon className="size-4" />
            </Button>
          </div>
        </div>

        {/* Reader-aware message scroller */}
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            ref={viewportRef}
            onScroll={handleViewportScroll}
            className="h-full overflow-y-auto overscroll-contain px-3.5 py-3.5"
          >
            <div
              id="agent-chat-messages"
              className="flex min-h-full flex-col gap-3"
              aria-live="polite"
            >
              {messages.map((msg, idx) => {
                const isLast = idx === messages.length - 1;
                const isAssistantStreaming = msg.role === "assistant" && busy && isLast;
                return (
                  <AgentMessageRow
                    key={`${msg.role}-${idx}`}
                    from={msg.role}
                    animateIn={idx >= animatedFromIndex}
                  >
                    {msg.role === "user" ? (
                      msg.content
                    ) : (
                      <AgentStreamingResponse
                        content={msg.content}
                        status={isAssistantStreaming ? "streaming" : "complete"}
                      />
                    )}
                  </AgentMessageRow>
                );
              })}
              <div ref={bottomRef} />
            </div>
          </div>

          {/* Floating jump-to-bottom trigger when reader scrolls up */}
          <AnimatePresence initial={false}>
            {showJumpToBottom && (
              <motion.button
                type="button"
                aria-label="滚动到底部"
                title="回到底部"
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.92 }}
                transition={reduce ? { duration: 0.12, ease: EASE_OUT } : SPRING_SWAP}
                onClick={() => scrollBottom(true)}
                className="absolute right-3 bottom-2.5 z-10 inline-flex size-7 cursor-pointer items-center justify-center rounded-full border border-border bg-background/95 text-muted-foreground shadow-sm backdrop-blur-sm outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowDownIcon className="size-3.5" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        {/* Error banner */}
        <AnimatePresence initial={false}>
          {error && (
            <motion.div
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16, ease: EASE_OUT }}
              className="shrink-0 px-3 pb-2"
            >
              <Alert id="agent-chat-error" variant="error">
                <AlertCircleIcon />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Single-row compact prompt composer */}
        <div className="shrink-0 px-3 pt-1 pb-3">
          <AgentPromptComposer
            inputRef={inputRef}
            value={input}
            onValueChange={setInput}
            onSubmit={handleSubmit}
            busy={busy}
            placeholder="输入消息…"
          />
        </div>
      </motion.div>

      <motion.div
        initial={false}
        animate={open ? { opacity: 0, scale: reduce ? 1 : 0.85 } : { opacity: 1, scale: 1 }}
        transition={reduce ? { duration: 0.12 } : SPRING_PRESS}
        className={open ? "pointer-events-none absolute right-0 bottom-0" : "relative"}
      >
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
              ? "invisible pointer-events-none rounded-full shadow-lg"
              : "visible pointer-events-auto rounded-full shadow-lg"
          }
        >
          <MessageCircleIcon className="size-5" />
        </Button>
      </motion.div>
    </div>
  );
}
