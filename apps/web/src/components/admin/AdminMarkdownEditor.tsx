import { renderMarkdownDocument } from "@blog/core/markdown";
import {
  BoldIcon,
  Code2Icon,
  EyeIcon,
  Heading2Icon,
  ItalicIcon,
  Link2Icon,
  ListIcon,
  ListOrderedIcon,
  PanelLeftIcon,
  PenIcon,
  QuoteIcon,
  TableIcon,
} from "@blog/ui/icons";
import { Button } from "@blog/ui/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@blog/ui/ui/popover";
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@blog/ui/ui/toolbar";
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@blog/ui/ui/tooltip";
import {
  useMemo,
  useRef,
  useState,
  type ChangeEventHandler,
  type ClipboardEvent,
  type ClipboardEventHandler,
  type CSSProperties,
  type KeyboardEvent,
  type KeyboardEventHandler,
  type ReactNode,
} from "react";
import type { DiscreteTextCommit, SelectionRange } from "../../lib/admin-undo";

export type MarkdownToolbarAction =
  | "bold"
  | "italic"
  | "heading"
  | "code"
  | "link"
  | "quote"
  | "table"
  | "ul"
  | "ol";

export type MarkdownEditorMode = "edit" | "split" | "preview";
export type MarkdownTableSize = { rows: number; cols: number };
export type TextEditResult = { value: string; selectionStart: number; selectionEnd: number };

const ACTION_META: Record<
  MarkdownToolbarAction,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  bold: { label: "粗体", icon: BoldIcon },
  italic: { label: "斜体", icon: ItalicIcon },
  heading: { label: "标题", icon: Heading2Icon },
  code: { label: "代码块", icon: Code2Icon },
  link: { label: "链接", icon: Link2Icon },
  quote: { label: "引用", icon: QuoteIcon },
  table: { label: "表格", icon: TableIcon },
  ul: { label: "无序列表", icon: ListIcon },
  ol: { label: "有序列表", icon: ListOrderedIcon },
};

const TABLE_PICKER_COLS = [1, 2, 3, 4, 5] as const;
const TABLE_PICKER_BODY_ROWS = [2, 3, 4, 5] as const;

const MODE_OPTIONS: ReadonlyArray<{
  value: MarkdownEditorMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  className?: string;
}> = [
  { value: "edit", label: "编辑", icon: PenIcon },
  { value: "split", label: "分栏", icon: PanelLeftIcon, className: "hidden md:inline-flex" },
  { value: "preview", label: "预览", icon: EyeIcon },
];

type FormatAction = Exclude<MarkdownToolbarAction, "table" | "link">;
type FormatSpec = {
  before: string;
  after: string;
  lineStart?: boolean;
  placeholder: string;
};

const INLINE_FORMAT_SPECS: Record<FormatAction, FormatSpec> = {
  bold: { before: "**", after: "**", placeholder: "粗体文字" },
  italic: { before: "*", after: "*", placeholder: "斜体文字" },
  heading: { before: "### ", after: "\n", lineStart: true, placeholder: "标题" },
  code: { before: "```\n", after: "\n```\n", lineStart: true, placeholder: "代码" },
  quote: { before: "> ", after: "\n", lineStart: true, placeholder: "引用文字" },
  ul: { before: "- ", after: "\n", lineStart: true, placeholder: "列表项" },
  ol: { before: "1. ", after: "\n", lineStart: true, placeholder: "列表项" },
};

const BLOCK_FORMAT_SPECS: Record<FormatAction, Omit<FormatSpec, "placeholder">> = {
  bold: { before: "**", after: "**" },
  italic: { before: "*", after: "*" },
  heading: { before: "## ", after: "", lineStart: true },
  code: { before: "```\n", after: "\n```\n", lineStart: true },
  quote: { before: "> ", after: "", lineStart: true },
  ul: { before: "- ", after: "", lineStart: true },
  ol: { before: "1. ", after: "", lineStart: true },
};

