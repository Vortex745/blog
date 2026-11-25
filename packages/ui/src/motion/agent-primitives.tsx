"use client";

import { ArrowUpIcon, CheckIcon, CopyIcon, LoaderCircleIcon, SquareIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useRef,
  useState,
} from "react";
import { cn } from "../lib/utils";
import { ActionSwapIcon } from "./action-swap";
import { EASE_OUT, SPRING_PRESS, SPRING_SWAP } from "./ease";

// Trailing-edge spring entrance adapted from beui.dev/components/agents/message.
const MESSAGE_POP_UP = {
  type: "spring",
  stiffness: 480,
  damping: 32,
  mass: 0.62,
} as const;

export interface ThinkingShimmerProps {
  children?: ReactNode;
  className?: string;
}

/**
 * Shimmering agent status text adapted from beui.dev/components/agents/loading-states.
 * Uses static `.beui-text-shimmer` keyframes in globals.css (zero useEffect, reduced-motion safe).
 */
export function ThinkingShimmer({
  children = "正在检索站内内容并思考…",
  className,
}: ThinkingShimmerProps) {
  return (
    <span
      role="status"
      aria-label={typeof children === "string" ? children : "正在思考"}
      data-slot="thinking-shimmer"
      className={cn(
        "beui-text-shimmer inline-flex items-center font-medium text-xs leading-5",
        className,
      )}
    >
      {children}
    </span>
  );
}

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
      transition={reduce ? { duration: 0.12, ease: EASE_OUT } : MESSAGE_POP_UP}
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
          data-variant={isUser ? "solid" : "soft"}
          className={cn(
            "relative max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 break-words whitespace-pre-wrap",
            isUser
              ? "rounded-br-md bg-primary text-primary-foreground shadow-xs"
              : "w-full max-w-full rounded-bl-md border border-border/75 bg-muted/45 text-foreground",
          )}
        >
          {children}
        </div>
      </div>
    </motion.article>
  );
}

export type AgentResponseStatus = "streaming" | "complete" | "error";

export interface AgentStreamingResponseProps {
  content: string;
  status: AgentResponseStatus;
  thinkingLabel?: string;
  className?: string;
}

/**
 * Stable streamed response surface adapted from beui.dev/components/agents/streaming-response.
 * Shows ThinkingShimmer while awaiting first token and reveals a spring copy action on completion.
 */
export function AgentStreamingResponse({
  content,
  status,
  thinkingLabel = "正在检索站内内容并思考…",
  className,
}: AgentStreamingResponseProps) {
  const reduce = useReducedMotion() ?? false;
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | undefined>(undefined);

  const containerRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    return () => {
      if (copyTimerRef.current !== undefined) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = undefined;
      }
    };
  }, []);

  const isStreaming = status === "streaming";
  const showActions = status === "complete" && content.trim().length > 0;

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
      {content ? (
        <div className="min-w-0 text-sm leading-6 text-foreground">
          <span>{content}</span>
          {isStreaming && (
            <span
              aria-hidden="true"
              className="ml-1 inline-block h-3.5 w-1.5 translate-y-0.5 rounded-[2px] bg-foreground/70 align-baseline motion-safe:animate-caret-blink"
            />
          )}
        </div>
      ) : isStreaming ? (
        <div className="flex items-center gap-2 py-0.5">
          <LoaderCircleIcon
            className="size-3.5 shrink-0 text-muted-foreground/80 motion-safe:animate-spin"
            aria-hidden="true"
          />
          <ThinkingShimmer>{thinkingLabel}</ThinkingShimmer>
        </div>
      ) : null}

      <AnimatePresence initial={false}>
        {showActions && (
          <motion.div
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.1 : 0.2, ease: EASE_OUT }}
            className="mt-2 flex items-center justify-end border-t border-border/50 pt-1.5"
          >
            <motion.button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={copied ? "已复制回复" : "复制回复"}
              title={copied ? "已复制" : "复制回复"}
              whileTap={reduce ? undefined : { scale: 0.92 }}
              transition={SPRING_PRESS}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-muted-foreground outline-none transition-colors hover:bg-background/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ActionSwapIcon
                value={copied ? "copied" : "copy"}
                animation="blur"
                className="size-3"
              >
                {copied ? (
                  <CheckIcon className="size-3 text-success-foreground" />
                ) : (
                  <CopyIcon className="size-3" />
                )}
              </ActionSwapIcon>
              <span>{copied ? "已复制" : "复制"}</span>
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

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

const MIN_TEXTAREA_HEIGHT = 36;
const MAX_TEXTAREA_HEIGHT = 120;

function syncTextareaHeight(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = "auto";
  const next = Math.min(Math.max(textarea.scrollHeight, MIN_TEXTAREA_HEIGHT), MAX_TEXTAREA_HEIGHT);
  textarea.style.height = `${next}px`;
}

/**
 * Auto-growing prompt composer with spring Send/Stop button morphing,
 * adapted from beui.dev/components/agents/prompt-input (zero useEffect).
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
  placeholder = "输入你想了解的博客内容…",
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
      event.nativeEvent.isComposing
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
        "flex w-full flex-col gap-1.5 rounded-2xl border border-input bg-background px-2.5 pt-2 pb-2 shadow-xs/5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20 dark:bg-input/24",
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
        className="block max-h-[120px] min-h-[36px] w-full resize-none overflow-y-auto bg-transparent px-1 py-1 text-sm leading-6 text-foreground outline-none placeholder:text-muted-foreground/75 disabled:cursor-not-allowed disabled:opacity-60"
      />

      <div className="flex items-center justify-between gap-2 px-1">
        <span className="truncate text-[11px] text-muted-foreground/80 tabular-nums">
          {showCharCount ? `${value.length} / ${maxLength}` : "Enter 发送 · Shift+Enter 换行"}
        </span>

        <motion.button
          id={sendButtonId}
          type="submit"
          disabled={!canSend}
          aria-label={busy ? "停止生成" : "发送"}
          whileTap={reduce || !canSend ? undefined : { scale: 0.92 }}
          transition={SPRING_PRESS}
          className={cn(
            "relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-40",
            busy
              ? "border border-destructive/30 bg-destructive/10 text-destructive-foreground hover:bg-destructive/15"
              : "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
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
      </div>
    </form>
  );
}
