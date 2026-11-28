"use client";

import { motion, useReducedMotion } from "motion/react";
import { type MouseEvent, useId, useState } from "react";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FolderKanbanIcon,
  GlobeIcon,
  NewspaperIcon,
  UserIcon,
} from "../icons";
import { cn } from "../lib/utils";
import { AgentDisclosure } from "./agent-disclosure";
import { EASE_OUT } from "./ease";

export interface AgentCitationItem {
  id: string;
  title: string;
  url?: string;
  kind?: "article" | "project" | "about";
  domain?: string;
}

export type CitationTextPart =
  | { type: "text"; text: string }
  | { type: "citation"; index: number; citation: AgentCitationItem };

const CITATION_KIND_ICONS = {
  article: NewspaperIcon,
  project: FolderKanbanIcon,
  about: UserIcon,
};

const REFUSAL_PREFIXES = ["很抱歉，目前博客没有相关内容", "目前内容我还不懂"] as const;

/**
 * Returns false when citations are empty or the assistant reply is a standard refusal.
 */
export function shouldShowCitations(
  content: string,
  citations: readonly AgentCitationItem[],
): boolean {
  if (citations.length === 0) return false;
  const trimmed = content.trim();
  if (!trimmed) return false;
  const normalized = trimmed.replace(/[。.!！\s]+$/g, "");
  return !REFUSAL_PREFIXES.some((prefix) => normalized === prefix || trimmed.startsWith(prefix));
}

/**
 * Splits reply text on `[n]` (1–2 digits). Only converts markers with `1 <= n <= citations.length`;
 * all out-of-range markers (such as `[0]` or `[9]`) remain literal text.
 */
export function parseInlineCitations(
  content: string,
  citations: readonly AgentCitationItem[],
): CitationTextPart[] {
  if (!content) return [];
  if (citations.length === 0) {
    return [{ type: "text", text: content }];
  }

  const parts: CitationTextPart[] = [];
  const pattern = /\[(\d{1,2})\]/g;
  let lastIndex = 0;

  const pushText = (chunk: string) => {
    if (!chunk) return;
    const prev = parts[parts.length - 1];
    if (prev && prev.type === "text") {
      prev.text += chunk;
    } else {
      parts.push({ type: "text", text: chunk });
    }
  };

  for (const match of content.matchAll(pattern)) {
    const start = match.index ?? 0;
    const full = match[0];
    const index = Number.parseInt(match[1] ?? "", 10);

    if (start > lastIndex) {
      pushText(content.slice(lastIndex, start));
    }

    if (Number.isInteger(index) && index >= 1 && index <= citations.length) {
      const citation = citations[index - 1];
      if (citation) {
        parts.push({ type: "citation", index, citation });
      } else {
        pushText(full);
      }
    } else {
      pushText(full);
    }

    lastIndex = start + full.length;
  }

  if (lastIndex < content.length) {
    pushText(content.slice(lastIndex));
  }

  return parts;
}

// `//host` and `/\host` resolve to another origin, so they are not site paths.
export function isSafeCitationUrl(url: string | undefined): url is string {
  if (!url) return false;
  if (url.startsWith("//") || url.startsWith("/\\")) return false;
  return url.startsWith("/") || url.startsWith("https://") || url.startsWith("http://");
}

function resolveCitationSubtitle(item: AgentCitationItem): string {
  if (item.domain) return item.domain;
  if (item.kind === "article") return "文章";
  if (item.kind === "project") return "项目";
  if (item.kind === "about") return "关于";
  if (item.url?.startsWith("http")) {
    try {
      return new URL(item.url).hostname;
    } catch {
      return "";
    }
  }
  return "";
}

export interface CitationProps {
  index: number;
  citation: AgentCitationItem;
  active?: boolean;
  onSelect?: (citationId: string) => void;
  className?: string;
}

/**
 * Inline numbered citation pill button rendered inside assistant reply text.
 */
export function Citation({ index, citation, active = false, onSelect, className }: CitationProps) {
  return (
    <button
      type="button"
      data-slot="citation-marker"
      data-citation-id={citation.id}
      data-active={active ? "" : undefined}
      aria-label={`查看引用 ${index}`}
      title={citation.title}
      onClick={() => onSelect?.(citation.id)}
      className={cn(
        "mx-0.5 inline-flex h-[1.125rem] min-w-[1.125rem] -translate-y-[0.0625rem] cursor-pointer items-center justify-center rounded-full border px-1 align-baseline font-mono text-[11px] font-medium leading-none tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-muted text-foreground/85 hover:border-foreground/30 hover:bg-accent hover:text-foreground",
        className,
      )}
    >
      {index}
    </button>
  );
}