const SHORTCUT_ACTIONS: Record<string, MarkdownToolbarAction> = {
  b: "bold",
  i: "italic",
  k: "link",
};

export function buildMarkdownTable(rows: number, cols: number): string {
  const safeRows = Math.max(1, Math.floor(rows));
  const safeCols = Math.max(1, Math.floor(cols));
  const header = `| ${Array.from({ length: safeCols }, (_, index) => `列 ${index + 1}`).join(" | ")} |`;
  const divider = `| ${Array.from({ length: safeCols }, () => "---").join(" | ")} |`;
  const body = Array.from(
    { length: safeRows },
    () => `| ${Array.from({ length: safeCols }, () => "内容").join(" | ")} |`,
  );
  return [header, divider, ...body].join("\n");
}

export function convertTsvToMarkdownTable(text: string): string | null {
  const nonEmptyLines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length < 2 || /^[ \t]/.test(nonEmptyLines[0])) return null;
  if (nonEmptyLines.some((line) => !line.includes("\t"))) return null;

  const rows = nonEmptyLines.map((line) =>
    line.split("\t").map((cell) => cell.trim().replace(/\|/g, "\\|")),
  );
  const colCount = rows[0].length;
  if (colCount < 2 || rows.some((row) => row.length !== colCount)) return null;

  const header = `| ${rows[0].join(" | ")} |`;
  const divider = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
  return [header, divider, ...rows.slice(1).map((row) => `| ${row.join(" | ")} |`)].join("\n");
}

function blockSurroundingBreaks(text: string, start: number, end: number) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const prefix =
    start === 0 ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const suffix =
    end === text.length
      ? "\n"
      : after.startsWith("\n\n")
        ? ""
        : after.startsWith("\n")
          ? "\n"
          : "\n\n";
  return { prefix, suffix };
}

function linePrefixBreak(text: string, start: number): string {
  return start === 0 || text[start - 1] === "\n" ? "" : "\n";
}

function tryTogglePairedInline(
  text: string,
  start: number,
  end: number,
  marker: "**" | "*",
): TextEditResult | null {
  const len = marker.length;
  const isExactItalic = (index: number) =>
    marker === "*"
      ? text[index] === "*" && text[index - 1] !== "*" && text[index + 1] !== "*"
      : true;

  if (
    start >= len &&
    end + len <= text.length &&
    text.slice(start - len, start) === marker &&
    text.slice(end, end + len) === marker &&
    (marker === "**" || (isExactItalic(start - 1) && isExactItalic(end)))
  ) {
    return {
      value: text.slice(0, start - len) + text.slice(start, end) + text.slice(end + len),
      selectionStart: start - len,
      selectionEnd: end - len,
    };
  }

  const selected = text.slice(start, end);
  if (
    selected.length >= len * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker) &&
    (marker === "**" || (!selected.startsWith("**") && !selected.endsWith("**")))
  ) {
    const inner = selected.slice(len, -len);
    return {
      value: text.slice(0, start) + inner + text.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  return null;
}

function tryToggleCodeFence(text: string, start: number, end: number): TextEditResult | null {
  const selected = text.slice(start, end);
  const wrapped = /^```[^\n]*\n([\s\S]*?)\n```$/.exec(selected);
  if (wrapped) {
    const inner = wrapped[1];
    return {
      value: text.slice(0, start) + inner + text.slice(end),
      selectionStart: start,
      selectionEnd: start + inner.length,
    };
  }

  const before = text.slice(0, start);
  const after = text.slice(end);
  const openMatch = /(^|\n)```[^\n]*\n$/.exec(before);
  const closeMatch = /^\n```(?:\n|$)/.exec(after);
  if (openMatch && closeMatch) {
    const openLen = openMatch[0].length - openMatch[1].length;
    const nextStart = start - openLen;
    return {
      value:
        text.slice(0, nextStart) +
        selected +
        after.slice(closeMatch[0].endsWith("\n") ? closeMatch[0].length - 1 : closeMatch[0].length),
      selectionStart: nextStart,
      selectionEnd: nextStart + selected.length,
    };
  }
  return null;
}

function tryToggleLinePrefix(
  text: string,
  start: number,
  end: number,
  pattern: RegExp,
): TextEditResult | null {
  const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const lineEndIndex = text.indexOf("\n", end);
  const blockEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  const lines = text.slice(lineStart, blockEnd).split("\n");
  if (!lines.every((line) => pattern.test(line))) return null;

  let firstRemoved = 0;
  let totalRemoved = 0;
  const stripped = lines.map((line, index) => {
    const match = pattern.exec(line);
    const removeLen = match ? match[0].length : 0;
    if (index === 0) firstRemoved = removeLen;
    totalRemoved += removeLen;
    return line.slice(removeLen);
  });

  const nextStart = Math.max(lineStart, start - firstRemoved);
  return {
    value: text.slice(0, lineStart) + stripped.join("\n") + text.slice(blockEnd),
    selectionStart: nextStart,
    selectionEnd: Math.max(nextStart, end - totalRemoved),
  };
}

function tryToggleLink(text: string, start: number, end: number): TextEditResult | null {
  const selected = text.slice(start, end);
  const whole = /^\[([^\]]+)]\(([^)]*)\)$/.exec(selected);
  if (whole) {
    return {
      value: text.slice(0, start) + whole[1] + text.slice(end),
      selectionStart: start,
      selectionEnd: start + whole[1].length,
    };
  }
  const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
  const lineEndIndex = text.indexOf("\n", end);
  const lineEnd = lineEndIndex === -1 ? text.length : lineEndIndex;
  const line = text.slice(lineStart, lineEnd);
  const linkRe = /\[([^\]]+)]\(([^)]*)\)/g;
  for (let match = linkRe.exec(line); match; match = linkRe.exec(line)) {
    const absStart = lineStart + match.index;
    const absEnd = absStart + match[0].length;
    if (start >= absStart && end <= absEnd) {
      return {
        value: text.slice(0, absStart) + match[1] + text.slice(absEnd),
        selectionStart: absStart,
        selectionEnd: absStart + match[1].length,
      };
    }
  }
  return null;
}

