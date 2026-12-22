import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import c from "highlight.js/lib/languages/c";
import cpp from "highlight.js/lib/languages/cpp";
import csharp from "highlight.js/lib/languages/csharp";
import css from "highlight.js/lib/languages/css";
import diff from "highlight.js/lib/languages/diff";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import go from "highlight.js/lib/languages/go";
import ini from "highlight.js/lib/languages/ini";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import kotlin from "highlight.js/lib/languages/kotlin";
import markdownLang from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import plaintext from "highlight.js/lib/languages/plaintext";
import python from "highlight.js/lib/languages/python";
import ruby from "highlight.js/lib/languages/ruby";
import rust from "highlight.js/lib/languages/rust";
import scss from "highlight.js/lib/languages/scss";
import shell from "highlight.js/lib/languages/shell";
import sql from "highlight.js/lib/languages/sql";
import swift from "highlight.js/lib/languages/swift";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import katex from "katex";
import MarkdownIt, { type StateBlock, type StateInline, type Token } from "markdown-it";
import {
  findDoubleDollarClose,
  findInlineMathClose,
  isBackslashEscaped,
  stripMarkdown,
} from "./markdown-text";

export { stripMarkdown };

export type MarkdownTocItem = {
  depth: number;
  id: string;
  text: string;
};

type RenderMarkdownOptions = {
  emptyHtml?: string;
  includeToc?: boolean;
  headingIdPrefix?: string;
};

const REGISTERED_LANGUAGES = [
  ["bash", bash],
  ["c", c],
  ["cpp", cpp],
  ["csharp", csharp],
  ["css", css],
  ["diff", diff],
  ["dockerfile", dockerfile],
  ["go", go],
  ["ini", ini],
  ["java", java],
  ["javascript", javascript],
  ["json", json],
  ["kotlin", kotlin],
  ["markdown", markdownLang],
  ["php", php],
  ["plaintext", plaintext],
  ["python", python],
  ["ruby", ruby],
  ["rust", rust],
  ["scss", scss],
  ["shell", shell],
  ["sql", sql],
  ["swift", swift],
  ["typescript", typescript],
  ["xml", xml],
  ["yaml", yaml],
] as const;

for (const [name, definition] of REGISTERED_LANGUAGES) {
  hljs.registerLanguage(name, definition);
}

const HTML_ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ENTITIES[char] ?? char);
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function safeUrl(value: string, allowImageData = false): string {
  const raw = value.trim();
  if (!raw || hasControlChar(raw)) return "";
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) return raw;
  if (raw.startsWith("#") || raw.startsWith("./") || raw.startsWith("../")) {
    return raw;
  }
  if (allowImageData && /^data:image\/(?!svg\+xml)/i.test(raw)) return raw;
  if (/^(https?:|mailto:|tel:)/i.test(raw)) return raw;
  return "";
}

function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}

function renderKatex(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, {
    displayMode,
    throwOnError: false,
    trust: false,
    strict: false,
    output: "htmlAndMathml",
  });
}

