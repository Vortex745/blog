"use client";

import {
  ArrowUpIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  HistoryIcon,
  MessageCircleIcon,
  SquareIcon,
  Trash2Icon,
} from "../icons";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  memo,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useRef,
  useState,
} from "react";
import { cn } from "../lib/utils";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ActionSwapIcon } from "./action-swap";
import {
  AgentActivity,
  ThinkingOrbPill,
  type AgentActivityItem,
  type AgentActivityStatus,
  type AgentRunPhase,
} from "./agent-activity";
import { Citations, shouldShowCitations, type AgentCitationItem } from "./agent-citations";
import { AgentMarkdown } from "./agent-markdown";
import { EASE_OUT, SPRING_MESSAGE, SPRING_PRESS, SPRING_SWAP } from "./ease";

export { ThinkingShimmer, type ThinkingShimmerProps } from "./agent-disclosure";

export interface AgentMessageRowProps {
  from: "user" | "assistant";
  /** Plays a one-time trailing-edge pop-up when newly sent in this session. */
  animateIn?: boolean;
  avatar?: ReactNode;
  header?: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Composable message row + bubble adapted from beui.dev/components/agents/message
 * and beui.dev/components/agents/message-bubble.
 */
export function AgentMessageRow({
  from,
  animateIn = false,
  avatar,
  header,
  children,
  className,
}: AgentMessageRowProps) {
  const reduce = useReducedMotion() ?? false;
  const isUser = from === "user";

  return (
    <motion.article
      data-slot="agent-message"
      data-from={from}
      aria-label={isUser ? "我的消息" : "AI 助手回复"}
      initial={
        animateIn && !reduce
          ? { opacity: 0, y: 8, scale: 0.96 }
          : animateIn
            ? { opacity: 0 }
            : false
      }
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reduce ? { duration: 0.12, ease: EASE_OUT } : SPRING_MESSAGE}
      style={{ transformOrigin: isUser ? "100% 100%" : "0% 100%" }}
      className={cn(
        "group/message flex w-full items-start gap-2.5",
        isUser ? "flex-row-reverse" : "flex-row",
        className,
      )}
    >
      {avatar && (
        <div
          data-slot="agent-message-avatar"
          aria-hidden="true"
          className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-border/80 bg-muted/80 text-muted-foreground [&_svg]:size-3.5"
        >
          {avatar}
        </div>
      )}

      <div
        data-slot="agent-message-content"
        className={cn("flex min-w-0 flex-1 flex-col gap-1", isUser ? "items-end" : "items-start")}
      >
        {header && (
          <div className="flex items-center gap-1.5 px-1 text-[11px] leading-none text-muted-foreground">
            {header}
          </div>
        )}
        <div
          data-slot="agent-message-bubble"
          data-variant={isUser ? "solid" : "plain"}
          className={cn(
            "relative text-sm leading-6 break-words",
            isUser
              ? "max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 whitespace-pre-wrap text-primary-foreground"
              : "w-full max-w-full px-0.5 py-0.5 text-foreground",
          )}
        >
          {children}
        </div>
      </div>
    </motion.article>
  );
}

export type AgentResponseStatus = "streaming" | "complete" | "error";

export interface AgentStreamingActivityData {
  status: AgentActivityStatus;
  phase: AgentRunPhase;
  items: readonly AgentActivityItem[];
  durationSec?: number;
}

export interface AgentStreamingResponseProps {
  content: string;
  status: AgentResponseStatus;
  thinkingLabel?: string;
  activity?: AgentStreamingActivityData;
  citations?: readonly AgentCitationItem[];
  onNavigate?: (href: string) => void;
  className?: string;
}

/**
 * Stable streamed response surface adapted from beui.dev/components/agents/streaming-response.
 */