export function computeMarkdownToolbarEdit(
  text: string,
  start: number,
  end: number,
  action: MarkdownToolbarAction,
  variant: "block" | "inline-placeholders" = "block",
  tableSize?: MarkdownTableSize,
): TextEditResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));
  const selected = text.slice(safeStart, safeEnd);

  if (action === "table") {
    const table = buildMarkdownTable(tableSize?.rows ?? 2, tableSize?.cols ?? 2);
    const { prefix, suffix } = blockSurroundingBreaks(text, safeStart, safeEnd);
    const firstCellStart = safeStart + prefix.length + 2;
    return {
      value: text.slice(0, safeStart) + prefix + table + suffix + text.slice(safeEnd),
      selectionStart: firstCellStart,
      selectionEnd: firstCellStart + "列 1".length,
    };
  }

  if (action === "link") {
    const toggled = tryToggleLink(text, safeStart, safeEnd);
    if (toggled) return toggled;
    if (variant === "inline-placeholders") {
      const label = selected || "链接文字";
      const urlStart = safeStart + label.length + 3;
      return {
        value: `${text.slice(0, safeStart)}[${label}](https://)${text.slice(safeEnd)}`,
        selectionStart: urlStart,
        selectionEnd: urlStart + "https://".length,
      };
    }
    const nextValue = `${text.slice(0, safeStart)}[${selected}](url)${text.slice(safeEnd)}`;
    if (selected.length > 0) {
      const urlStart = safeStart + selected.length + 3;
      return { value: nextValue, selectionStart: urlStart, selectionEnd: urlStart + 3 };
    }
    return { value: nextValue, selectionStart: safeStart + 1, selectionEnd: safeStart + 1 };
  }

  if (action === "bold" || action === "italic") {
    const toggled = tryTogglePairedInline(text, safeStart, safeEnd, action === "bold" ? "**" : "*");
    if (toggled) return toggled;
  } else if (action === "code") {
    const toggled = tryToggleCodeFence(text, safeStart, safeEnd);
    if (toggled) return toggled;
  } else if (action === "heading") {
    const toggled = tryToggleLinePrefix(text, safeStart, safeEnd, /^#{1,6}\s+/);
    if (toggled) return toggled;
  } else if (action === "quote") {
    const toggled = tryToggleLinePrefix(text, safeStart, safeEnd, /^>\s?/);
    if (toggled) return toggled;
  } else if (action === "ul") {
    const toggled = tryToggleLinePrefix(text, safeStart, safeEnd, /^[-*+]\s+/);
    if (toggled) return toggled;
  } else if (action === "ol") {
    const toggled = tryToggleLinePrefix(text, safeStart, safeEnd, /^\d+\.\s+/);
    if (toggled) return toggled;
  }

  const spec =
    variant === "inline-placeholders" ? INLINE_FORMAT_SPECS[action] : BLOCK_FORMAT_SPECS[action];
  const prefix = `${spec.lineStart ? linePrefixBreak(text, safeStart) : ""}${spec.before}`;
  const inner =
    variant === "inline-placeholders"
      ? selected || INLINE_FORMAT_SPECS[action].placeholder
      : selected;
  const nextStart = safeStart + prefix.length;

  return {
    value: `${text.slice(0, safeStart)}${prefix}${inner}${spec.after}${text.slice(safeEnd)}`,
    selectionStart: nextStart,
    selectionEnd: nextStart + inner.length,
  };
}

