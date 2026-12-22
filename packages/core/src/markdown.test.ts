import { test } from "vitest";
import assert from "node:assert/strict";

import { renderMarkdown, renderMarkdownDocument, stripMarkdown } from "./markdown";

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
  assert.equal(pipelessShort, "<p>A | B</p><ul><li>| -<br>1 | 2</li></ul>");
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

  const gfmSingleColDivider = renderMarkdown(["| H |", "| ---", "| V |"].join("\n"));
  assert.equal(
    gfmSingleColDivider,
    '<div class="markdown-table-wrap"><table><thead><tr><th>H</th></tr></thead>' +
      "<tbody><tr><td>V</td></tr></tbody></table></div>",
  );

  const paragraphBeforeTable = renderMarkdown(
    ["概览如下：", "| 项 | 值 |", "| - | - |", "| 版本 | 1.0 |", "", "表后正文"].join("\n"),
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
    "",
    "---",
    "",
    "- 列表项",
    "",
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

test("renders inline and display KaTeX formulas from reported regression examples", () => {
  const markdown = [
    "- `pass@k`（试 $k$ 次，至少一次的概率）",
    "- `pass^k`（试 $k$ 次，次次全成功的概率）",
    "",
    "概率就只剩 $0.75^3 \\approx 42\\%$。",
    "紧邻中文：概率就只剩$0.75^3 \\approx 42\\%$。",
    "常用做法（如 $\\tau$-Bench / $\\tau^2$-Bench）是请另一个大模型来扮演真实用户。",
    "",
    "$$",
    "E = mc^2",
    "$$",
    "",
    "$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(html.includes("<code>pass@k</code>"), true);
  assert.equal(html.includes("<code>pass^k</code>"), true);
  assert.equal(html.includes("$k$"), false);
  assert.equal(html.includes("$0.75^3"), false);
  assert.equal(html.includes("$\\tau$"), false);
  assert.equal(html.includes("katex"), true);
  assert.equal(html.includes("katex-display"), true);
  assert.equal(html.includes('<div class="markdown-math-block">'), true);
  assert.equal(html.includes("≈"), true);
  assert.equal(html.includes("τ"), true);
  assert.equal(html.includes("42%"), true);
});

test("protects currency, escaped dollars, code spans, and invalid LaTeX from XSS or corruption", () => {
  const currency = renderMarkdown("价格在 $50 到 $100 之间，或 $5, $10，转义 \\$k\\$ 保留。");
  assert.equal(currency.includes("katex"), false);
  assert.equal(currency.includes("$50"), true);
  assert.equal(currency.includes("$100"), true);
  assert.equal(currency.includes("$k$"), true);

  const codeWithDollar = renderMarkdown("代码 `$x$` 与块：\n```sh\necho $HOME $USER\n```");
  assert.equal(codeWithDollar.includes("katex"), false);
  assert.equal(codeWithDollar.includes("<code>$x$</code>"), true);

  const unmatchedBeforeCode = renderMarkdown("花费 $5 且代码为 `$x$` 结束");
  assert.equal(unmatchedBeforeCode.includes("katex"), false);
  assert.equal(unmatchedBeforeCode.includes("<code>$x$</code>"), true);

  const xssMath = renderMarkdown(
    "$\\href{javascript:alert(1)}{click}$ $\\url{javascript:alert(2)}$ $\\frac{1}{$",
  );
  assert.equal(/<a[\s>]/i.test(xssMath), false);
  assert.equal(xssMath.includes("href="), false);
  assert.equal(xssMath.includes("color:#cc0000"), true);
  assert.equal(xssMath.includes("katex-error"), true);
});

test("supports CommonMark/GFM nesting, escapes, emphasis bounds, double backticks, task lists, and linkify", () => {
  const markdown = [
    "snake_case_name 和 2 * 3 * 4 以及 **粗体里套 *斜体*** 和 \\*字面星号\\*。",
    "",
    "双反引号 ``含 ` 反引号`` 与 [**加粗链接**](https://example.com) 和裸链接 https://example.org/docs",
    "",
    "文件名 server.mjs 与 node.js 不应误转链接。",
    "",
    "- 外层项",
    "  - 嵌套子项",
    "    - 三层子项",
    "",
    "任务清单：",
    "",
    "- [x] 已完成任务",
    "- [ ] 待办任务",
    "",
    "> 引用第一段",
    ">",
    "> - 引用内列表",
    "> > 二级引用",
    "",
    "| 表达式 | 说明 |",
    "| --- | --- |",
    "| $|x| \\le 1$ | 绝对值 |",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(html.includes("snake_case_name"), true);
  assert.equal(html.includes("<em>case</em>"), false);
  assert.equal(html.includes("2 * 3 * 4"), true);
  assert.equal(html.includes("<strong>粗体里套 <em>斜体</em></strong>"), true);
  assert.equal(html.includes("*字面星号*"), true);
  assert.equal(html.includes("<code>含 ` 反引号</code>"), true);
  assert.equal(
    html.includes(
      '<a href="https://example.com" target="_blank" rel="noreferrer"><strong>加粗链接</strong></a>',
    ),
    true,
  );
  assert.equal(
    html.includes(
      '<a href="https://example.org/docs" target="_blank" rel="noreferrer">https://example.org/docs</a>',
    ),
    true,
  );
  assert.equal(html.includes('href="http://server.mjs"'), false);
  assert.equal(html.includes('href="http://node.js"'), false);
  assert.equal(
    html.includes(
      "<ul><li>外层项\n<ul><li>嵌套子项\n<ul><li>三层子项</li></ul></li></ul></li></ul>",
    ),
    true,
  );
  assert.equal(html.includes('<ul class="task-list"><li class="task-list-item">'), true);
  assert.equal(html.includes('checked="" disabled=""'), true);
  assert.equal(
    html.includes(
      "<blockquote><p>引用第一段</p><ul><li>引用内列表</li></ul><blockquote><p>二级引用</p></blockquote></blockquote>",
    ),
    true,
  );
  assert.equal(html.includes('<td><span class="katex">'), true);
  assert.equal(html.includes("<td>绝对值</td>"), true);
});

test("highlights supported fenced code blocks safely while leaving plain blocks unclassed", () => {
  const markdown = [
    "```ts",
    'const msg: string = "<script>alert(1)</script>";',
    "```",
    "",
    "```unknownlang",
    "plain <b>code</b>",
    "```",
    "",
    "```",
    "no lang",
    "```",
  ].join("\n");

  const html = renderMarkdown(markdown);

  assert.equal(html.includes('<code class="hljs language-ts">'), true);
  assert.equal(html.includes("hljs-keyword"), true);
  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("&lt;script&gt;"), true);
  assert.equal(
    html.includes(
      '<pre><code class="language-unknownlang">plain &lt;b&gt;code&lt;/b&gt;</code></pre>',
    ),
    true,
  );
  assert.equal(html.includes("<pre><code>no lang</code></pre>"), true);
});

test("keeps anchor links same-tab and unwraps math cleanly in TOC and stripMarkdown", () => {
  const doc = renderMarkdownDocument("## 试 $k$ 次\n\n[跳到章节](#sec-1)\n\n$$x + y$$", {
    includeToc: true,
    headingIdPrefix: "sec",
  });
  assert.deepEqual(doc.toc, [{ depth: 2, id: "sec-1", text: "试 k 次" }]);
  assert.equal(doc.html.includes('<a href="#sec-1">跳到章节</a>'), true);
  assert.equal(
    stripMarkdown("试 $k$ 次与 $$a + b$$ 以及 $50 到 $100"),
    "试 k 次与 a + b 以及 $50 到 $100",
  );
});
