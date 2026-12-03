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

function safeUrl(value: string, allowImageData = false): string {
  const raw = value.trim();
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/\\")) return raw;
  if (raw.startsWith("#") || raw.startsWith("./") || raw.startsWith("../")) {
    return raw;
  }
  if (allowImageData && /^data:image\/(?!svg\+xml)/i.test(raw)) return raw;
  if (/^(https?:|mailto:|tel:)/i.test(raw)) return raw;
  return "";
}

export function stripMarkdown(value: string, { preserveWordPunctuation = false } = {}): string {
  return value
    .replace(/!\[[^\]]*]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(
      preserveWordPunctuation ? /((?<=[a-z0-9])[-_]+(?=[a-z0-9]))|[`*_>#-]/gi : /[`*_>#-]/g,
      preserveWordPunctuation ? "$1" : "",
    )
    .replace(/\s+/g, " ")
    .trim();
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

type TableColumnAlign = "left" | "center" | "right" | null;

type ParsedTable = {
  headers: string[];
  alignments: TableColumnAlign[];
  rows: string[][];
};

type ScannedTableLine = {
  cells: string[];
  hasPipe: boolean;
  hasLeadingPipe: boolean;
  hasTrailingPipe: boolean;
};

const HORIZONTAL_RULE_RE = /^(?:(?:\*\s*){3,}|(?:_\s*){3,}|(?:-\s*){3,})$/;

function isHorizontalRule(line: string): boolean {
  return HORIZONTAL_RULE_RE.test(line);
}

function renderInline(value: string): string {
  const placeholders: string[] = [];
  const stash = (html: string) => {
    const key = `\uE000${placeholders.length}\uE000`;
    placeholders.push(html);
    return key;
  };

  let text = value
    .replaceAll("\uE000", "")
    .replace(/`([^`]+)`/g, (_match, code) => stash(`<code>${escapeHtml(code)}</code>`))
    .replace(/!\[([^\]]*)]\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (match, alt, url) => {
      if (!url) return match;
      const safe = safeUrl(url, true);
      if (!safe) return "";
      return stash(`<img src="${escapeHtml(safe)}" alt="${escapeHtml(alt)}" loading="lazy" />`);
    })
    .replace(/\[([^\]]+)]\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g, (match, label, url) => {
      if (!url) return match;
      const safe = safeUrl(url);
      if (!safe) return stash(escapeHtml(label));
      return stash(
        `<a href="${escapeHtml(safe)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`,
      );
    });

  text = escapeHtml(text)
    .replace(/(?<!~)~~(?!~)((?:(?!~~)[^\n])+?)(?<!~)~~(?!~)/g, "<del>$1</del>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g, "$1<em>$2</em>");

  if (placeholders.length === 0) return text;
  return text.replace(/\uE000(\d+)\uE000/g, (_, idx) => placeholders[Number(idx)] ?? "");
}

function findClosingBackticks(text: string, startIndex: number, tickCount: number): number {
  let index = startIndex;
  while (index < text.length) {
    if (text[index] === "`") {
      let runEnd = index;
      while (runEnd < text.length && text[runEnd] === "`") {
        runEnd += 1;
      }
      if (runEnd - index === tickCount) {
        return index;
      }
      index = runEnd;
      continue;
    }
    index += 1;
  }
  return -1;
}

