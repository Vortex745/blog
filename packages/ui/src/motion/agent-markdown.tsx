import { Fragment, useMemo, type ReactNode } from "react";
import { cn } from "../lib/utils";
import {
  Citation,
  isSafeCitationUrl,
  parseInlineCitations,
  type AgentCitationItem,
} from "./agent-citations";

type MarkdownBlock =
  | { type: "paragraph" | "heading" | "quote" | "unordered"; lines: string[] }
  | { type: "ordered"; start: number; lines: string[] }
  | { type: "code"; language: string; text: string };

export function parseAgentMarkdownBlocks(content: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  const lines = content.split(/\r\n?|\n/);
  let block: Exclude<MarkdownBlock, { type: "code" }> | undefined;

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const fence = /^[ \t]*```(.*)$/.exec(line);
    if (fence) {
      const start = ++index;
      while (index < lines.length && !/^[ \t]*```[ \t]*$/.test(lines[index])) index++;
      blocks.push({
        type: "code",
        language: fence[1].trim(),
        text: lines.slice(start, index).join("\n"),
      });
      block = undefined;
      continue;
    }
    if (!line.trim()) {
      block = undefined;
      continue;
    }

    const marker = /^[ \t]*(#{1,4}[ \t]+|[-*+][ \t]+|(\d{1,9})\.[ \t]+|>[ \t]?)/.exec(line);
    const prefix = marker?.[1][0];
    const type =
      prefix === "#"
        ? "heading"
        : prefix === ">"
          ? "quote"
          : marker?.[2] !== undefined
            ? "ordered"
            : marker
              ? "unordered"
              : "paragraph";
    const text = marker ? line.slice(marker[0].length) : line;
    if (block?.type === type && type !== "heading") {
      block.lines.push(text);
    } else {
      block =
        type === "ordered"
          ? { type, start: Number(marker?.[2]), lines: [text] }
          : { type, lines: [text] };
      blocks.push(block);
    }
  }
  return blocks;
}

type InlinePart =
  | { type: "text" | "code"; text: string }
  | { type: "link"; text: string; href: string }
  | { type: "strong" | "em"; children: InlinePart[] };