export function extractReadmeSummary(markdown: string): string | null {
  if (!markdown || markdown.length < 20) return null;

  let text = markdown.replace(/<!--[\s\S]*?-->/g, "");
  text = text.replace(/\[!\[.*?\]\(.*?\)\]\(.*?\)/g, "");
  text = text.replace(
    /!\[.*?(?:badge|shield|coverage|build|ci|test|npm|download|version|license|stars|fork|commit|issues?|prs?|pipeline|status|release).*?\]\(.*?\)/gi,
    "",
  );
  text = text.replace(/```[\s\S]*?```/g, "");
  text = text.replace(/`[^`]*`/g, "");
  text = text.replace(/<[^>]+>/g, "");

  const lines = text.split("\n");
  const headingRe = /^#{1,3}\s+/;
  const stopRe =
    /^#{1,3}\s*(installation|getting\s*started|contribut|license|usage|api\s*(reference|documentation)|setup|prerequisites|development|building|testing|deploy|changelog|acknowledg|credits|copyright|support|faq|table\s*of\s*contents|sponsor|roadmap|security|community)\b/i;

  const parts: string[] = [];
  const MAX = 500;
  let foundTitle = false;
  let inParagraph = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (/^[-*_]{3,}$/.test(line)) continue;
    if (/^!\[.*\]\(.*\)$/.test(line)) continue;
    if (line.startsWith("[![")) continue;

    if (!foundTitle && headingRe.test(line)) {
      parts.push(line.replace(headingRe, "**") + "**");
      foundTitle = true;
      inParagraph = false;
      continue;
    }

    if (stopRe.test(line)) break;
    if (headingRe.test(line)) continue;

    if (!line) {
      if (inParagraph) {
        parts.push("");
        inParagraph = false;
      }
      continue;
    }

    const candidate = parts.join("\n") + (inParagraph ? " " : "\n") + line;
    if (candidate.length > MAX) {
      const remaining = MAX - parts.join("\n").length - 1;
      if (remaining > 20) {
        parts.push(line.slice(0, remaining - 3) + "...");
      }
      break;
    }
    if (inParagraph) {
      parts[parts.length - 1] += " " + line;
    } else {
      parts.push(line);
    }
    inParagraph = true;
  }

  const result = parts.join("\n\n").trim();
  return result.length > 10 ? result : null;
}

export function cleanReadmeContent(markdown: string): string | null {
  if (!markdown || markdown.length < 20) return null;

  let text = markdown.replace(/<!--[\s\S]*?-->/g, "");
  text = text.replace(/\[!\[.*?\]\(.*?\)\]\(.*?\)/g, "");
  text = text.replace(
    /!\[.*?(?:badge|shield|coverage|build|ci|test|npm|download|version|license|stars|fork|commit|issues?|prs?|pipeline|status|release).*?\]\(.*?\)/gi,
    "",
  );
  text = text.replace(/```[\s\S]*?```/g, "");
  text = text.replace(/`[^`]*`/g, "");
  text = text.replace(/<[^>]+>/g, "");
  text = text.replace(/^!\[.*\]\(.*\)$/gm, "");
  text = text.replace(/^\[!\[/gm, "");
  text = text.replace(/\n{3,}/g, "\n\n");
  text = text.trim();

  return text.length > 50 ? text.slice(0, 4000) : null;
}

function findClosingBackticks(text: string, startIndex: number, tickCount: number): number {
  let index = startIndex;
  while (index < text.length) {
    if (text[index] === "`") {
      let runEnd = index;
      while (runEnd < text.length && text[runEnd] === "`") runEnd += 1;
      if (runEnd - index === tickCount) return index;
      index = runEnd;
      continue;
    }
    index += 1;
  }
  return -1;
}

function isTableDividerLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = trimmed
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
  if (cells.length === 0) return false;
  if (cells.length === 1 && !(trimmed.startsWith("|") && trimmed.endsWith("|"))) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell));
}