export function computeIndentEdit(
  text: string,
  start: number,
  end: number,
  outdent: boolean,
): TextEditResult {
  const safeStart = Math.max(0, Math.min(start, text.length));
  const safeEnd = Math.max(safeStart, Math.min(end, text.length));

  if (!outdent && safeStart === safeEnd) {
    return {
      value: `${text.slice(0, safeStart)}  ${text.slice(safeEnd)}`,
      selectionStart: safeStart + 2,
      selectionEnd: safeStart + 2,
    };
  }

  const lineStart = safeStart === 0 ? 0 : text.lastIndexOf("\n", safeStart - 1) + 1;
  const lines = text.slice(lineStart, safeEnd).split("\n");

  if (!outdent) {
    return {
      value:
        text.slice(0, lineStart) +
        lines.map((line) => `  ${line}`).join("\n") +
        text.slice(safeEnd),
      selectionStart: safeStart + 2,
      selectionEnd: safeEnd + lines.length * 2,
    };
  }

  let firstLineRemoved = 0;
  let totalRemoved = 0;
  const outdentedLines = lines.map((line, index) => {
    const removeCount = line.startsWith("  ")
      ? 2
      : line.startsWith("\t") || line.startsWith(" ")
        ? 1
        : 0;
    if (index === 0) firstLineRemoved = removeCount;
    totalRemoved += removeCount;
    return line.slice(removeCount);
  });

  const nextStart = Math.max(lineStart, safeStart - firstLineRemoved);
  return {
    value: text.slice(0, lineStart) + outdentedLines.join("\n") + text.slice(safeEnd),
    selectionStart: nextStart,
    selectionEnd: Math.max(nextStart, safeEnd - totalRemoved),
  };
}

function commitTextareaEdit(
  textarea: HTMLTextAreaElement,
  result: TextEditResult,
  onCommit: DiscreteTextCommit,
  previousSelection?: SelectionRange,
) {
  onCommit(result.value, {
    previousSelection,
    nextSelection: { start: result.selectionStart, end: result.selectionEnd },
  });
  requestAnimationFrame(() => {
    if (!textarea.isConnected || textarea.readOnly) return;
    textarea.focus();
    textarea.setSelectionRange(result.selectionStart, result.selectionEnd);
  });
}

