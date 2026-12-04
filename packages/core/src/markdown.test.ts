import { test } from "vitest";
import assert from "node:assert/strict";

import { renderMarkdown, renderMarkdownDocument } from "./markdown";

test("renders basic GFM table including multi-column Chinese tech stack table", () => {
  const markdown = [
    "| 层次 | 技术栈 | 说明 |",
    "| --- | --- | --- |",
    "| 框架 | **TanStack Start** + React 19 | 全栈 SSR 与路由 |",
    "| 数据 | `SQLite` + Drizzle ORM | 轻量本地持久化 |",
    "| 样式 | Tailwind CSS + Base UI | 原子样式与无障碍原语 |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(
    html,
    '<div class="markdown-table-wrap"><table><thead><tr>' +
      "<th>层次</th><th>技术栈</th><th>说明</th>" +
      "</tr></thead><tbody>" +
      "<tr><td>框架</td><td><strong>TanStack Start</strong> + React 19</td><td>全栈 SSR 与路由</td></tr>" +
      "<tr><td>数据</td><td><code>SQLite</code> + Drizzle ORM</td><td>轻量本地持久化</td></tr>" +
      "<tr><td>样式</td><td>Tailwind CSS + Base UI</td><td>原子样式与无障碍原语</td></tr>" +
      "</tbody></table></div>",
  );
});

test("supports short hyphen dividers, single-column piped tables, and pipe-less outer borders", () => {
  const shortDivider = renderMarkdown(["| A | B |", "| - | - |", "| 1 | 2 |"].join("\n"));
  assert.equal(
    shortDivider,
    '<div class="markdown-table-wrap"><table><thead><tr><th>A</th><th>B</th></tr></thead>' +
      "<tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>",
  );

  const singleColumn = renderMarkdown(["| H |", "| - |", "| V |"].join("\n"));
  assert.equal(
    singleColumn,
    '<div class="markdown-table-wrap"><table><thead><tr><th>H</th></tr></thead>' +
      "<tbody><tr><td>V</td></tr></tbody></table></div>",
  );

  const pipeless = renderMarkdown(["A | B", "--- | ---", "1 | 2"].join("\n"));
  assert.equal(
    pipeless,
    '<div class="markdown-table-wrap"><table><thead><tr><th>A</th><th>B</th></tr></thead>' +
      "<tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>",
  );

  const pipelessShort = renderMarkdown(["A | B", "- | -", "1 | 2"].join("\n"));
  assert.equal(pipelessShort, pipeless);
});

test("applies column alignments only when specified in divider", () => {
  const markdown = [
    "| Default | Left | Center | Right |",
    "| --- | :--- | :---: | ---: |",
    "| a | b | c | d |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(
    html,
    '<div class="markdown-table-wrap"><table><thead><tr>' +
      "<th>Default</th>" +
      '<th style="text-align:left">Left</th>' +
      '<th style="text-align:center">Center</th>' +
      '<th style="text-align:right">Right</th>' +
      "</tr></thead><tbody><tr>" +
      "<td>a</td>" +
      '<td style="text-align:left">b</td>' +
      '<td style="text-align:center">c</td>' +
      '<td style="text-align:right">d</td>' +
      "</tr></tbody></table></div>",
  );
});

test("handles escaped pipes and pipes inside inline code spans without splitting cells", () => {
  const markdown = [
    "| Expression | Code |",
    "| --- | --- |",
    "| a \\| b | `x | y` |",
    "| trailing \\| | `a | b | c` and `d | e` |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(
    html,
    '<div class="markdown-table-wrap"><table><thead><tr>' +
      "<th>Expression</th><th>Code</th>" +
      "</tr></thead><tbody>" +
      "<tr><td>a | b</td><td><code>x | y</code></td></tr>" +
      "<tr><td>trailing |</td><td><code>a | b | c</code> and <code>d | e</code></td></tr>" +
      "</tbody></table></div>",
  );
});

test("normalizes ragged rows by padding missing cells and truncating overflow cells", () => {
  const markdown = [
    "| Col 1 | Col 2 | Col 3 |",
    "| :--- | :---: | ---: |",
    "| only-one |",
    "| a | b | c | d | e |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(
    html,
    '<div class="markdown-table-wrap"><table><thead><tr>' +
      '<th style="text-align:left">Col 1</th>' +
      '<th style="text-align:center">Col 2</th>' +
      '<th style="text-align:right">Col 3</th>' +
      "</tr></thead><tbody>" +
      '<tr><td style="text-align:left">only-one</td><td style="text-align:center"></td><td style="text-align:right"></td></tr>' +
      '<tr><td style="text-align:left">a</td><td style="text-align:center">b</td><td style="text-align:right">c</td></tr>' +
      "</tbody></table></div>",
  );
});