function replacePipesInTableInlineSpans(
  line: string,
  sentinel: string,
): { line: string; changed: boolean } {
  let result = "";
  let changed = false;
  let index = 0;

  while (index < line.length) {
    const ch = line.charCodeAt(index);

    if (ch === 0x60) {
      let runEnd = index;
      while (runEnd < line.length && line.charCodeAt(runEnd) === 0x60) runEnd += 1;
      const tickCount = runEnd - index;
      const closeIndex = findClosingBackticks(line, runEnd, tickCount);
      if (closeIndex !== -1) {
        const spanEnd = closeIndex + tickCount;
        const inner = line.slice(runEnd, closeIndex);
        let rewritten = "";
        for (let cursor = 0; cursor < inner.length; cursor += 1) {
          if (inner[cursor] === "|" && !isBackslashEscaped(inner, cursor)) {
            rewritten += sentinel;
            changed = true;
          } else {
            rewritten += inner[cursor];
          }
        }
        result += line.slice(index, runEnd) + rewritten + line.slice(closeIndex, spanEnd);
        index = spanEnd;
        continue;
      }
      result += line.slice(index, runEnd);
      index = runEnd;
      continue;
    }

    if (ch === 0x24 && !isBackslashEscaped(line, index)) {
      if (line.charCodeAt(index + 1) === 0x24) {
        const closeIndex = findDoubleDollarClose(line, index + 2, line.length);
        if (closeIndex !== -1) {
          const inner = line.slice(index + 2, closeIndex);
          if (inner.includes("|")) {
            result += `$$${inner.replaceAll("|", sentinel)}$$`;
            changed = true;
          } else {
            result += line.slice(index, closeIndex + 2);
          }
          index = closeIndex + 2;
          continue;
        }
      } else {
        const closeIndex = findInlineMathClose(line, index, line.length);
        if (closeIndex !== -1) {
          const inner = line.slice(index + 1, closeIndex);
          if (inner.includes("|")) {
            result += `$${inner.replaceAll("|", sentinel)}$`;
            changed = true;
          } else {
            result += line.slice(index, closeIndex + 1);
          }
          index = closeIndex + 1;
          continue;
        }
      }
    }

    result += line[index];
    index += 1;
  }

  return { line: result, changed };
}

/**
 * Shields unescaped `|` inside backtick code spans and inline math within GFM
 * table rows so markdown-it's table splitter keeps cells like `` `a | b` `` intact.
 */
function protectTableInlinePipes(source: string): { text: string; sentinel: string | null } {
  if (!source.includes("|") || (!source.includes("`") && !source.includes("$"))) {
    return { text: source, sentinel: null };
  }

  let sentinel = "\uE000PIPE\uE000";
  while (source.includes(sentinel)) {
    sentinel += "_";
  }

  const lines = source.split("\n");
  const fenceChar = { marker: "", length: 0 };
  let inTable = false;
  let changed = false;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trimStart();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(trimmed);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      const length = fenceMatch[1].length;
      if (!fenceChar.marker) {
        fenceChar.marker = marker;
        fenceChar.length = length;
      } else if (
        marker === fenceChar.marker &&
        length >= fenceChar.length &&
        trimmed.slice(length).trim() === ""
      ) {
        fenceChar.marker = "";
        fenceChar.length = 0;
      }
      inTable = false;
      continue;
    }
    if (fenceChar.marker) continue;

    if (!inTable) {
      if (i + 1 < lines.length && lines[i].includes("|") && isTableDividerLine(lines[i + 1])) {
        const replaced = replacePipesInTableInlineSpans(lines[i], sentinel);
        if (replaced.changed) {
          lines[i] = replaced.line;
          changed = true;
        }
        inTable = true;
        i += 1;
      }
      continue;
    }

    if (!lines[i].trim() || !lines[i].includes("|")) {
      inTable = false;
      continue;
    }

    const replaced = replacePipesInTableInlineSpans(lines[i], sentinel);
    if (replaced.changed) {
      lines[i] = replaced.line;
      changed = true;
    }
  }

  return changed ? { text: lines.join("\n"), sentinel } : { text: source, sentinel: null };
}

function restoreSentinelInTokens(tokens: Token[], sentinel: string): void {
  for (const token of tokens) {
    if (token.content.includes(sentinel)) {
      token.content = token.content.replaceAll(sentinel, "|");
    }
    if (token.children) {
      restoreSentinelInTokens(token.children, sentinel);
    }
  }
}

