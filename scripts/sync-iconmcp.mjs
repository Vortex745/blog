/**
 * Generates packages/ui/src/icons/index.tsx from IconMCP (https://iconmcp.com/mcp, MIT).
 * Rerunnable and deterministic: fetches each mapped outline icon, normalizes SVG wrapper
 * props to share DEFAULT_STROKE_WIDTH and accessibility defaults, and writes typed TSX.
 *
 * Usage: node scripts/sync-iconmcp.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const MCP_URL = "https://iconmcp.com/mcp";
const OUTPUT_PATH = resolve("packages/ui/src/icons/index.tsx");

/** @type {ReadonlyArray<readonly [string, string]>} */
const ICON_MANIFEST = [
  ["AlertCircleIcon", "alert-circle"],
  ["AlertTriangleIcon", "alert"],
  ["ArchiveIcon", "archive"],
  ["ArrowDownIcon", "arrow-down"],
  ["ArrowLeftIcon", "arrow-left"],
  ["ArrowRightIcon", "arrow-right"],
  ["ArrowUpIcon", "arrow-up"],
  ["BoldIcon", "bold"],
  ["BookOpenIcon", "book-open"],
  ["CalendarIcon", "calendar"],
  ["CheckIcon", "check"],
  ["ChevronDownIcon", "chevron-down"],
  ["ChevronLeftIcon", "chevron-left"],
  ["ChevronRightIcon", "chevron-right"],
  ["ChevronUpIcon", "chevron-up"],
  ["ChevronsUpDownIcon", "chevrons-up-down"],
  ["CircleCheckIcon", "circle-check"],
  ["CircleIcon", "circle"],
  ["ClipboardPasteIcon", "paste"],
  ["Code2Icon", "code"],
  ["CopyIcon", "copy"],
  ["DownloadIcon", "download"],
  ["ExternalLinkIcon", "external-link"],
  ["EyeIcon", "eye"],
  ["EyeOffIcon", "eye-off"],
  ["FileTextIcon", "file-text"],
  ["FilterIcon", "filter"],
  ["FolderKanbanIcon", "kanban"],
  ["GitBranchIcon", "git-branch"],
  ["GlobeIcon", "globe"],
  ["Heading2Icon", "heading"],
  ["HistoryIcon", "history"],
  ["HomeIcon", "home"],
  ["ImagesIcon", "image"],
  ["InfoIcon", "info"],
  ["ItalicIcon", "italic"],
  ["KeyRoundIcon", "key"],
  ["LayoutDashboardIcon", "dashboard"],
  ["Link2Icon", "link"],
  ["ListIcon", "list-bullet"],
  ["ListOrderedIcon", "list-ordered"],
  ["LoaderCircleIcon", "loader-circle"],
  ["LogInIcon", "log-in"],
  ["LogOutIcon", "log-out"],
  ["MenuIcon", "menu"],
  ["MessageCircleIcon", "message"],
  ["MinusIcon", "minus"],
  ["MoonIcon", "moon"],
  ["MoreHorizontalIcon", "more-horizontal"],
  ["NewspaperIcon", "newspaper"],
  ["PanelLeftIcon", "sidebar-left"],
  ["PenIcon", "pen"],
  ["PencilIcon", "edit"],
  ["PlusIcon", "plus"],
  ["QuoteIcon", "quote"],
  ["RefreshCwIcon", "refresh"],
  ["RotateCcwIcon", "rotate-ccw"],
  ["SaveIcon", "save"],
  ["SearchIcon", "search"],
  ["SquareIcon", "stop"],
  ["SunIcon", "sun"],
  ["TableIcon", "table"],
  ["TagIcon", "tag"],
  ["Trash2Icon", "trash"],
  ["UploadIcon", "upload"],
  ["UserIcon", "user"],
  ["XIcon", "close"],
];

/**
 * @type {ReadonlyArray<{
 *   exportName: string;
 *   comment: string;
 *   viewBox: string;
 *   inner: string;
 * }>}
 */
const CUSTOM_ICONS = [
  {
    exportName: "GithubIcon",
    comment: "custom: github (MIT outline, 16x16 grid aligned with IconMCP stroke metrics)",
    viewBox: "0 0 16 16",
    inner: [
      "<g>",
      '  <path d="M10.4 14v-2.4a2.88 2.88 0 0 0-0.6-2.1c1.8 0 3.6-1.2 3.6-3.3a3.24 3.24 0 0 0-0.6-2.1 3.05 3.05 0 0 0 0-2.1s-0.6 0-1.8 0.9a6.4 6.4 0 0 0-4.8 0C5 2 4.4 2 4.4 2a3.05 3.05 0 0 0 0 2.1A3.24 3.24 0 0 0 3.8 6.2c0 2.1 1.8 3.3 3.6 3.3a2.88 2.88 0 0 0-0.6 2.1V14" />',
      '  <path d="M6.8 11.6c-2.71 1.2-3-1.2-4.2-1.2" />',
      "</g>",
    ].join("\n"),
  },
];

