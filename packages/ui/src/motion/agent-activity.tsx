"use client";

import { motion, useReducedMotion } from "motion/react";
import { type MouseEvent, type ReactNode, useCallback, useId, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  CircleIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  NewspaperIcon,
  SearchIcon,
  UserIcon,
} from "../icons";
import { cn } from "../lib/utils";
import { isSafeCitationUrl, type AgentCitationItem } from "./agent-citations";
import { AgentDisclosure, ThinkingShimmer } from "./agent-disclosure";
import { EASE_OUT } from "./ease";

export type AgentRunPhase = "searching" | "solving" | "composing" | "complete";
export type AgentActivityStatus = "working" | "complete";

export type AgentActivityCitation = {
  id: string;
  title: string;
  url: string;
  kind: NonNullable<AgentCitationItem["kind"]>;
};

export type AgentActivityItem =
  | {
      id: string;
      type: "step";
      label: string;
      status: "pending" | "active" | "complete";
      meta?: string;
    }
  | {
      id: string;
      type: "search";
      query: string;
      results: AgentActivityCitation[];
      moreCount?: number;
    }
  | {
      id: string;
      type: "text";
      content: string;
    };

export const RUN_PHASE_META: Record<AgentRunPhase, { label: string }> = {
  searching: { label: "检索站内内容…" },
  solving: { label: "正在思考求解…" },
  composing: { label: "正在生成回复…" },
  complete: { label: "已完成" },
};

export interface ThinkingOrbPillProps {
  phase?: AgentRunPhase;
  label?: string;
  className?: string;
}

export function ThinkingOrbPill({ phase = "solving", label, className }: ThinkingOrbPillProps) {
  const resolvedLabel = label ?? RUN_PHASE_META[phase].label;

  return (
    <span
      data-slot="thinking-orb-pill"
      data-phase={phase}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-border/80 bg-muted/45 px-2.5 py-1 text-xs",
        className,
      )}
    >
      <span
        data-slot="thinking-indicator"
        aria-hidden="true"
        className="inline-flex h-4 w-5 shrink-0 items-center justify-center gap-0.5 text-foreground/75"
      >
        <span className="agent-chat-thinking-dot" />
        <span className="agent-chat-thinking-dot" />
        <span className="agent-chat-thinking-dot" />
      </span>
      <ThinkingShimmer>{resolvedLabel}</ThinkingShimmer>
    </span>
  );
}

function buildActivitySummary(items: readonly AgentActivityItem[], durationSec?: number): string {
  let searchCount = 0;
  let stepCount = 0;

  for (const item of items) {
    if (item.type === "search") {
      searchCount += item.results.length + (item.moreCount ?? 0);
    } else if (item.type === "step") {
      stepCount += 1;
    }
  }

  const durationLabel =
    typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec > 0
      ? `${durationSec.toFixed(1)}s`
      : "";

  if (searchCount > 0 && durationLabel) {
    return `检索 ${searchCount} 篇内容 · 思考 ${durationLabel}`;
  }
  if (searchCount > 0) {
    return `检索 ${searchCount} 篇内容`;
  }
  if (durationLabel) {
    return `思考 ${durationLabel}`;
  }
  if (stepCount > 0) {
    return `完成 ${stepCount} 个步骤`;
  }
  return "思考过程";
}

export interface AgentActivityProps {
  status: AgentActivityStatus;
  phase?: AgentRunPhase;
  items: readonly AgentActivityItem[];
  durationSec?: number;
  summary?: string;
  maxHeight?: number;
  renderWorkingStatus?: () => ReactNode;
  onNavigate?: (href: string) => void;
  className?: string;
}

/**
 * Live agent execution log adapted from beUI AgentActivity.
 * Auto-collapses when status transitions from "working" to "complete" using
 * render-time state tracking and React 19 ref callback height measurement (zero useEffect).
 */