function mathBlockRule(
  state: StateBlock,
  startLine: number,
  endLine: number,
  silent: boolean,
): boolean {
  const startPos = state.bMarks[startLine] + state.tShift[startLine];
  const maxPos = state.eMarks[startLine];
  if (startPos + 2 > maxPos) return false;
  if (state.src.charCodeAt(startPos) !== 0x24 || state.src.charCodeAt(startPos + 1) !== 0x24) {
    return false;
  }

  const firstLine = state.src.slice(startPos + 2, maxPos).trim();
  if (firstLine.endsWith("$$") && firstLine.length > 2) {
    if (silent) return true;
    const token = state.push("math_block", "div", 0);
    token.block = true;
    token.content = firstLine.slice(0, -2).trim();
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  }

  if (firstLine.length > 0) return false;

  let nextLine = startLine + 1;
  let foundClosing = false;
  while (nextLine < endLine) {
    const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
    const lineEnd = state.eMarks[nextLine];
    if (lineStart < lineEnd && state.sCount[nextLine] < state.blkIndent) break;
    if (state.src.slice(lineStart, lineEnd).trim() === "$$") {
      foundClosing = true;
      break;
    }
    nextLine += 1;
  }

  if (!foundClosing) return false;
  if (silent) return true;

  const content = state.getLines(startLine + 1, nextLine, state.blkIndent, true).trim();
  const token = state.push("math_block", "div", 0);
  token.block = true;
  token.content = content;
  token.map = [startLine, nextLine + 1];
  state.line = nextLine + 1;
  return true;
}

function mathInlineRule(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  const max = state.posMax;
  if (state.src.charCodeAt(start) !== 0x24) return false;

  if (start + 1 < max && state.src.charCodeAt(start + 1) === 0x24) {
    const close = findDoubleDollarClose(state.src, start + 2, max);
    if (close === -1) return false;
    const content = state.src.slice(start + 2, close).trim();
    if (!content) return false;
    if (!silent) {
      const token = state.push("math_inline_display", "span", 0);
      token.content = content;
    }
    state.pos = close + 2;
    return true;
  }

  const close = findInlineMathClose(state.src, start, max);
  if (close === -1) return false;
  if (!silent) {
    const token = state.push("math_inline", "span", 0);
    token.content = state.src.slice(start + 1, close);
  }
  state.pos = close + 1;
  return true;
}

/**
 * Replaces markdown-it's strikethrough rule so only exact `~~...~~` pairs match
 * and triple-tilde sequences like `~~~text~~~` stay literal.
 */
function strictStrikethroughRule(state: StateInline, silent: boolean): boolean {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== 0x7e) return false;
  const scanned = state.scanDelims(start, true);
  if (scanned.length !== 2) {
    if (!silent) state.pending += "~".repeat(scanned.length);
    state.pos += scanned.length;
    return true;
  }
  if (silent) return false;

  const token = state.push("text", "", 0);
  token.content = "~~";
  state.delimiters.push({
    marker: 0x7e,
    length: 0,
    token: state.tokens.length - 1,
    end: -1,
    open: scanned.can_open,
    close: scanned.can_close,
  });
  state.pos += 2;
  return true;
}

function sanitizeUrlTokens(tokens: Token[]): void {
  const strippedLinks: boolean[] = [];

  for (const token of tokens) {
    if (token.type === "link_open") {
      const safe = safeUrl(String(token.attrGet("href") ?? ""), false);
      if (!safe) {
        strippedLinks.push(true);
        token.type = "text";
        token.tag = "";
        token.nesting = 0;
        token.content = "";
        token.attrs = null;
      } else {
        strippedLinks.push(false);
        token.attrSet("href", safe);
        if (isExternalHref(safe)) {
          token.attrSet("target", "_blank");
          token.attrSet("rel", "noreferrer");
        }
      }
      continue;
    }

    if (token.type === "link_close") {
      const stripped = strippedLinks.pop() ?? false;
      if (stripped) {
        token.type = "text";
        token.tag = "";
        token.nesting = 0;
        token.content = "";
      }
      continue;
    }

    if (token.type === "image") {
      const safe = safeUrl(String(token.attrGet("src") ?? ""), true);
      if (!safe) {
        token.type = "text";
        token.tag = "";
        token.nesting = 0;
        token.content = "";
        token.attrs = null;
        token.children = null;
      } else {
        token.attrSet("src", safe);
        token.attrSet("loading", "lazy");
      }
    }
  }
}