export const AgentStreamingResponse = memo(function AgentStreamingResponse({
  content,
  status,
  thinkingLabel = "思考中…",
  activity,
  citations,
  onNavigate,
  className,
}: AgentStreamingResponseProps) {
  const reduce = useReducedMotion() ?? false;
  const [copied, setCopied] = useState(false);
  const [citationsOpen, setCitationsOpen] = useState(false);
  const [highlightedCitationId, setHighlightedCitationId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | undefined>(undefined);
  const highlightTimerRef = useRef<number | undefined>(undefined);
  const rootNodeRef = useRef<HTMLDivElement | null>(null);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    rootNodeRef.current = node;
    if (!node) return;
    return () => {
      rootNodeRef.current = null;
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = undefined;
      }
      if (highlightTimerRef.current !== undefined) {
        window.clearTimeout(highlightTimerRef.current);
        highlightTimerRef.current = undefined;
      }
    };
  }, []);

  const isStreaming = status === "streaming";
  const showActions = status === "complete" && content.trim().length > 0;
  const activeCitations = citations && citations.length > 0 ? citations : [];
  const citationsAllowed = shouldShowCitations(content, activeCitations);
  const showCitationsPanel = status === "complete" && citationsAllowed;
  const hasActivity = Boolean(
    activity &&
    (activity.status === "working" ||
      activity.items.length > 0 ||
      activity.durationSec !== undefined),
  );

  function handleSelectCitation(citationId: string) {
    setCitationsOpen(true);
    setHighlightedCitationId(citationId);
    if (highlightTimerRef.current !== undefined) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedCitationId((current) => (current === citationId ? null : current));
    }, 2200);

    window.requestAnimationFrame(() => {
      const root = rootNodeRef.current;
      if (!root) return;
      const items = root.querySelectorAll<HTMLElement>('[data-slot="citation-item"]');
      for (const item of items) {
        if (item.dataset.citationId === citationId) {
          item.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
          break;
        }
      }
    });
  }

  async function handleCopy() {
    if (!content) return;
    try {
      await navigator.clipboard?.writeText(content);
      setCopied(true);
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1600);
    } catch {}
  }

  return (
    <div
      ref={containerRef}
      data-slot="agent-streaming-response"
      data-state={status}
      aria-busy={isStreaming}
      className={cn("flex w-full flex-col", className)}
    >
      {hasActivity && activity && (
        <AgentActivity
          status={activity.status}
          phase={activity.phase}
          items={activity.items}
          durationSec={activity.durationSec}
          onNavigate={onNavigate}
          className={content ? "mb-2" : undefined}
        />
      )}

      {content ? (
        <AgentMarkdown
          content={content}
          citations={citationsAllowed ? activeCitations : undefined}
          highlightedCitationId={highlightedCitationId}
          onSelectCitation={handleSelectCitation}
          onNavigate={onNavigate}
          isStreaming={isStreaming}
        />
      ) : isStreaming && !hasActivity ? (
        <div className="py-0.5">
          <ThinkingOrbPill phase="solving" label={thinkingLabel} />
        </div>
      ) : null}

      {showCitationsPanel && (
        <Citations
          citations={activeCitations}
          open={citationsOpen}
          onOpenChange={setCitationsOpen}
          highlightedId={highlightedCitationId}
          onNavigate={onNavigate}
          className="mt-2"
        />
      )}

      <AnimatePresence initial={false}>
        {showActions && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.1 : 0.18, ease: EASE_OUT }}
            className="mt-1 flex items-center"
          >
            <motion.button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={copied ? "已复制回复" : "复制回复"}
              title={copied ? "已复制" : "复制回复"}
              whileTap={reduce ? undefined : { scale: 0.92 }}
              transition={SPRING_PRESS}
              className="-ml-1 inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground/70 outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ActionSwapIcon
                value={copied ? "copied" : "copy"}
                animation="blur"
                className="size-3.5"
              >
                {copied ? (
                  <CheckIcon className="size-3.5 text-success-foreground" />
                ) : (
                  <CopyIcon className="size-3.5" />
                )}
              </ActionSwapIcon>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export interface AgentPromptComposerProps {
  formId?: string;
  inputId?: string;
  sendButtonId?: string;
  inputRef?: Ref<HTMLTextAreaElement>;
  value: string;
  onValueChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  busy?: boolean;
  maxLength?: number;
  placeholder?: string;
  className?: string;
}

const MIN_TEXTAREA_HEIGHT = 32;
const MAX_TEXTAREA_HEIGHT = 120;

function syncTextareaHeight(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = "auto";
  const next = Math.min(Math.max(textarea.scrollHeight, MIN_TEXTAREA_HEIGHT), MAX_TEXTAREA_HEIGHT);
  textarea.style.height = `${next}px`;
}

/**
 * Compact single-row auto-growing prompt composer with spring Send/Stop button morphing (zero useEffect).
 */
