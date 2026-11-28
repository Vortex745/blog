import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "vitest";
import {
  AgentMarkdown,
  parseAgentMarkdownBlocks,
  parseAgentMarkdownInline,
} from "./agent-markdown";
import { AgentStreamingResponse } from "./agent-primitives";

const citations = [{ id: "one", title: "文章", kind: "article" as const }];
const render = (content: string, isStreaming = false) =>
  renderToStaticMarkup(createElement(AgentMarkdown, { content, citations, isStreaming }));

test("parses compact blocks, preserving paragraph line breaks and ordered starts", () => {
  const content =
    "#### 标题\n第一行\n第二行\n\n- 甲\n* 乙\n+ 丙\n\n3. 丁\n4. 戊\n> 引用\n> 第二行\n```ts\n  [1]\n\n```";
  assert.deepEqual(parseAgentMarkdownBlocks(content), [
    { type: "heading", lines: ["标题"] },
    { type: "paragraph", lines: ["第一行", "第二行"] },
    { type: "unordered", lines: ["甲", "乙", "丙"] },
    { type: "ordered", start: 3, lines: ["丁", "戊"] },
    { type: "quote", lines: ["引用", "第二行"] },
    { type: "code", language: "ts", text: "  [1]\n" },
  ]);
  const html = render(content);
  assert.match(html, /<p[^>]*font-semibold[^>]*>标题<\/p>/);
  assert.match(html, /第一行<br\/>第二行/);
  assert.match(html, /<ul[^>]*><li>甲<\/li><li>乙<\/li><li>丙<\/li><\/ul>/);
  assert.match(html, /<ol[^>]*start="3"[^>]*><li>丁<\/li><li>戊<\/li><\/ol>/);
  assert.match(html, /<blockquote[^>]*>引用<br\/>第二行<\/blockquote>/);
});

test("keeps open fences and emphasis readable during streaming", () => {
  assert.deepEqual(parseAgentMarkdownBlocks("```ts"), [{ type: "code", language: "ts", text: "" }]);
  assert.deepEqual(parseAgentMarkdownInline("流式 **未完成"), [
    { type: "text", text: "流式 **未完成" },
  ]);
  assert.match(render("**未完成", true), /\*\*未完成<span[^>]*animate-caret-blink/);
  assert.match(render("```ts", true), /<pre[^>]*><code><\/code><span[^>]*animate-caret-blink/);
  assert.match(
    render("- 甲\n- 乙", true),
    /<li>乙<span[^>]*animate-caret-blink[^>]*><\/span><\/li><\/ul>/,
  );
  assert.doesNotMatch(render("完整"), /animate-caret-blink/);
});

test("renders citations only in prose, even inside emphasis", () => {
  const html = render("**文献 [1]，`[1] *a*`** 与 __摘要__、*斜体*\n```\n[1] *a*\n```\n[8]");
  assert.equal((html.match(/data-slot="citation-marker"/g) ?? []).length, 1);
  assert.match(html, /<strong>文献 <button[^>]*>/);
  assert.match(html, /<code[^>]*>\[1\] \*a\*<\/code>/);
  assert.match(html, /<strong>摘要<\/strong>、<em>斜体<\/em>/);
  assert.match(html, /<pre[^>]*><code>\[1\] \*a\*<\/code><\/pre>/);
  assert.match(html, /\[8\]/);
});

test("allows site and external links while keeping unsafe destinations and raw HTML inert", () => {
  const html = render(
    "[安全](/articles/local-a) [外链](https://example.com) [危险](javascript:alert(1)) [协议相对](//evil.example) [制表符](/\t/evil.example) <script>bad()</script>",
  );
  assert.match(html, /<a href="\/articles\/local-a"[^>]*>安全<\/a>/);
  assert.match(
    html,
    /<a href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer"[^>]*>外链<\/a>/,
  );
  assert.equal((html.match(/<a /g) ?? []).length, 2);
  assert.match(html, /危险 协议相对 制表符 &lt;script&gt;bad\(\)&lt;\/script&gt;/);
});

test("closed nested emphasis keeps the intended order", () => {
  assert.match(
    render("***重点*** 与 *说明 **结论***"),
    /<strong><em>重点<\/em><\/strong> 与 <em>说明 <strong>结论<\/strong><\/em>/,
  );
});

test("the working indicator uses CSS dots; completed replies mount no streaming decoration", () => {
  const waiting = renderToStaticMarkup(
    createElement(AgentStreamingResponse, { content: "", status: "streaming" }),
  );
  assert.match(waiting, /data-slot="thinking-indicator"/);
  assert.equal((waiting.match(/class="agent-chat-thinking-dot"/g) ?? []).length, 3);
  assert.doesNotMatch(waiting, /<canvas\b/);

  const complete = renderToStaticMarkup(
    createElement(AgentStreamingResponse, {
      content: "**答复**",
      status: "complete",
      activity: {
        status: "complete",
        phase: "complete",
        items: [{ id: "retrieve", type: "step", label: "检索站内内容", status: "complete" }],
      },
    }),
  );
  assert.match(complete, /<strong>答复<\/strong>/);
  assert.doesNotMatch(
    complete,
    /<canvas\b|thinking-orb-pill|thinking-indicator|thinking-shimmer|agent-chat-thinking-dot|animate-caret-blink/,
  );
});