function extractInlinePlainText(tokens: Token[] | null): string {
  if (!tokens) return "";
  let out = "";
  for (const token of tokens) {
    if (
      token.type === "text" ||
      token.type === "code_inline" ||
      token.type === "math_inline" ||
      token.type === "math_inline_display"
    ) {
      out += token.content;
    } else if (token.type === "image" && token.children) {
      out += extractInlinePlainText(token.children);
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function applyStandaloneImageFigures(tokens: Token[]): void {
  for (let i = 0; i + 2 < tokens.length; i += 1) {
    if (
      tokens[i].type === "paragraph_open" &&
      tokens[i + 1].type === "inline" &&
      tokens[i + 2].type === "paragraph_close"
    ) {
      const children = tokens[i + 1].children;
      if (children && children.length === 1 && children[0].type === "image") {
        tokens[i].tag = "figure";
        tokens[i + 2].tag = "figure";
      }
    }
  }
}

function applyTaskLists(tokens: Token[], TokenCtor: StateBlock["Token"]): void {
  const listStack: number[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.type === "bullet_list_open" || token.type === "ordered_list_open") {
      listStack.push(i);
      continue;
    }
    if (token.type === "bullet_list_close" || token.type === "ordered_list_close") {
      listStack.pop();
      continue;
    }
    if (
      token.type !== "list_item_open" ||
      tokens[i + 1]?.type !== "paragraph_open" ||
      tokens[i + 2]?.type !== "inline"
    ) {
      continue;
    }
    const inlineChildren = tokens[i + 2].children;
    const first = inlineChildren?.[0];
    if (!inlineChildren || !first || first.type !== "text") continue;

    const match = /^\[([ xX])\]\s+/.exec(first.content);
    if (!match) continue;

    const checked = match[1].toLowerCase() === "x";
    first.content = first.content.slice(match[0].length);
    const checkboxToken = new TokenCtor("html_inline", "", 0);
    checkboxToken.content = checked
      ? '<input type="checkbox" class="task-list-checkbox" checked="" disabled="" /> '
      : '<input type="checkbox" class="task-list-checkbox" disabled="" /> ';
    inlineChildren.unshift(checkboxToken);

    token.attrJoin("class", "task-list-item");
    const parentIdx = listStack.at(-1);
    if (parentIdx !== undefined) {
      const existing = String(tokens[parentIdx].attrGet("class") ?? "");
      if (!existing.split(/\s+/).includes("task-list")) {
        tokens[parentIdx].attrJoin("class", "task-list");
      }
    }
  }
}

function createMarkdownRenderer(): InstanceType<typeof MarkdownIt> {
  const md = new MarkdownIt({
    html: false,
    xhtmlOut: true,
    breaks: true,
    linkify: true,
    typographer: false,
  });

  md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  // Parse all link/image syntax so sanitizeUrlTokens strips unsafe URLs cleanly instead of leaking raw syntax.
  md.validateLink = () => true;

  md.block.ruler.before("fence", "math_block", mathBlockRule, {
    alt: ["paragraph", "reference", "blockquote", "list"],
  });
  md.inline.ruler.after("escape", "math_inline", mathInlineRule);
  md.inline.ruler.at("strikethrough", strictStrikethroughRule);

  md.core.ruler.after("inline", "blog_postprocess", (state) => {
    const sentinel = typeof state.env?.pipeSentinel === "string" ? state.env.pipeSentinel : null;
    if (sentinel) {
      restoreSentinelInTokens(state.tokens, sentinel);
    }
    for (const token of state.tokens) {
      if (token.type === "inline" && token.children) {
        sanitizeUrlTokens(token.children);
      }
    }
    applyStandaloneImageFigures(state.tokens);
    applyTaskLists(state.tokens, state.Token);
  });

  const defaultRenderToken = md.renderer.renderToken.bind(md.renderer);
  md.renderer.renderToken = (tokens, idx, options) => {
    const rendered = defaultRenderToken(tokens, idx, options);
    return rendered.endsWith("\n") ? rendered.slice(0, -1) : rendered;
  };

  md.renderer.rules.softbreak = () => "<br>";
  md.renderer.rules.hardbreak = () => "<br>";
  md.renderer.rules.hr = () => "<hr />";
  md.renderer.rules.s_open = () => "<del>";
  md.renderer.rules.s_close = () => "</del>";
  md.renderer.rules.table_open = () => '<div class="markdown-table-wrap"><table>';
  md.renderer.rules.table_close = () => "</table></div>";

  md.renderer.rules.math_block = (tokens, idx) =>
    `<div class="markdown-math-block">${renderKatex(tokens[idx].content, true)}</div>`;
  md.renderer.rules.math_inline = (tokens, idx) => renderKatex(tokens[idx].content, false);
  md.renderer.rules.math_inline_display = (tokens, idx) => renderKatex(tokens[idx].content, true);

  md.renderer.rules.fence = (tokens, idx) => {
    const token = tokens[idx];
    const code = token.content.endsWith("\n") ? token.content.slice(0, -1) : token.content;
    const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
    if (lang && hljs.getLanguage(lang)) {
      const highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      return `<pre><code class="hljs language-${escapeHtml(lang)}">${highlighted}</code></pre>`;
    }
    if (lang) {
      return `<pre><code class="language-${escapeHtml(lang)}">${escapeHtml(code)}</code></pre>`;
    }
    return `<pre><code>${escapeHtml(code)}</code></pre>`;
  };

  md.renderer.rules.code_block = (tokens, idx) => {
    const content = tokens[idx].content;
    const code = content.endsWith("\n") ? content.slice(0, -1) : content;
    return `<pre><code>${escapeHtml(code)}</code></pre>`;
  };

  return md;
}

const markdownRenderer = createMarkdownRenderer();

export function renderMarkdownDocument(
  markdown: string,
  options: RenderMarkdownOptions = {},
): { html: string; toc: MarkdownTocItem[] } {
  const source = markdown.replace(/\r\n/g, "\n").trim();
  const emptyHtml = options.emptyHtml ?? '<p class="markdown-preview-empty">暂无预览内容。</p>';
  if (!source) return { html: emptyHtml, toc: [] };

  const includeToc = options.includeToc === true;
  const headingIdPrefix = includeToc ? options.headingIdPrefix || "md-heading" : "";
  const { text: protectedSource, sentinel } = protectTableInlinePipes(source);
  const env = sentinel ? { pipeSentinel: sentinel } : {};
  const tokens = markdownRenderer.parse(protectedSource, env);
  const toc: MarkdownTocItem[] = [];

  if (includeToc && headingIdPrefix) {
    let headingIndex = 0;
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.type !== "heading_open") continue;
      const depth = Number(token.tag.slice(1));
      const inlineToken = tokens[i + 1];
      const text =
        extractInlinePlainText(inlineToken?.type === "inline" ? inlineToken.children : null) ||
        `段落 ${headingIndex + 1}`;
      const id = `${headingIdPrefix}-${headingIndex + 1}`;
      token.attrSet("id", id);
      toc.push({ depth, id, text });
      headingIndex += 1;
    }
  }

  return {
    html: markdownRenderer.renderer.render(tokens, markdownRenderer.options, env),
    toc,
  };
}

export function renderMarkdown(
  markdown: string,
  options: Omit<RenderMarkdownOptions, "includeToc"> = {},
): string {
  return renderMarkdownDocument(markdown, options).html;
}