export function AgentPromptComposer({
  formId = "agent-chat-form",
  inputId = "agent-chat-input",
  sendButtonId = "agent-chat-send",
  inputRef,
  value,
  onValueChange,
  onSubmit,
  busy = false,
  maxLength = 4000,
  placeholder = "输入消息…",
  className,
}: AgentPromptComposerProps) {
  const reduce = useReducedMotion() ?? false;
  const canSend = busy || value.trim().length > 0;
  const showCharCount = value.length >= maxLength - 400;

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    onSubmit(event);
    if (!busy) {
      const textarea = event.currentTarget.querySelector("textarea");
      if (textarea) {
        textarea.style.height = `${MIN_TEXTAREA_HEIGHT}px`;
      }
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.defaultPrevented ||
      event.key !== "Enter" ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      // Safari reports isComposing=false on the Enter that confirms an IME candidate (keyCode 229).
      event.keyCode === 229
    ) {
      return;
    }
    event.preventDefault();
    if (!busy && !value.trim()) return;
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form
      id={formId}
      data-slot="agent-prompt-composer"
      onSubmit={handleFormSubmit}
      className={cn(
        "flex w-full items-end gap-1.5 rounded-3xl border border-input bg-background p-1.5 pl-3.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 dark:bg-input/24",
        className,
      )}
    >
      <textarea
        ref={inputRef}
        id={inputId}
        rows={1}
        maxLength={maxLength}
        disabled={busy}
        value={value}
        placeholder={placeholder}
        aria-label="输入消息"
        autoComplete="off"
        onChange={(event) => {
          onValueChange(event.target.value);
          syncTextareaHeight(event.currentTarget);
        }}
        onKeyDown={handleKeyDown}
        className="block max-h-[120px] min-h-[32px] flex-1 resize-none overflow-y-auto bg-transparent py-1 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/70 disabled:cursor-not-allowed disabled:opacity-60"
      />

      {showCharCount && (
        <span className="shrink-0 self-end pb-1.5 text-[11px] text-muted-foreground tabular-nums">
          {value.length}/{maxLength}
        </span>
      )}

      <motion.button
        id={sendButtonId}
        type="submit"
        disabled={!canSend}
        aria-label={busy ? "停止生成" : "发送"}
        whileTap={reduce || !canSend ? undefined : { scale: 0.92 }}
        transition={SPRING_PRESS}
        className={cn(
          "relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-35",
          busy
            ? "border border-destructive/30 bg-destructive/10 text-destructive-foreground hover:bg-destructive/15"
            : "bg-primary text-primary-foreground hover:bg-primary/90",
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={busy ? "stop" : "send"}
            initial={reduce ? { opacity: 1 } : { opacity: 0, y: 4, scale: 0.8 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.8 }}
            transition={reduce ? { duration: 0 } : SPRING_SWAP}
            className="grid place-items-center"
          >
            {busy ? (
              <SquareIcon className="size-3 fill-current" />
            ) : (
              <ArrowUpIcon className="size-4" />
            )}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </form>
  );
}

export interface AgentChatSessionItem {
  id: string;
  title: string;
  messageCount: number;
  updatedAt: number;
}

export interface AgentHistoryDropdownProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessions: readonly AgentChatSessionItem[];
  activeSessionId: string;
  onSelectSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAll: () => void;
  disabled?: boolean;
}

function formatSessionTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hour = String(date.getHours()).padStart(2, "0");
  const minute = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hour}:${minute}`;
}

/**
 * Icon + dropdown conversation history switcher built on Base UI Popover (zero useEffect).
 */
export function AgentHistoryDropdown({
  open,
  onOpenChange,
  sessions,
  activeSessionId,
  onSelectSession,
  onDeleteSession,
  onClearAll,
  disabled = false,
}: AgentHistoryDropdownProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            id="agent-chat-history"
            type="button"
            variant="ghost"
            size="xs"
            disabled={disabled}
            aria-label="消息记录"
            title="消息记录"
            className="h-7 gap-1 px-1.5 text-muted-foreground hover:text-foreground"
          />
        }
      >
        <HistoryIcon className="size-3.5" />
        {sessions.length > 0 && (
          <span className="font-mono text-[11px] tabular-nums">{sessions.length}</span>
        )}
        <ChevronDownIcon className="size-3 opacity-70" />
      </PopoverTrigger>

      <PopoverPopup
        id="agent-chat-history-menu"
        align="end"
        side="bottom"
        sideOffset={6}
        className="w-68 overflow-hidden p-0"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
          <span className="font-medium text-xs text-foreground">消息记录</span>
          {sessions.length > 0 && (
            <button
              id="agent-chat-history-clear"
              type="button"
              onClick={() => {
                onClearAll();
                onOpenChange(false);
              }}
              className="cursor-pointer rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-destructive-foreground"
            >
              清空
            </button>
          )}
        </div>

        <div className="max-h-56 overflow-y-auto p-1">
          {sessions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-1.5 py-6 text-center text-muted-foreground text-xs">
              <HistoryIcon className="size-4 opacity-50" />
              <span>暂无消息记录</span>
            </div>
          ) : (
            <div className="flex flex-col gap-0.5" role="list" aria-label="历史对话列表">
              {sessions.map((session) => {
                const isActive = session.id === activeSessionId;
                const timeLabel = formatSessionTimestamp(session.updatedAt);
                return (
                  <div
                    key={session.id}
                    role="listitem"
                    data-chat-session-item={session.id}
                    className={cn(
                      "group flex items-center gap-1 rounded-lg transition-colors",
                      isActive ? "bg-accent/80" : "hover:bg-accent/50",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onOpenChange(false);
                        onSelectSession(session.id);
                      }}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <MessageCircleIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-xs text-foreground">
                          {session.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground tabular-nums">
                          {session.messageCount} 条{timeLabel ? ` · ${timeLabel}` : ""}
                        </div>
                      </div>
                      {isActive && (
                        <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-foreground" />
                      )}
                    </button>

                    <button
                      type="button"
                      aria-label={`删除记录 ${session.title}`}
                      title="删除记录"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDeleteSession(session.id);
                      }}
                      className="mr-1 inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground/70 outline-none transition-colors hover:bg-background/80 hover:text-destructive-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