function scanTableLine(line: string): ScannedTableLine {
  const trimmed = line.trim();
  if (!trimmed) {
    return {
      cells: [],
      hasPipe: false,
      hasLeadingPipe: false,
      hasTrailingPipe: false,
    };
  }

  const rawCells: string[] = [];
  let current = "";
  let hasPipe = false;
  let hasLeadingPipe = false;
  let hasTrailingPipe = false;
  let index = 0;

  while (index < trimmed.length) {
    const char = trimmed[index];

    if (char === "\\" && trimmed[index + 1] === "|") {
      current += "|";
      index += 2;
      continue;
    }

    if (char === "`") {
      let runEnd = index;
      while (runEnd < trimmed.length && trimmed[runEnd] === "`") {
        runEnd += 1;
      }
      const tickCount = runEnd - index;
      const closeIndex = findClosingBackticks(trimmed, runEnd, tickCount);
      if (closeIndex !== -1) {
        const spanEnd = closeIndex + tickCount;
        for (let cursor = index; cursor < spanEnd; cursor += 1) {
          if (trimmed[cursor] === "\\" && trimmed[cursor + 1] === "|") {
            current += "|";
            cursor += 1;
          } else {
            current += trimmed[cursor];
          }
        }
        index = spanEnd;
        continue;
      }
      current += trimmed.slice(index, runEnd);
      index = runEnd;
      continue;
    }

    if (char === "|") {
      hasPipe = true;
      if (index === 0) hasLeadingPipe = true;
      if (index === trimmed.length - 1) hasTrailingPipe = true;
      rawCells.push(current);
      current = "";
      index += 1;
      continue;
    }

    current += char;
    index += 1;
  }

  rawCells.push(current);

  let start = hasLeadingPipe ? 1 : 0;
  let end = hasTrailingPipe ? rawCells.length - 1 : rawCells.length;
  if (end < start) {
    start = end;
  }

  const cells = rawCells.slice(start, end).map((cell) => cell.trim());
  return {
    cells,
    hasPipe,
    hasLeadingPipe,
    hasTrailingPipe,
  };
}

function parseTableAlignments(line: string): TableColumnAlign[] | null {
  if (!line.includes("|")) return null;
  const scanned = scanTableLine(line);
  if (!scanned.hasPipe || scanned.cells.length === 0) return null;
  if (scanned.cells.length === 1 && !(scanned.hasLeadingPipe && scanned.hasTrailingPipe)) {
    return null;
  }

  const alignments: TableColumnAlign[] = [];
  for (const cell of scanned.cells) {
    if (!/^:?-{1,}:?$/.test(cell)) return null;
    const startsWithColon = cell.startsWith(":");
    const endsWithColon = cell.endsWith(":");
    if (startsWithColon && endsWithColon) {
      alignments.push("center");
    } else if (endsWithColon) {
      alignments.push("right");
    } else if (startsWithColon) {
      alignments.push("left");
    } else {
      alignments.push(null);
    }
  }

  return alignments;
}

function normalizeTableRow(cells: string[], columnCount: number): string[] {
  if (cells.length === columnCount) return cells;
  if (cells.length > columnCount) return cells.slice(0, columnCount);
  return [...cells, ...Array.from({ length: columnCount - cells.length }, () => "")];
}

function parseTableHeader(
  lines: string[],
  index: number,
): { headers: string[]; alignments: TableColumnAlign[] } | null {
  if (index + 1 >= lines.length) return null;
  const headerLine = lines[index];
  if (!headerLine.includes("|")) return null;
  const dividerLine = lines[index + 1];
  if (!dividerLine.includes("|")) return null;
  const scannedHeader = scanTableLine(headerLine);
  if (!scannedHeader.hasPipe || scannedHeader.cells.length === 0) return null;
  const alignments = parseTableAlignments(dividerLine);
  if (!alignments || scannedHeader.cells.length !== alignments.length) return null;
  return { headers: scannedHeader.cells, alignments };
}

function isTableStart(lines: string[], index: number): boolean {
  return parseTableHeader(lines, index) !== null;
}

function parseTable(
  lines: string[],
  startIndex: number,
): { table: ParsedTable; nextIndex: number } | null {
  const parsedHeader = parseTableHeader(lines, startIndex);
  if (!parsedHeader) return null;
  const { headers, alignments } = parsedHeader;

  const columnCount = headers.length;
  const rows: string[][] = [];
  let index = startIndex + 2;

  while (index < lines.length) {
    const trimmed = lines[index].trim();
    if (!trimmed || !trimmed.includes("|")) break;
    const scanned = scanTableLine(trimmed);
    if (!scanned.hasPipe) break;
    rows.push(normalizeTableRow(scanned.cells, columnCount));
    index += 1;
  }

  return {
    table: { headers, alignments, rows },
    nextIndex: index,
  };
}

function renderTableCell(tag: "th" | "td", cell: string, align: TableColumnAlign): string {
  const styleAttr = align ? ` style="text-align:${align}"` : "";
  return `<${tag}${styleAttr}>${renderInline(cell)}</${tag}>`;
}