export function applyMarkdownToolbarAction(
  textarea: HTMLTextAreaElement | null,
  action: MarkdownToolbarAction,
  onCommit: DiscreteTextCommit,
  variant: "block" | "inline-placeholders" = "block",
  tableSize?: MarkdownTableSize,
) {
  if (!textarea || textarea.readOnly) return;
  const start = textarea.selectionStart ?? textarea.value.length;
  const end = textarea.selectionEnd ?? textarea.value.length;
  commitTextareaEdit(
    textarea,
    computeMarkdownToolbarEdit(textarea.value, start, end, action, variant, tableSize),
    onCommit,
    { start, end },
  );
}

type AdminMarkdownToolbarProps = {
  actions: readonly MarkdownToolbarAction[];
  onAction: (action: MarkdownToolbarAction, tableSize?: MarkdownTableSize) => void;
  mode?: MarkdownEditorMode;
  onModeChange?: (mode: MarkdownEditorMode) => void;
  onTogglePolish?: () => void;
  polishActive?: boolean;
  polishButtonId?: string;
  extraActions?: ReactNode;
};

export function AdminMarkdownToolbar({
  actions,
  onAction,
  mode,
  onModeChange,
  onTogglePolish,
  polishActive = false,
  polishButtonId,
  extraActions,
}: AdminMarkdownToolbarProps) {
  const [tablePickerOpen, setTablePickerOpen] = useState(false);
  const [tableHover, setTableHover] = useState<MarkdownTableSize>({ rows: 3, cols: 3 });
  const pickedTableRef = useRef(false);
  const isPreview = mode === "preview";
  const disabledClass =
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-disabled:hover:bg-transparent aria-disabled:active:scale-100";

  function handleTableCellPick(totalRows: number, totalCols: number) {
    pickedTableRef.current = true;
    onAction("table", { rows: Math.max(2, totalRows) - 1, cols: Math.max(1, totalCols) });
    setTablePickerOpen(false);
  }

  return (
    <TooltipProvider delay={300}>
      <Toolbar className="w-fit max-w-full flex-wrap items-center gap-0.5 px-1 py-0.5">
        <ToolbarGroup className="gap-0.5">
          {actions.map((action) => {
            const { label, icon: Icon } = ACTION_META[action];

            if (action === "table") {
              return (
                <Popover
                  key={action}
                  open={tablePickerOpen && !isPreview}
                  onOpenChange={(open) => {
                    if (isPreview) return;
                    setTablePickerOpen(open);
                    if (open) setTableHover({ rows: 3, cols: 3 });
                  }}
                >
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <PopoverTrigger
                          disabled={isPreview}
                          render={
                            <ToolbarButton
                              data-action="table"
                              aria-label={label}
                              disabled={isPreview}
                              className={disabledClass}
                              onMouseDown={(event) => event.preventDefault()}
                              render={<Button type="button" variant="ghost" size="icon-xs" />}
                            >
                              <Icon className="size-3.5" />
                            </ToolbarButton>
                          }
                        />
                      }
                    />
                    <TooltipPopup>{label}</TooltipPopup>
                  </Tooltip>

                  <PopoverPopup
                    align="start"
                    sideOffset={6}
                    finalFocus={() => {
                      if (!pickedTableRef.current) return true;
                      pickedTableRef.current = false;
                      return false;
                    }}
                    className="w-auto rounded-xl p-2.5"
                  >
                    <div className="mb-2 text-xs font-medium text-foreground tabular-nums">
                      {tableHover.rows} × {tableHover.cols} 表格
                    </div>
                    <div className="grid grid-cols-5 gap-1">
                      {TABLE_PICKER_COLS.map((col) => (
                        <div
                          key={`header-${col}`}
                          aria-hidden="true"
                          className={
                            col <= tableHover.cols
                              ? "size-5 rounded-xs border border-foreground/70 bg-foreground/20 transition-colors"
                              : "size-5 rounded-xs border border-border bg-muted/40 transition-colors"
                          }
                        />
                      ))}
                      {TABLE_PICKER_BODY_ROWS.flatMap((row) =>
                        TABLE_PICKER_COLS.map((col) => (
                          <button
                            key={`${row}-${col}`}
                            type="button"
                            aria-label={`插入 ${row} × ${col} 表格`}
                            onMouseDown={(event) => event.preventDefault()}
                            onMouseEnter={() => setTableHover({ rows: row, cols: col })}
                            onFocus={() => setTableHover({ rows: row, cols: col })}
                            onClick={() => handleTableCellPick(row, col)}
                            className={
                              row <= tableHover.rows && col <= tableHover.cols
                                ? "size-5 cursor-pointer rounded-xs border border-foreground/45 bg-accent transition-colors"
                                : "size-5 cursor-pointer rounded-xs border border-border bg-background transition-colors hover:border-foreground/40"
                            }
                          />
                        )),
                      )}
                    </div>
                  </PopoverPopup>
                </Popover>
              );
            }

            return (
              <Tooltip key={action}>
                <TooltipTrigger
                  render={
                    <ToolbarButton
                      data-action={action}
                      aria-label={label}
                      disabled={isPreview}
                      className={disabledClass}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onAction(action)}
                      render={<Button type="button" variant="ghost" size="icon-xs" />}
                    >
                      <Icon className="size-3.5" />
                    </ToolbarButton>
                  }
                />
                <TooltipPopup>{label}</TooltipPopup>
              </Tooltip>
            );
          })}
        </ToolbarGroup>

        {extraActions && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            {extraActions}
          </>
        )}

        {onTogglePolish && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToolbarButton
                    id={polishButtonId}
                    aria-label="AI 润色"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={onTogglePolish}
                    render={
                      <Button
                        type="button"
                        variant={polishActive ? "secondary" : "ghost"}
                        size="xs"
                      />
                    }
                  >
                    <PenIcon className="size-3.5" />
                    <span>润色</span>
                  </ToolbarButton>
                }
              />
              <TooltipPopup>AI 润色</TooltipPopup>
            </Tooltip>
          </>
        )}

        {mode && onModeChange && (
          <>
            <ToolbarSeparator orientation="vertical" className="mx-0.5 h-4" />
            <ToolbarGroup className="gap-0.5" aria-label="编辑模式">
              {MODE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = mode === option.value;
                return (
                  <ToolbarButton
                    key={option.value}
                    data-editor-mode={option.value}
                    aria-pressed={active}
                    className={option.className}
                    onClick={() => {
                      const nextMode: MarkdownEditorMode =
                        active && option.value !== "edit" ? "edit" : option.value;
                      if (nextMode === "preview") setTablePickerOpen(false);
                      onModeChange(nextMode);
                    }}
                    render={
                      <Button type="button" variant={active ? "secondary" : "ghost"} size="xs" />
                    }
                  >
                    <Icon className="size-3.5" />
                    <span>{option.label}</span>
                  </ToolbarButton>
                );
              })}
            </ToolbarGroup>
          </>
        )}
      </Toolbar>
    </TooltipProvider>
  );
}

