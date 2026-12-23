import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircleIcon,
  ArrowDownIcon,
  Link2Icon,
  MessageCircleIcon,
  PlusIcon,
  XIcon,
} from "../icons";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type {
  AgentActivityCitation,
  AgentActivityItem,
  AgentActivityStatus,
  AgentRunPhase,
} from "../motion/agent-activity";
import type { AgentCitationItem } from "../motion/agent-citations";
import { AnimatedBadge } from "../motion/animated-badge";
import {
  AgentHistoryDropdown,
  AgentMessageRow,
  AgentPromptComposer,
  AgentStreamingResponse,
  type AgentChatSessionItem,
} from "../motion/agent-primitives";
import {
  EASE_OUT,
  EASE_PANEL_CLOSE,
  EASE_PANEL_OPEN,
  SPRING_PRESS,
  SPRING_SWAP,
} from "../motion/ease";
import { Alert, AlertDescription } from "../ui/alert";
import { Button } from "../ui/button";
import {
  applyAgentChatEvent,
  MAX_REASONING_CHARS,
  parseAgentChatSseChunk,
  type AgentChatStream,
} from "./agent-chat-sse";

type ChatActivitySnapshot = {
  status: AgentActivityStatus;
  phase: AgentRunPhase;
  items: AgentActivityItem[];
  durationSec?: number;
};

type ChatMessage = {
  id: number;
  role: "user" | "assistant";
  content: string;
  citations?: AgentCitationItem[];
  activity?: ChatActivitySnapshot;
};
type ChatSession = {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
};
type ChatStoreState = {
  activeSessionId: string;
  sessions: ChatSession[];
};
type ChatPanel = "closed" | "open" | "history";
type ActiveRun = { sessionId: string; assistantId: number; stop: () => void };

const SESSION_KEY = "agent-chat-session-id";
const HISTORY_KEY = "agent-chat-history";
const SESSIONS_KEY = "agent-chat-sessions";
const HISTORY_LIMIT = 50;
const MAX_SESSIONS = 20;
const MAX_CITATIONS = 6;
const MAX_ACTIVITY_ITEMS = 12;
const PERSIST_INTERVAL_MS = 500;
let nextMessageId = 0;
const FOLLOW_THRESHOLD_PX = 56;
const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FALLBACK_ERROR = "AI 助手暂时不可用，请稍后再试。";
const INTERRUPTED_ERROR = "连接中断，请稍后重试";

function sanitizeCitationKind(kind: unknown): AgentCitationItem["kind"] {
  return kind === "article" || kind === "project" || kind === "about" ? kind : undefined;
}