export interface CitationListProps {
  citations: readonly AgentCitationItem[];
  highlightedId?: string | null;
  onNavigate?: (href: string) => void;
  className?: string;
}

export function CitationList({
  citations,
  highlightedId,
  onNavigate,
  className,
}: CitationListProps) {
  const reduce = useReducedMotion() ?? false;

  function handleLinkClick(event: MouseEvent<HTMLAnchorElement>, url: string) {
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
      role="list"
      aria-label="参考来源列表"
      data-slot="citation-list"
      className={cn("flex flex-col gap-1 p-1.5", className)}
    >
      {citations.map((item, idx) => {
        const index = idx + 1;
        const isHighlighted = highlightedId === item.id;
        const safeUrl = isSafeCitationUrl(item.url) ? item.url : null;
        const isExternal = Boolean(safeUrl && !safeUrl.startsWith("/"));
        const subtitle = resolveCitationSubtitle(item);
        const Icon = item.kind ? CITATION_KIND_ICONS[item.kind] : GlobeIcon;

        const rowContent = (
          <>
            <span
              className={cn(
                "inline-flex size-4 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-medium tabular-nums transition-colors",
                isHighlighted
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {index}
            </span>
            <Icon className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
              {item.title}
            </span>
            {subtitle && (
              <span className="shrink-0 text-[11px] text-muted-foreground">{subtitle}</span>
            )}
            {isExternal && (
              <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground/75" />
            )}
          </>
        );

        const rowClassName = cn(
          "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left outline-none transition-colors",
          isHighlighted
            ? "bg-accent ring-1 ring-border"
            : safeUrl
              ? "hover:bg-accent/70 focus-visible:ring-2 focus-visible:ring-ring"
              : undefined,
        );

        return (
          <motion.div
            key={item.id}
            role="listitem"
            data-slot="citation-item"
            data-citation-id={item.id}
            data-highlighted={isHighlighted ? "" : undefined}
            initial={reduce ? false : { opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={
              reduce
                ? { duration: 0 }
                : { duration: 0.16, delay: Math.min(idx * 0.03, 0.15), ease: EASE_OUT }
            }
          >
            {safeUrl ? (
              <a
                href={safeUrl}
                target={isExternal ? "_blank" : undefined}
                rel={isExternal ? "noopener noreferrer" : undefined}
                onClick={(event) => handleLinkClick(event, safeUrl)}
                className={rowClassName}
              >
                {rowContent}
              </a>
            ) : (
              <div className={rowClassName}>{rowContent}</div>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

export interface CitationsProps {
  citations: readonly AgentCitationItem[];
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  highlightedId?: string | null;
  onNavigate?: (href: string) => void;
  className?: string;
}

/**
 * Collapsible source citation panel adapted from beUI Citations (zero useEffect).
 */
export function Citations({
  citations,
  open: openProp,
  defaultOpen = false,
  onOpenChange,
  highlightedId,
  onNavigate,
  className,
}: CitationsProps) {
  const reduce = useReducedMotion() ?? false;
  const panelId = `agent-citations-${useId()}`;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : uncontrolledOpen;

  if (citations.length === 0) return null;

  function toggle() {
    const next = !open;
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  }

  return (
    <div
      data-slot="citations"
      data-state={open ? "open" : "closed"}
      className={cn("flex w-full flex-col gap-1.5", className)}
    >
      <div className="flex items-center">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={toggle}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-muted/45 px-2.5 py-1 text-xs text-muted-foreground outline-none transition-colors hover:bg-muted/80 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BookOpenIcon className="size-3.5 shrink-0" />
          <span className="font-medium">参考来源</span>
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-background/80 px-1 font-mono text-[11px] text-foreground/80 tabular-nums">
            {citations.length}
          </span>
          <motion.span
            aria-hidden="true"
            animate={{ rotate: open ? 180 : 0 }}
            transition={reduce ? { duration: 0 } : { duration: 0.2, ease: EASE_OUT }}
            className="inline-flex shrink-0 items-center justify-center"
          >
            <ChevronDownIcon className="size-3 opacity-75" />
          </motion.span>
        </button>
      </div>

      <AgentDisclosure
        id={panelId}
        open={open}
        className="rounded-xl border border-border/70 bg-muted/30"
      >
        <CitationList citations={citations} highlightedId={highlightedId} onNavigate={onNavigate} />
      </AgentDisclosure>
    </div>
  );
}