export function AgentActivity({
  status,
  phase = status === "working" ? "searching" : "complete",
  items,
  durationSec,
  summary,
  maxHeight = 148,
  renderWorkingStatus,
  onNavigate,
  className,
}: AgentActivityProps) {
  const reduce = useReducedMotion() ?? false;
  const panelId = `agent-activity-${useId()}`;
  const working = status === "working";

  const [expanded, setExpanded] = useState(working);
  const [prevStatus, setPrevStatus] = useState<AgentActivityStatus>(status);
  if (prevStatus !== status) {
    setPrevStatus(status);
    setExpanded(status === "working");
  }

  const [measuredHeight, setMeasuredHeight] = useState(0);
  const contentRef = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const measure = () => {
      const next = Math.ceil(node.scrollHeight);
      setMeasuredHeight((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);

  const isVisible = working || expanded;
  const hasItems = items.length > 0;
  const cappedWorkingHeight =
    working && measuredHeight > 0 ? Math.min(measuredHeight, maxHeight) : "auto";
  const streamOffset = working && measuredHeight > maxHeight ? -(measuredHeight - maxHeight) : 0;
  const resolvedSummary = summary ?? buildActivitySummary(items, durationSec);

  function handleCitationLinkClick(event: MouseEvent<HTMLAnchorElement>, url: string) {
    if (
      !onNavigate ||
      !url.startsWith("/") ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    onNavigate(url);
  }

  return (
    <div
      data-slot="agent-activity"
      data-state={working ? "working" : expanded ? "open" : "closed"}
      className={cn("flex w-full flex-col gap-1.5", className)}
    >
      <div className="flex items-center">
        {working ? (
          renderWorkingStatus ? (
            renderWorkingStatus()
          ) : (
            <ThinkingOrbPill phase={phase} />
          )
        ) : (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={panelId}
            disabled={!hasItems}
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-muted/45 px-2.5 py-1 text-xs text-muted-foreground outline-none transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-muted/45 disabled:hover:text-muted-foreground"
          >
            <CheckIcon className="size-3 shrink-0 text-success-foreground" />
            <span className="truncate font-medium tabular-nums">{resolvedSummary}</span>
            {hasItems && (
              <motion.span
                aria-hidden="true"
                animate={{ rotate: expanded ? 180 : 0 }}
                transition={reduce ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
                className="inline-flex shrink-0 items-center justify-center"
              >
                <ChevronDownIcon className="size-3 opacity-75" />
              </motion.span>
            )}
          </button>
        )}
      </div>

      {hasItems && (
        <AgentDisclosure
          id={panelId}
          open={isVisible}
          openHeight={working ? cappedWorkingHeight : "auto"}
          className="rounded-xl border border-border/70 bg-muted/30"
        >
          <div className={cn(!working && "max-h-56 overflow-y-auto")}>
            <motion.div
              ref={contentRef}
              initial={false}
              animate={{ y: streamOffset }}
              transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
              className="flex flex-col gap-2 px-2.5 py-2"
            >
              {items.map((item) => {
                if (item.type === "step") {
                  return (
                    <div
                      key={item.id}
                      data-slot="agent-activity-step"
                      data-status={item.status}
                      className="flex items-center justify-between gap-2 text-xs leading-5"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {item.status === "complete" ? (
                          <CheckIcon className="size-3 shrink-0 text-success-foreground" />
                        ) : item.status === "active" ? (
                          <CircleIcon className="size-3 shrink-0 text-foreground" />
                        ) : (
                          <CircleIcon className="size-3 shrink-0 text-muted-foreground/50" />
                        )}
                        <span
                          className={cn(
                            "truncate",
                            item.status === "active"
                              ? "font-medium text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {item.label}
                        </span>
                      </span>
                      {item.meta && (
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                          {item.meta}
                        </span>
                      )}
                    </div>
                  );
                }

                if (item.type === "search") {
                  return (
                    <div
                      key={item.id}
                      data-slot="agent-activity-search"
                      className="flex flex-col gap-1.5 border-l border-border/80 pl-2.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <SearchIcon className="size-3 shrink-0" />
                        <span className="truncate">{item.query}</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        {item.results.map((result) => {
                          const Icon =
                            result.kind === "about"
                              ? UserIcon
                              : result.kind === "project"
                                ? FolderKanbanIcon
                                : NewspaperIcon;
                          const safe = isSafeCitationUrl(result.url);
                          const isExternal = safe && !result.url.startsWith("/");

                          if (!safe) {
                            return (
                              <div
                                key={result.id}
                                className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-foreground/85"
                              >
                                <Icon className="size-3 shrink-0 text-muted-foreground" />
                                <span className="truncate">{result.title}</span>
                              </div>
                            );
                          }

                          return (
                            <a
                              key={result.id}
                              href={result.url}
                              target={isExternal ? "_blank" : undefined}
                              rel={isExternal ? "noopener noreferrer" : undefined}
                              onClick={(event) => handleCitationLinkClick(event, result.url)}
                              className="group/hit flex items-center justify-between gap-1.5 rounded-md px-1.5 py-1 text-xs text-foreground/85 outline-none transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <Icon className="size-3 shrink-0 text-muted-foreground" />
                                <span className="truncate">{result.title}</span>
                              </span>
                              {isExternal && (
                                <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground/70 transition-colors group-hover/hit:text-foreground" />
                              )}
                            </a>
                          );
                        })}
                        {typeof item.moreCount === "number" && item.moreCount > 0 && (
                          <span className="px-1.5 text-[11px] text-muted-foreground tabular-nums">
                            +{item.moreCount} 项更多结果
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <p
                    key={item.id}
                    data-slot="agent-activity-text"
                    className="border-l border-border/80 pl-2.5 text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap break-words"
                  >
                    {item.content}
                  </p>
                );
              })}
            </motion.div>
          </div>
        </AgentDisclosure>
      )}
    </div>
  );
}