function sanitizeCitations(input: unknown): AgentCitationItem[] {
  if (!Array.isArray(input)) return [];
  const results: AgentCitationItem[] = [];
  const seen = new Set<string>();

  for (const raw of input) {
    if (results.length >= MAX_CITATIONS) break;
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!title) continue;

    const url = typeof item.url === "string" && item.url.trim() ? item.url.trim() : undefined;
    const rawId = typeof item.id === "string" && item.id.trim() ? item.id.trim() : "";
    const id = rawId || url || `source-${results.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const kind = sanitizeCitationKind(item.kind);
    const domain =
      typeof item.domain === "string" && item.domain.trim() ? item.domain.trim() : undefined;

    results.push({ id, title, url, kind, domain });
  }

  return results;
}

function sanitizeActivityCitation(
  raw: unknown,
  fallbackIndex: number,
): AgentActivityCitation | null {
  if (!raw || typeof raw !== "object") return null;
  const item = raw as Record<string, unknown>;
  const title = typeof item.title === "string" ? item.title.trim() : "";
  const url = typeof item.url === "string" ? item.url.trim() : "";
  if (!title || !url) return null;
  const id =
    typeof item.id === "string" && item.id.trim() ? item.id.trim() : `${url}-${fallbackIndex}`;
  const kind = sanitizeCitationKind(item.kind) ?? "article";
  return { id, title, url, kind };
}

function sanitizeActivity(input: unknown): ChatActivitySnapshot | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) return undefined;
  const record = input as Record<string, unknown>;
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items: AgentActivityItem[] = [];

  for (const raw of rawItems) {
    if (items.length >= MAX_ACTIVITY_ITEMS) break;
    if (!raw || typeof raw !== "object") continue;
    const entry = raw as Record<string, unknown>;
    const id =
      typeof entry.id === "string" && entry.id.trim()
        ? entry.id.trim()
        : `item-${items.length + 1}`;

    if (entry.type === "step" && typeof entry.label === "string" && entry.label.trim()) {
      const status = entry.status === "pending" ? "pending" : "complete";
      const meta =
        typeof entry.meta === "string" && entry.meta.trim() ? entry.meta.trim() : undefined;
      items.push({ id, type: "step", label: entry.label.trim(), status, meta });
    } else if (entry.type === "search" && typeof entry.query === "string") {
      const rawResults = Array.isArray(entry.results) ? entry.results : [];
      const results: AgentActivityCitation[] = [];
      for (const candidate of rawResults) {
        if (results.length >= MAX_CITATIONS) break;
        const parsed = sanitizeActivityCitation(candidate, results.length);
        if (parsed) results.push(parsed);
      }
      const moreCount =
        typeof entry.moreCount === "number" &&
        Number.isFinite(entry.moreCount) &&
        entry.moreCount > 0
          ? Math.floor(entry.moreCount)
          : undefined;
      items.push({ id, type: "search", query: entry.query.trim(), results, moreCount });
    } else if (entry.type === "text" && typeof entry.content === "string" && entry.content.trim()) {
      items.push({
        id,
        type: "text",
        content: entry.content.slice(0, MAX_REASONING_CHARS),
      });
    }
  }

  const durationSec =
    typeof record.durationSec === "number" &&
    Number.isFinite(record.durationSec) &&
    record.durationSec >= 0
      ? record.durationSec
      : undefined;

  if (items.length === 0 && durationSec === undefined) return undefined;

  // Normalize any persisted "working" snapshot to "complete".
  return {
    status: "complete",
    phase: "complete",
    items,
    durationSec,
  };
}

/**
 * Safely decodes the base64url UTF-8 JSON payload sent in the `x-agent-sources` response header.
 */
export function parseAgentSourcesHeader(header: string | null): AgentCitationItem[] {
  if (!header || !header.trim()) return [];
  try {
    const normalized = header.trim().replaceAll("-", "+").replaceAll("_", "/");
    const pad = normalized.length % 4;
    const padded = pad === 0 ? normalized : normalized + "=".repeat(4 - pad);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder("utf-8").decode(bytes);
    const parsed: unknown = JSON.parse(decoded);
    return sanitizeCitations(parsed);
  } catch {
    return [];
  }
}

function sanitizeMessages(input: unknown): ChatMessage[] {
  if (!Array.isArray(input)) return [];
  const sanitized: ChatMessage[] = [];

  for (const raw of input) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if ((item.role !== "user" && item.role !== "assistant") || typeof item.content !== "string") {
      continue;
    }
    if (item.role === "assistant" && !item.content) continue;

    if (item.role === "user") {
      sanitized.push({ id: nextMessageId++, role: "user", content: item.content });
      continue;
    }

    const citations = sanitizeCitations(item.citations);
    const activity = sanitizeActivity(item.activity);
    sanitized.push({
      id: nextMessageId++,
      role: "assistant",
      content: item.content,
      ...(citations.length > 0 ? { citations } : {}),
      ...(activity ? { activity } : {}),
    });
  }

  return sanitized.slice(-HISTORY_LIMIT);
}

function deriveSessionTitle(messages: readonly ChatMessage[]): string {
  const firstUser = messages.find((item) => item.role === "user" && item.content.trim());
  if (!firstUser) return "新对话";
  const singleLine = firstUser.content.replace(/\s+/g, " ").trim();
  return singleLine.length > 22 ? `${singleLine.slice(0, 22)}…` : singleLine;
}

function validSessionId(value: unknown): string | null {
  return typeof value === "string" && SESSION_ID_PATTERN.test(value) ? value : null;
}

function createSessionId(): string {
  return crypto.randomUUID();
}

function loadStore(): ChatStoreState {
  try {
    const rawSessions = localStorage.getItem(SESSIONS_KEY);
    if (rawSessions) {
      const parsed: unknown = JSON.parse(rawSessions);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const record = parsed as { activeSessionId?: unknown; sessions?: unknown };
        const rawList = Array.isArray(record.sessions) ? record.sessions : [];
        const seen = new Set<string>();
        const sessions: ChatSession[] = [];
        for (const item of rawList) {
          if (!item || typeof item !== "object") continue;
          const candidate = item as Partial<ChatSession>;
          const id = validSessionId(candidate.id);
          if (!id || seen.has(id)) continue;
          const messages = sanitizeMessages(candidate.messages);
          if (messages.length === 0) continue;
          seen.add(id);
          sessions.push({
            id,
            title:
              typeof candidate.title === "string" && candidate.title.trim()
                ? candidate.title.trim()
                : deriveSessionTitle(messages),
            messages,
            updatedAt:
              typeof candidate.updatedAt === "number" && Number.isFinite(candidate.updatedAt)
                ? candidate.updatedAt
                : Date.now(),
          });
        }
        sessions.sort((a, b) => b.updatedAt - a.updatedAt);
        const capped = sessions.slice(0, MAX_SESSIONS);
        const activeSessionId =
          validSessionId(record.activeSessionId) ?? capped[0]?.id ?? createSessionId();
        return { activeSessionId, sessions: capped };
      }
    }

    // One-time migration from single-session legacy storage keys.
    const legacyId = validSessionId(localStorage.getItem(SESSION_KEY)) ?? createSessionId();
    const rawHistory = localStorage.getItem(HISTORY_KEY);
    const legacyMessages = rawHistory ? sanitizeMessages(JSON.parse(rawHistory)) : [];
    const sessions: ChatSession[] =
      legacyMessages.length > 0
        ? [
            {
              id: legacyId,
              title: deriveSessionTitle(legacyMessages),
              messages: legacyMessages,
              updatedAt: Date.now(),
            },
          ]
        : [];
    return { activeSessionId: legacyId, sessions };
  } catch {
    return { activeSessionId: createSessionId(), sessions: [] };
  }
}

function saveStore(state: ChatStoreState): void {
  try {
    localStorage.setItem(
      SESSIONS_KEY,
      JSON.stringify({
        activeSessionId: state.activeSessionId,
        sessions: state.sessions.flatMap((session) => {
          const messages = session.messages
            .filter((item) => item.role === "user" || item.content)
            .map(({ role, content, activity, citations }) => ({
              role,
              content,
              activity,
              citations,
            }));
          return messages.length ? [{ ...session, messages }] : [];
        }),
      }),
    );
  } catch {}
}

const EMPTY_MESSAGES: ChatMessage[] = [];
const EMPTY_STORE_STATE: ChatStoreState = { activeSessionId: "", sessions: [] };
let cachedStore: ChatStoreState | null = null;
const storeListeners = new Set<() => void>();

function getStoreSnapshot(): ChatStoreState {
  if (typeof window === "undefined") return EMPTY_STORE_STATE;
  if (cachedStore === null) {
    cachedStore = loadStore();
  }
  return cachedStore;
}

function getStoreServerSnapshot(): ChatStoreState {
  return EMPTY_STORE_STATE;
}

function subscribeStore(listener: () => void, hasLocalRun: () => boolean): () => void {
  storeListeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // Storage snapshots omit an empty draft and its identity. The local run owns the cache until it saves its final snapshot.
    if (hasLocalRun()) return;
    if (
      event.key === SESSIONS_KEY ||
      event.key === HISTORY_KEY ||
      event.key === SESSION_KEY ||
      event.key === null
    ) {
      cachedStore = null;
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function commitStore(
  updater: (current: ChatStoreState) => ChatStoreState,
  { persist = true }: { persist?: boolean } = {},
): void {
  const prev = getStoreSnapshot();
  const next = updater(prev);
  if (next === prev) return;
  cachedStore = next;
  if (persist) saveStore(next);
  for (const listener of storeListeners) {
    listener();
  }
}

function getMessagesForSession(state: ChatStoreState, sessionId: string): ChatMessage[] {
  return state.sessions.find((item) => item.id === sessionId)?.messages ?? EMPTY_MESSAGES;
}

function updateSessionMessages(
  state: ChatStoreState,
  sessionId: string,
  updater: (current: ChatMessage[]) => ChatMessage[],
): ChatStoreState {
  const existing = state.sessions.find((item) => item.id === sessionId);
  const prevMessages = existing?.messages ?? EMPTY_MESSAGES;
  const nextMessages = updater(prevMessages);
  if (nextMessages === prevMessages) return state;

  const others = state.sessions.filter((item) => item.id !== sessionId);
  if (nextMessages.length === 0) {
    return {
      activeSessionId: state.activeSessionId,
      sessions: others,
    };
  }

  const updatedSession: ChatSession = {
    id: sessionId,
    title: existing?.title ?? deriveSessionTitle(nextMessages),
    messages: nextMessages.slice(-HISTORY_LIMIT),
    updatedAt: Date.now(),
  };

  return {
    activeSessionId: state.activeSessionId,
    sessions: [updatedSession, ...others].slice(0, MAX_SESSIONS),
  };
}

export type AgentPageContext = {
  kind: "article" | "project";
  title: string;
  path: string;
};

export interface AgentChatProps {
  currentPath?: string;
  pageContext?: AgentPageContext | null;
  dockHidden?: boolean;
  onPanelOpenChange?: (open: boolean) => void;
  onNavigate?: (href: string) => void;
}

export function AgentChat({
  currentPath,
  pageContext = null,
  dockHidden = false,
  onPanelOpenChange,
  onNavigate,
}: AgentChatProps = {}) {
  const reduce = useReducedMotion() ?? false;
  const [panel, setPanel] = useState<ChatPanel>("closed");
  const [dismissedContextPath, setDismissedContextPath] = useState<string | null>(null);
  const activeContext =
    pageContext && pageContext.path !== dismissedContextPath ? pageContext : null;
  const effectiveCurrentPath = pageContext ? activeContext?.path : currentPath;
  const [activeRun, setActiveRun] = useState<ActiveRun | null>(null);
  const open = panel !== "closed";
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const runRef = useRef<ActiveRun | null>(null);
  const subscribe = useCallback(
    (listener: () => void) => subscribeStore(listener, () => runRef.current !== null),
    [],
  );
  const store = useSyncExternalStore(subscribe, getStoreSnapshot, getStoreServerSnapshot);

  const messages = getMessagesForSession(store, store.activeSessionId);
  const busy = activeRun !== null && activeRun.sessionId === store.activeSessionId;

  const sessionItems = useMemo<AgentChatSessionItem[]>(
    () =>
      store.sessions
        .filter((session) => session.messages.length > 0)
        .map((session) => ({
          id: session.id,
          title: session.title,
          messageCount: session.messages.filter(
            (msg) => !(msg.role === "assistant" && !msg.content),
          ).length,
          updatedAt: session.updatedAt,
        })),
    [store.sessions],
  );

  const [animatedIds, setAnimatedIds] = useState<readonly number[]>([]);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const followingRef = useRef(true);
  const mountedRef = useRef(true);
  const pendingScroll = useRef<{ frame: number; force: boolean } | null>(null);
  const historyOpenRef = useRef(false);
  const escapeHandlerRef = useRef<((event: KeyboardEvent) => void) | null>(null);

  const handleHistoryOpenChange = useCallback((nextOpen: boolean) => {
    historyOpenRef.current = nextOpen;
    setPanel((current) => (current === "closed" ? current : nextOpen ? "history" : "open"));
  }, []);

  const scrollBottom = useCallback((force = false) => {
    if (!panelRef.current?.hasAttribute("data-open") || (!force && !followingRef.current)) return;
    if (pendingScroll.current) {
      pendingScroll.current.force ||= force;
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      const pending = pendingScroll.current;
      pendingScroll.current = null;
      if (!mountedRef.current || !panelRef.current?.hasAttribute("data-open")) return;
      if (!pending?.force && !followingRef.current) return;
      const viewport = viewportRef.current;
      if (viewport) {
        viewport.scrollTop = viewport.scrollHeight;
      } else {
        bottomRef.current?.scrollIntoView({ block: "end" });
      }
      followingRef.current = true;
      setShowJumpToBottom(false);
    });
    pendingScroll.current = { frame, force };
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
      document.removeEventListener("keydown", escapeHandlerRef.current, true);
      escapeHandlerRef.current = null;
    }
  }, []);

  const closePanel = useCallback(() => {
    handleHistoryOpenChange(false);
    setPanel("closed");
    onPanelOpenChange?.(false);
    detachEscape();
    window.requestAnimationFrame(() => {
      if (!panelRef.current?.hasAttribute("data-open")) fabRef.current?.focus();
    });
  }, [detachEscape, handleHistoryOpenChange, onPanelOpenChange]);

  const openPanel = useCallback(() => {
    handleHistoryOpenChange(false);
    setPanel("open");
    onPanelOpenChange?.(true);
    setAnimatedIds([]);
    if (!escapeHandlerRef.current) {
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !historyOpenRef.current) {
          closePanel();
        }
      };
      escapeHandlerRef.current = onKeyDown;
      document.addEventListener("keydown", onKeyDown, true);
    }
    window.requestAnimationFrame(() => {
      if (!panelRef.current?.hasAttribute("data-open")) return;
      inputRef.current?.focus();
      scrollBottom(true);
    });
  }, [closePanel, handleHistoryOpenChange, onPanelOpenChange, scrollBottom]);

  const rootRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
        runRef.current?.stop();
        if (pendingScroll.current) window.cancelAnimationFrame(pendingScroll.current.frame);
        pendingScroll.current = null;
        detachEscape();
      };
    },
    [detachEscape],
  );

  function startNewChat() {
    runRef.current?.stop();
    const nextSessionId = createSessionId();
    commitStore((current) => ({
      activeSessionId: nextSessionId,
      sessions: current.sessions.filter((session) => session.messages.length > 0),
    }));
    setAnimatedIds([]);
    setError("");
    followingRef.current = true;
    setShowJumpToBottom(false);
    openPanel();
  }

  function handleSelectSession(sessionId: string) {
    const snapshot = getStoreSnapshot();
    if (
      sessionId === snapshot.activeSessionId ||
      !snapshot.sessions.some((item) => item.id === sessionId)
    )
      return;
    runRef.current?.stop();
    commitStore((current) => ({
      ...current,
      activeSessionId: sessionId,
    }));
    setAnimatedIds([]);
    setError("");
    followingRef.current = true;
    setShowJumpToBottom(false);
    scrollBottom(true);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  }

  function handleDeleteSession(sessionId: string) {
    const current = getStoreSnapshot();
    const removingActive = current.activeSessionId === sessionId;
    if (removingActive) {
      runRef.current?.stop();
    }
    const remaining = getStoreSnapshot().sessions.filter((item) => item.id !== sessionId);
    const nextActiveId = removingActive
      ? (remaining[0]?.id ?? createSessionId())
      : current.activeSessionId;
    commitStore(() => ({
      activeSessionId: nextActiveId,
      sessions: remaining,
    }));
    if (removingActive) {
      setAnimatedIds([]);
      setError("");
      scrollBottom(true);
    }
  }

  function handleClearAllSessions() {
    runRef.current?.stop();
    const nextSessionId = createSessionId();
    commitStore(() => ({
      activeSessionId: nextSessionId,
      sessions: [],
    }));
    setAnimatedIds([]);
    setError("");
    followingRef.current = true;
    setShowJumpToBottom(false);
  }

  async function sendMessage(text: string, requestPath?: string) {
    const sessionId = getStoreSnapshot().activeSessionId || createSessionId();
    const userId = nextMessageId++;
    const assistantId = nextMessageId++;
    const controller = new AbortController();
    const startedAt = Date.now();
    let stream: AgentChatStream = { status: "streaming", content: "", reasoning: "" };

    const run: ActiveRun = {
      sessionId,
      assistantId,
      stop() {
        finish();
        controller.abort();
      },
    };
    runRef.current = run;
    setActiveRun(run);
    setAnimatedIds([userId, assistantId]);
    setError("");
    followingRef.current = true;
    setShowJumpToBottom(false);
    commitStore((current) =>
      updateSessionMessages({ ...current, activeSessionId: sessionId }, sessionId, (list) => [
        ...list,
        { id: userId, role: "user", content: text },
        {
          id: assistantId,
          role: "assistant",
          content: "",
          activity: {
            status: "working",
            phase: "searching",
            items: [{ id: "retrieve", type: "step", label: "检索站内内容", status: "active" }],
          },
        },
      ]),
    );
    let lastPersistedAt = performance.now();
    scrollBottom(true);

    function patchAssistant(updater: (last: ChatMessage) => ChatMessage | null, persist = true) {
      commitStore(
        (current) =>
          updateSessionMessages(current, sessionId, (list) => {
            const last = list.at(-1);
            if (last?.id !== assistantId) return list;
            const next = updater(last);
            if (next === last) return list;
            return next ? [...list.slice(0, -1), next] : list.slice(0, -1);
          }),
        { persist },
      );
      if (persist) lastPersistedAt = performance.now();
    }

    function projectReply(last: ChatMessage, terminal: boolean): ChatMessage | null {
      if (terminal && !stream.content) return null;
      const activity = last.activity;
      if (!activity) return { ...last, content: stream.content };
      let items = activity.items;
      if (stream.reasoning) {
        const reasoning: AgentActivityItem = {
          id: "reasoning",
          type: "text",
          content: stream.reasoning,
        };
        const previous = items.find((item) => item.id === "reasoning");
        if (!previous) items = [...items, reasoning];
        else if (previous.type === "text" && previous.content !== stream.reasoning) {
          items = items.map((item) => (item === previous ? reasoning : item));
        }
      }
      const nextActivity: ChatActivitySnapshot =
        activity.status === "working" && (terminal || stream.content)
          ? {
              status: "complete",
              phase: "complete",
              items: items.map((item) =>
                item.type === "step" && item.status === "active"
                  ? { ...item, status: "complete" }
                  : item,
              ),
              durationSec: Math.max(0.1, Math.round((Date.now() - startedAt) / 100) / 10),
            }
          : items === activity.items
            ? activity
            : { ...activity, items };
      return { ...last, content: stream.content, activity: nextActivity };
    }

    function finish(error = "") {
      if (runRef.current !== run) return;
      runRef.current = null;
      patchAssistant((last) => projectReply(last, true));
      if (!mountedRef.current) return;
      setActiveRun(null);
      if (getStoreSnapshot().activeSessionId !== sessionId) return;
      if (error) setError(error);
      scrollBottom();
      window.requestAnimationFrame(() => {
        if (
          !runRef.current &&
          getStoreSnapshot().activeSessionId === sessionId &&
          panelRef.current?.hasAttribute("data-open")
        ) {
          inputRef.current?.focus();
        }
      });
    }

    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          sessionId,
          message: text,
          ...(requestPath ? { currentPath: requestPath } : {}),
        }),
        signal: controller.signal,
      });
      if (runRef.current !== run) return;

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok || !response.body || !contentType.includes("text/event-stream")) {
        const data: unknown = await response.json().catch(() => null);
        const message = data && typeof data === "object" && "message" in data ? data.message : null;
        finish(typeof message === "string" && message ? message : FALLBACK_ERROR);
        return;
      }

      const sources = parseAgentSourcesHeader(response.headers.get("x-agent-sources"));
      const searchResults: AgentActivityCitation[] = sources
        .filter((item): item is AgentCitationItem & { url: string } => Boolean(item.url))
        .map(({ id, title, url, kind = "article" }) => ({ id, title, url, kind }));
      const items: AgentActivityItem[] = [
        {
          id: "retrieve",
          type: "step",
          label: "检索站内内容",
          status: "complete",
          meta: sources.length > 0 ? `命中 ${sources.length} 篇` : "未命中",
        },
      ];
      if (searchResults.length > 0) {
        const query = text.replace(/\s+/g, " ").trim();
        items.push({
          id: "search-results",
          type: "search",
          query: query.length > 36 ? `${query.slice(0, 36)}…` : query,
          results: searchResults,
        });
      }
      items.push({ id: "solve", type: "step", label: "分析问题与组织回答", status: "active" });
      patchAssistant((last) => ({
        ...last,
        citations: sources.length > 0 ? sources : undefined,
        activity: { status: "working", phase: "solving", items },
      }));
      scrollBottom();

      reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (runRef.current !== run) return;
        const batch = parseAgentChatSseChunk(
          buffer + decoder.decode(value, { stream: !done }),
          done,
        );
        buffer = batch.remainder;
        const next: AgentChatStream = batch.events.reduce(applyAgentChatEvent, stream);
        const changed = next !== stream;
        stream = next;
        if (stream.status === "completed") {
          finish();
          return;
        }
        if (stream.status === "failed") {
          finish(stream.message || FALLBACK_ERROR);
          return;
        }
        if (done) {
          finish(INTERRUPTED_ERROR);
          return;
        }
        if (changed) {
          patchAssistant(
            (last) => projectReply(last, false),
            performance.now() - lastPersistedAt >= PERSIST_INTERVAL_MS,
          );
          scrollBottom();
        }
      }
    } catch {
      finish(INTERRUPTED_ERROR);
    } finally {
      if (reader) {
        void reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (runRef.current) {
      const stopOnly = runRef.current.sessionId === getStoreSnapshot().activeSessionId;
      runRef.current.stop();
      if (stopOnly) return;
    }
    const text = input.trim();
    if (!text) return;
    setInput("");
    void sendMessage(text, effectiveCurrentPath);
  }

  return (
    <div
      ref={rootRef}
      id="agent-chat-root"
      className={
        dockHidden
          ? "fixed right-3.5 bottom-4 z-40 lg:right-6 lg:bottom-6"
          : "fixed right-3.5 bottom-[4.75rem] z-40 lg:right-6 min-[1440px]:bottom-6"
      }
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
              ? { duration: 0.3, ease: EASE_PANEL_OPEN }
              : { duration: 0.2, ease: EASE_PANEL_CLOSE }
        }
        className={
          open
            ? "visible pointer-events-auto flex h-[min(30rem,calc(100svh-6.5rem))] w-[min(calc(100vw-2rem),23rem)] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)] min-[1440px]:h-[min(30rem,calc(100svh-5rem))]"
            : "invisible pointer-events-none absolute right-0 bottom-0 flex h-[min(30rem,calc(100svh-6.5rem))] w-[min(calc(100vw-2rem),23rem)] origin-bottom-right flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)] min-[1440px]:h-[min(30rem,calc(100svh-5rem))]"
        }
      >
        {/* Minimal header with optional page context chip and history dropdown */}
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/70 px-3.5">
          <h2 className="shrink-0 font-heading text-sm font-medium tracking-tight text-foreground">
            AI 助手
          </h2>

          <div className="flex min-w-0 flex-1 items-center justify-start">
            <AnimatePresence initial={false}>
              {activeContext && (
                <motion.div
                  key="agent-context-bar"
                  id="agent-chat-context"
                  initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.16, ease: EASE_OUT }}
                  className="flex min-w-0 max-w-full items-center"
                >
                  <AnimatedBadge
                    status="info"
                    size="sm"
                    contentKey={activeContext.path}
                    icon={<Link2Icon className="size-3" />}
                    title={activeContext.title}
                    className="min-w-0 max-w-full shrink justify-start gap-1 pr-0.5 pl-2"
                    trailing={
                      <Button
                        id="agent-chat-context-dismiss"
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="取消关联当前页面"
                        title="取消关联当前页面"
                        onClick={() => setDismissedContextPath(activeContext.path)}
                        className="size-5 shrink-0 rounded-full p-0 text-info-foreground/75 before:rounded-full hover:bg-info/20 hover:text-info-foreground sm:size-4.5 [&_svg:not([class*='size-'])]:size-3 sm:[&_svg:not([class*='size-'])]:size-3"
                      >
                        <XIcon className="size-3" />
                      </Button>
                    }
                  >
                    {activeContext.title}
                  </AnimatedBadge>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <AgentHistoryDropdown
              open={panel === "history"}
              onOpenChange={handleHistoryOpenChange}
              sessions={sessionItems}
              activeSessionId={store.activeSessionId}
              onSelectSession={handleSelectSession}
              onDeleteSession={handleDeleteSession}
              onClearAll={handleClearAllSessions}
            />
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
              <PlusIcon className="size-3.5" />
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
              {messages.map((msg) => {
                const isAssistantStreaming = activeRun?.assistantId === msg.id;
                return (
                  <AgentMessageRow
                    key={msg.id}
                    from={msg.role}
                    animateIn={animatedIds.includes(msg.id)}
                  >
                    {msg.role === "user" ? (
                      msg.content
                    ) : (
                      <AgentStreamingResponse
                        content={msg.content}
                        status={isAssistantStreaming ? "streaming" : "complete"}
                        activity={msg.activity}
                        citations={msg.citations}
                        onNavigate={onNavigate}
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
              ? "invisible pointer-events-none rounded-full shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)]"
              : "visible pointer-events-auto rounded-full shadow-[0_8px_24px_-8px_rgb(0_0_0/0.16)]"
          }
        >
          <MessageCircleIcon className="size-5" />
        </Button>
      </motion.div>
    </div>
  );
}