/** @type {ReadonlyArray<readonly [string, string]>} */
const ICON_ALIASES = [
  ["ChevronRight", "ChevronRightIcon"],
  ["CircleAlertIcon", "AlertCircleIcon"],
  ["Loader2Icon", "LoaderCircleIcon"],
  ["MoreHorizontal", "MoreHorizontalIcon"],
  ["TriangleAlertIcon", "AlertTriangleIcon"],
];

let requestId = 1;

async function fetchIconJsx(mcpName, attempt = 0) {
  const response = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: requestId++,
      method: "tools/call",
      params: {
        name: "get_icon",
        arguments: {
          name: mcpName,
          format: "jsx",
          style: "outline",
        },
      },
    }),
  });

  if (response.status === 429 && attempt < 5) {
    const retryAfterSec = Number(response.headers.get("retry-after"));
    const waitMs =
      Number.isFinite(retryAfterSec) && retryAfterSec > 0
        ? retryAfterSec * 1000
        : 600 * (attempt + 1);
    await new Promise((done) => setTimeout(done, waitMs));
    return fetchIconJsx(mcpName, attempt + 1);
  }
  if (!response.ok) {
    throw new Error(`IconMCP HTTP ${response.status} for ${mcpName}`);
  }
  const payload = await response.json();
  if (payload.result?.isError) {
    throw new Error(`IconMCP error for ${mcpName}: ${payload.result.content?.[0]?.text}`);
  }
  const text = payload.result?.content?.[0]?.text;
  if (typeof text !== "string") {
    throw new Error(`Empty response for ${mcpName}`);
  }
  const viewBoxMatch = text.match(/viewBox="([^"]+)"/);
  const innerMatch = text.match(/<svg[^>]*>([\s\S]*?)<\/svg>/);
  if (!innerMatch) {
    throw new Error(`Failed to extract <svg> body for ${mcpName}`);
  }
  return {
    viewBox: viewBoxMatch?.[1] ?? "0 0 16 16",
    inner: innerMatch[1].trim(),
  };
}

async function run() {
  const results = new Array(ICON_MANIFEST.length);
  let cursor = 0;

  async function worker() {
    while (cursor < ICON_MANIFEST.length) {
      const idx = cursor++;
      const [exportName, mcpName] = ICON_MANIFEST[idx];
      const svg = await fetchIconJsx(mcpName);
      results[idx] = { exportName, comment: `iconmcp: ${mcpName}`, ...svg };
      await new Promise((done) => setTimeout(done, 80));
    }
  }

  await Promise.all(Array.from({ length: 2 }, worker));

  const allIcons = [...results, ...CUSTOM_ICONS].sort((a, b) =>
    a.exportName < b.exportName ? -1 : a.exportName > b.exportName ? 1 : 0,
  );

  const lines = [
    "// Generated by scripts/sync-iconmcp.mjs from https://iconmcp.com/mcp (MIT license, outline style).",
    "// Do not hand-edit icon paths; update ICON_MANIFEST or CUSTOM_ICONS in scripts/sync-iconmcp.mjs and rerun.",
    'import type * as React from "react";',
    "",
    "export const DEFAULT_STROKE_WIDTH = 1.25;",
    "",
    'export type BlogIconProps = Omit<React.SVGProps<SVGSVGElement>, "width" | "height"> & {',
    "  size?: number | string;",
    "};",
    "",
    "export type BlogIcon = React.FC<BlogIconProps>;",
    "",
    "function createIcon(viewBox: string, body: React.ReactNode): BlogIcon {",
    "  return function Icon({",
    "    size = 24,",
    "    strokeWidth = DEFAULT_STROKE_WIDTH,",
    "    ...props",
    "  }: BlogIconProps): React.ReactElement {",
    '    const isLabeled = Boolean(props["aria-label"] || props["aria-labelledby"]);',
    "    return (",
    "      <svg",
    "        width={size}",
    "        height={size}",
    "        viewBox={viewBox}",
    '        fill="none"',
    '        stroke="currentColor"',
    "        strokeWidth={strokeWidth}",
    '        strokeLinecap="round"',
    '        strokeLinejoin="round"',
    "        aria-hidden={isLabeled ? undefined : true}",
    "        {...props}",
    "      >",
    "        {body}",
    "      </svg>",
    "    );",
    "  };",
    "}",
    "",
  ];

  for (const item of allIcons) {
    lines.push(
      `// ${item.comment}`,
      `export const ${item.exportName}: BlogIcon = createIcon(`,
      `  "${item.viewBox}",`,
      `  <>${item.inner}</>,`,
      ");",
      "",
    );
  }

  for (const [alias, target] of ICON_ALIASES) {
    lines.push(`export const ${alias}: BlogIcon = ${target};`);
  }
  lines.push("");

  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, lines.join("\n"), "utf8");
  console.log(
    `Generated ${allIcons.length} icons (${results.length} iconmcp + ${CUSTOM_ICONS.length} custom + ${ICON_ALIASES.length} aliases) -> ${OUTPUT_PATH}`,
  );
}

await run();