test("keeps non-table pipe text as paragraphs and terminates paragraphs before valid tables", () => {
  const missingDivider = renderMarkdown(["| A | B |", "| 1 | 2 |"].join("\n"));
  assert.equal(missingDivider, "<p>| A | B |<br>| 1 | 2 |</p>");

  const mismatchedColumns = renderMarkdown(["| A | B |", "| --- |", "| 1 | 2 |"].join("\n"));
  assert.equal(mismatchedColumns, "<p>| A | B |<br>| --- |<br>| 1 | 2 |</p>");

  const invalidSingleColDivider = renderMarkdown(["| H |", "| ---", "| V |"].join("\n"));
  assert.equal(invalidSingleColDivider, "<p>| H |<br>| ---<br>| V |</p>");

  const paragraphBeforeTable = renderMarkdown(
    ["概览如下：", "| 项 | 值 |", "| - | - |", "| 版本 | 1.0 |", "表后正文"].join("\n"),
  );
  assert.equal(
    paragraphBeforeTable,
    '<p>概览如下：</p><div class="markdown-table-wrap"><table><thead><tr><th>项</th><th>值</th></tr></thead>' +
      "<tbody><tr><td>版本</td><td>1.0</td></tr></tbody></table></div><p>表后正文</p>",
  );
});

test("renders horizontal rules, h5/h6 headings with TOC, and inline strikethrough", () => {
  const markdown = [
    "第一段",
    "---",
    "- 列表项",
    "- - -",
    "***",
    "___",
    "##### 五级标题",
    "###### 六级标题",
    "包含 ~~已删除~~ 与 `~~代码内不转换~~` 以及 ~~~保留~~~。",
  ].join("\n");

  const doc = renderMarkdownDocument(markdown, { includeToc: true, headingIdPrefix: "sec" });

  assert.equal(
    doc.html,
    "<p>第一段</p>" +
      "<hr />" +
      "<ul><li>列表项</li></ul>" +
      "<hr />" +
      "<hr />" +
      "<hr />" +
      '<h5 id="sec-1">五级标题</h5>' +
      '<h6 id="sec-2">六级标题</h6>' +
      "<p>包含 <del>已删除</del> 与 <code>~~代码内不转换~~</code> 以及 ~~~保留~~~。</p>",
  );
  assert.deepEqual(doc.toc, [
    { depth: 5, id: "sec-1", text: "五级标题" },
    { depth: 6, id: "sec-2", text: "六级标题" },
  ]);
});

test("escapes raw HTML and strips unsafe URLs inside table cells", () => {
  const markdown = [
    "| Raw HTML | Unsafe Link | Safe Link | Unsafe Image |",
    "| --- | --- | --- | --- |",
    "| <script>alert(1)</script><img src=x onerror=alert(2)> | [Click](javascript:alert(1)) | [Docs](https://example.com) | ![bad](javascript:alert(3)) |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img"), false);
  assert.equal(html.includes("javascript:"), false);
  assert.equal(
    html,
    '<div class="markdown-table-wrap"><table><thead><tr>' +
      "<th>Raw HTML</th><th>Unsafe Link</th><th>Safe Link</th><th>Unsafe Image</th>" +
      "</tr></thead><tbody><tr>" +
      "<td>&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt;</td>" +
      "<td>Click</td>" +
      '<td><a href="https://example.com" target="_blank" rel="noreferrer">Docs</a></td>' +
      "<td></td>" +
      "</tr></tbody></table></div>",
  );
});

test("blocks protocol-relative URLs and resists sentinel placeholder collisions", () => {
  const html = renderMarkdown(
    "[phish](//evil.example/a) ![x](//evil.example/p.png) `a` \u00000\u0000 \uE0000\uE000",
  );
  assert.equal(html.includes("//evil.example"), false);
  assert.equal(html.includes("<code>a</code>"), true);
  assert.equal(html.match(/<code>a<\/code>/g)?.length, 1);
});