function renderTable(table: ParsedTable): string {
  const headHtml = table.headers
    .map((cell, columnIndex) => renderTableCell("th", cell, table.alignments[columnIndex] ?? null))
    .join("");
  const bodyHtml = table.rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, columnIndex) =>
            renderTableCell("td", cell, table.alignments[columnIndex] ?? null),
          )
          .join("")}</tr>`,
    )
    .join("");
  return `<div class="markdown-table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></div>`;
}

function renderParagraph(lines: string[]): string {
  const content = lines.map((line) => renderInline(line.trim())).join("<br>");
  return content ? `<p>${content}</p>` : "";
}

export function renderMarkdownDocument(
  markdown: string,
  options: RenderMarkdownOptions = {},
): { html: string; toc: MarkdownTocItem[] } {
  const source = markdown.replace(/\r\n/g, "\n").trim();
  const emptyHtml = options.emptyHtml ?? '<p class="markdown-preview-empty">暂无预览内容。</p>';
  if (!source) return { html: emptyHtml, toc: [] };

  const includeToc = options.includeToc === true;
  const headingIdPrefix = includeToc ? options.headingIdPrefix || "md-heading" : "";
  const lines = source.split("\n");
  const html: string[] = [];
  const toc: MarkdownTocItem[] = [];
  let headingIndex = 0;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const trimmed = line.trim();

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].trim().startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const text = stripMarkdown(heading[2]) || `段落 ${headingIndex + 1}`;
      const id = headingIdPrefix ? `${headingIdPrefix}-${headingIndex + 1}` : "";
      const attrs = id ? ` id="${escapeHtml(id)}"` : "";
      html.push(`<h${level}${attrs}>${renderInline(heading[2])}</h${level}>`);
      if (includeToc && id) {
        toc.push({ depth: level, id, text });
      }
      headingIndex += 1;
      index += 1;
      continue;
    }

    const image = trimmed.match(/^!\[([^\]]*)]\(([^)]+)\)$/);
    if (image) {
      const url = safeUrl(image[2], true);
      if (url) {
        html.push(
          `<figure><img src="${escapeHtml(url)}" alt="${escapeHtml(image[1])}" loading="lazy" /></figure>`,
        );
      }
      index += 1;
      continue;
    }

    const parsedTable = parseTable(lines, index);
    if (parsedTable) {
      html.push(renderTable(parsedTable.table));
      index = parsedTable.nextIndex;
      continue;
    }

    if (isHorizontalRule(trimmed)) {
      html.push("<hr />");
      index += 1;
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ""));
        index += 1;
      }
      html.push(`<blockquote>${renderParagraph(quoteLines)}</blockquote>`);
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (
        index < lines.length &&
        /^[-*+]\s+/.test(lines[index].trim()) &&
        !isHorizontalRule(lines[index].trim())
      ) {
        items.push(lines[index].trim().replace(/^[-*+]\s+/, ""));
        index += 1;
      }
      html.push(`<ul>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</ul>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (index < lines.length && /^\d+\.\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^\d+\.\s+/, ""));
        index += 1;
      }
      html.push(`<ol>${items.map((item) => `<li>${renderInline(item)}</li>`).join("")}</ol>`);
      continue;
    }

    const paragraph: string[] = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !lines[index].trim().startsWith("```") &&
      !/^#{1,6}\s+/.test(lines[index].trim()) &&
      !/^!\[([^\]]*)]\(([^)]+)\)$/.test(lines[index].trim()) &&
      !isHorizontalRule(lines[index].trim()) &&
      !/^>\s?/.test(lines[index].trim()) &&
      !/^[-*+]\s+/.test(lines[index].trim()) &&
      !/^\d+\.\s+/.test(lines[index].trim()) &&
      !isTableStart(lines, index)
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    html.push(renderParagraph(paragraph));
  }

  return {
    html: html.filter(Boolean).join(""),
    toc,
  };
}

export function renderMarkdown(
  markdown: string,
  options: Omit<RenderMarkdownOptions, "includeToc"> = {},
): string {
  return renderMarkdownDocument(markdown, options).html;
}