type AdminMarkdownEditorProps = {
  id: string;
  name: string;
  value: string;
  onChange: ChangeEventHandler<HTMLTextAreaElement>;
  onDiscreteChange: DiscreteTextCommit;
  onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  mode?: MarkdownEditorMode;
  toolbarVariant?: "block" | "inline-placeholders";
  rows?: number;
  placeholder?: string;
  required?: boolean;
  editorMinHeight?: string;
  editorMaxHeight?: string;
  onPaste?: ClipboardEventHandler<HTMLTextAreaElement>;
};

const TEXTAREA_BASE_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground/72 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/24 dark:bg-input/32";

export function AdminMarkdownEditor({
  id,
  name,
  value,
  onChange,
  onDiscreteChange,
  onKeyDown,
  textareaRef,
  mode = "edit",
  toolbarVariant = "block",
  rows = 10,
  placeholder,
  required,
  editorMinHeight = "12rem",
  editorMaxHeight = "22rem",
  onPaste,
}: AdminMarkdownEditorProps) {
  const previewHtml = useMemo(() => {
    if (mode === "edit") return "";
    return renderMarkdownDocument(value, {
      emptyHtml: '<p class="text-muted-foreground">暂无预览内容</p>',
    }).html;
  }, [mode, value]);

  const editorStyle = {
    "--markdown-editor-min-h": editorMinHeight,
    "--markdown-editor-max-h": editorMaxHeight,
  } as CSSProperties;

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;
    const textarea = event.currentTarget;
    const liveValue = textarea.value;
    const start = textarea.selectionStart ?? liveValue.length;
    const end = textarea.selectionEnd ?? liveValue.length;

    if (event.key === "Tab") {
      event.preventDefault();
      commitTextareaEdit(
        textarea,
        computeIndentEdit(liveValue, start, end, event.shiftKey),
        onDiscreteChange,
        {
          start,
          end,
        },
      );
      return;
    }

    if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
      const action = SHORTCUT_ACTIONS[event.key.toLowerCase()];
      if (action) {
        event.preventDefault();
        commitTextareaEdit(
          textarea,
          computeMarkdownToolbarEdit(liveValue, start, end, action, toolbarVariant),
          onDiscreteChange,
          { start, end },
        );
      }
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (items && Array.from(items).some((item) => item.type.startsWith("image/"))) {
      onPaste?.(event);
      return;
    }

    const markdownTable = convertTsvToMarkdownTable(
      event.clipboardData?.getData("text/plain") ?? "",
    );
    if (markdownTable) {
      event.preventDefault();
      const textarea = event.currentTarget;
      const liveValue = textarea.value;
      const start = textarea.selectionStart ?? liveValue.length;
      const end = textarea.selectionEnd ?? liveValue.length;
      const { prefix, suffix } = blockSurroundingBreaks(liveValue, start, end);
      const insertion = `${prefix}${markdownTable}${suffix}`;
      const caret = start + insertion.length;
      commitTextareaEdit(
        textarea,
        {
          value: liveValue.slice(0, start) + insertion + liveValue.slice(end),
          selectionStart: caret,
          selectionEnd: caret,
        },
        onDiscreteChange,
        { start, end },
      );
      return;
    }

    onPaste?.(event);
  }

  const isPreview = mode === "preview";
  const isSplit = mode === "split";

  return (
    <div
      style={editorStyle}
      className={
        isSplit ? "grid w-full min-w-0 grid-cols-1 gap-2.5 md:grid-cols-2" : "w-full min-w-0"
      }
    >
      <textarea
        ref={textareaRef}
        id={id}
        name={name}
        value={value}
        readOnly={isPreview}
        tabIndex={isPreview ? -1 : undefined}
        aria-hidden={isPreview || undefined}
        rows={isPreview ? undefined : rows}
        placeholder={isPreview ? undefined : placeholder}
        required={isPreview ? undefined : required}
        onChange={isPreview ? undefined : onChange}
        onKeyDown={isPreview ? undefined : handleKeyDown}
        onPaste={isPreview ? undefined : handlePaste}
        className={
          isPreview
            ? "sr-only"
            : isSplit
              ? `${TEXTAREA_BASE_CLASS} min-h-(--markdown-editor-min-h) min-w-0 max-h-(--markdown-editor-max-h) resize-none overflow-auto md:h-(--markdown-editor-max-h)`
              : `${TEXTAREA_BASE_CLASS} min-h-(--markdown-editor-min-h) max-h-(--markdown-editor-max-h) resize-y`
        }
      />
      {mode !== "edit" && (
        <div
          data-markdown-preview
          className={`min-h-(--markdown-editor-min-h) max-h-(--markdown-editor-max-h) w-full min-w-0 overflow-auto rounded-lg border border-input bg-background p-3 prose prose-coss prose-sm max-w-none [overflow-wrap:anywhere] [&_pre]:[overflow-wrap:normal] [&_.markdown-table-wrap]:[overflow-wrap:normal] ${
            isSplit ? "md:h-(--markdown-editor-max-h)" : ""
          }`}
          dangerouslySetInnerHTML={{ __html: previewHtml }}
        />
      )}
    </div>
  );
}