export function parseAgentMarkdownInline(line: string): InlinePart[] {
  const parts: InlinePart[] = [];
  const frames: { marker: string; parts: InlinePart[] }[] = [];
  const tokens = /`([^`\r\n]+)`|\[([^[\]\r\n]+)\]\(|\*\*|__|\*/g;
  const target = () => frames.at(-1)?.parts ?? parts;
  const pushText = (text: string) => {
    if (!text) return;
    const last = target().at(-1);
    if (last?.type === "text") last.text += text;
    else target().push({ type: "text", text });
  };
  const unwrapFrame = () => {
    const frame = frames.pop();
    if (!frame) return;
    pushText(frame.marker);
    for (const part of frame.parts) {
      if (part.type === "text") pushText(part.text);
      else target().push(part);
    }
  };

  let offset = 0;
  for (let token = tokens.exec(line); token; token = tokens.exec(line)) {
    pushText(line.slice(offset, token.index));
    offset = tokens.lastIndex;
    if (token[1] !== undefined) {
      target().push({ type: "code", text: token[1] });
    } else if (token[2] !== undefined) {
      let depth = 1;
      let end = offset;
      for (; end < line.length && depth > 0; end++) {
        if (line[end] === "(") depth++;
        if (line[end] === ")") depth--;
      }
      if (depth !== 0) {
        pushText(line.slice(token.index));
        offset = line.length;
        break;
      }
      const href = line.slice(offset, end - 1).trim();
      target().push({
        type: "link",
        text: token[2],
        href: isSafeCitationUrl(href) && !/[\t\r\n]/.test(href) ? href : "",
      });
      offset = tokens.lastIndex = end;
    } else {
      let marker = token[0];
      if (
        marker === "**" &&
        frames.at(-1)?.marker === "*" &&
        frames.at(-2)?.marker === "**" &&
        line[offset] === "*"
      ) {
        marker = "*";
        offset = --tokens.lastIndex;
      }
      const matching = frames.findIndex((frame) => frame.marker === marker);
      if (matching === -1) {
        frames.push({ marker, parts: [] });
      } else {
        while (frames.length > matching + 1) unwrapFrame();
        const frame = frames.pop();
        if (frame?.parts.length) {
          target().push({ type: marker === "*" ? "em" : "strong", children: frame.parts });
        } else {
          pushText(marker + marker);
        }
      }
    }
  }
  pushText(line.slice(offset));
  while (frames.length) unwrapFrame();
  return parts;
}

export interface AgentMarkdownProps {
  content: string;
  citations?: readonly AgentCitationItem[];
  highlightedCitationId?: string | null;
  onSelectCitation?: (citationId: string) => void;
  onNavigate?: (href: string) => void;
  isStreaming?: boolean;
  className?: string;
}

export function AgentMarkdown({
  content,
  citations = [],
  highlightedCitationId,
  onSelectCitation,
  onNavigate,
  isStreaming,
  className,
}: AgentMarkdownProps) {
  const blocks = useMemo(() => parseAgentMarkdownBlocks(content), [content]);
  const caret = isStreaming ? (
    <span
      aria-hidden="true"
      className="ml-1 inline-block h-3.5 w-1.5 translate-y-0.5 rounded-[2px] bg-foreground/70 align-baseline motion-safe:animate-caret-blink"
    />
  ) : null;

  const renderInline = (parts: InlinePart[]): ReactNode[] =>
    parts.map((part, index) => {
      switch (part.type) {
        case "code":
          return (
            <code key={index} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.8125rem]">
              {part.text}
            </code>
          );
        case "strong":
          return <strong key={index}>{renderInline(part.children)}</strong>;
        case "em":
          return <em key={index}>{renderInline(part.children)}</em>;
        case "link": {
          if (!part.href) return part.text;
          const { href } = part;
          const external = !href.startsWith("/");
          return (
            <a
              key={index}
              href={href}
              target={external ? "_blank" : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              onClick={
                external || !onNavigate
                  ? undefined
                  : (event) => {
                      if (
                        event.defaultPrevented ||
                        event.button !== 0 ||
                        event.metaKey ||
                        event.ctrlKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      onNavigate(href);
                    }
              }
              className="underline decoration-border underline-offset-2 hover:decoration-current"
            >
              {part.text}
            </a>
          );
        }
        case "text":
          if (citations.length === 0 || !part.text.includes("[")) return part.text;
          return (
            <Fragment key={index}>
              {parseInlineCitations(part.text, citations).map((part, index) =>
                part.type === "text" ? (
                  part.text
                ) : (
                  <Citation
                    key={index}
                    index={part.index}
                    citation={part.citation}
                    active={highlightedCitationId === part.citation.id}
                    onSelect={onSelectCitation}
                  />
                ),
              )}
            </Fragment>
          );
      }
    });

  return (
    <div className={cn("min-w-0 space-y-2 text-sm leading-6 text-foreground", className)}>
      {blocks.length === 0 && caret}
      {blocks.map((block, index) => {
        const end = index === blocks.length - 1 ? caret : null;
        if (block.type === "code") {
          return (
            <pre
              key={index}
              className="overflow-x-auto rounded-lg border border-border/70 bg-muted/60 px-2.5 py-2 font-mono text-xs leading-5"
            >
              <code>{block.text}</code>
              {end}
            </pre>
          );
        }
        if (block.type === "ordered" || block.type === "unordered") {
          const items = block.lines.map((line, index) => (
            <li key={index}>
              {renderInline(parseAgentMarkdownInline(line))}
              {index === block.lines.length - 1 ? end : null}
            </li>
          ));
          return block.type === "ordered" ? (
            <ol
              key={index}
              start={block.start === 1 ? undefined : block.start}
              className="list-decimal space-y-1 pl-4"
            >
              {items}
            </ol>
          ) : (
            <ul key={index} className="list-disc space-y-1 pl-4">
              {items}
            </ul>
          );
        }
        const lines = block.lines.map((line, index) => (
          <Fragment key={index}>
            {index > 0 && <br />}
            {renderInline(parseAgentMarkdownInline(line))}
          </Fragment>
        ));
        if (block.type === "quote") {
          return (
            <blockquote
              key={index}
              className="border-l-2 border-border pl-2.5 text-muted-foreground"
            >
              {lines}
              {end}
            </blockquote>
          );
        }
        return (
          <p
            key={index}
            className={
              block.type === "heading" ? "text-sm font-semibold text-foreground" : undefined
            }
          >
            {lines}
            {end}
          </p>
        );
      })}
    </div>
  );
}
