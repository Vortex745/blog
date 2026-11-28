import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, test } from "vitest";
import { parseAgentSourcesHeader } from "../components/agent-chat";
import {
  CitationList,
  isSafeCitationUrl,
  parseInlineCitations,
  shouldShowCitations,
  type AgentCitationItem,
} from "./agent-citations";

const SAMPLE_CITATIONS: AgentCitationItem[] = [
  {
    id: "local-grape",
    title: "葡萄种植指南",
    url: "/articles/local-grape",
    kind: "article",
  },
  {
    id: "local-pi-cli",
    title: "PI 终端助手",
    url: "/projects/local-pi-cli",
    kind: "project",
  },
];

describe("parseInlineCitations", () => {
  test("converts in-range [n] markers into citation tokens", () => {
    const parts = parseInlineCitations(
      "葡萄适合阳光充足的环境 [1]，命令行工具可以参考 [2]。",
      SAMPLE_CITATIONS,
    );

    assert.deepEqual(parts, [
      { type: "text", text: "葡萄适合阳光充足的环境 " },
      { type: "citation", index: 1, citation: SAMPLE_CITATIONS[0] },
      { type: "text", text: "，命令行工具可以参考 " },
      { type: "citation", index: 2, citation: SAMPLE_CITATIONS[1] },
      { type: "text", text: "。" },
    ]);
  });

  test("preserves out-of-range markers like [0] and [9] as literal text", () => {
    const parts = parseInlineCitations("参考 [0]、[1] 和 [9] 以及 [100]。", SAMPLE_CITATIONS);

    assert.deepEqual(parts, [
      { type: "text", text: "参考 [0]、" },
      { type: "citation", index: 1, citation: SAMPLE_CITATIONS[0] },
      { type: "text", text: " 和 [9] 以及 [100]。" },
    ]);
  });

  test("handles duplicate and adjacent citation markers", () => {
    const parts = parseInlineCitations("详见 [1][2]，再次确认 [1]", SAMPLE_CITATIONS);

    assert.deepEqual(parts, [
      { type: "text", text: "详见 " },
      { type: "citation", index: 1, citation: SAMPLE_CITATIONS[0] },
      { type: "citation", index: 2, citation: SAMPLE_CITATIONS[1] },
      { type: "text", text: "，再次确认 " },
      { type: "citation", index: 1, citation: SAMPLE_CITATIONS[0] },
    ]);
  });

  test("returns raw text when citations list is empty and empty array for empty content", () => {
    assert.deepEqual(parseInlineCitations("原样保留 [1]", []), [
      { type: "text", text: "原样保留 [1]" },
    ]);
    assert.deepEqual(parseInlineCitations("", SAMPLE_CITATIONS), []);
  });
});

describe("shouldShowCitations", () => {
  test("returns true for normal answers with citations", () => {
    assert.equal(shouldShowCitations("这里总结了葡萄种植要点 [1]。", SAMPLE_CITATIONS), true);
  });

  test("returns false when citations are empty or content is blank", () => {
    assert.equal(shouldShowCitations("这是一段正常回复。", []), false);
    assert.equal(shouldShowCitations("   ", SAMPLE_CITATIONS), false);
  });

  test("suppresses citations for standard refusal replies", () => {
    assert.equal(shouldShowCitations("很抱歉，目前博客没有相关内容", SAMPLE_CITATIONS), false);
    assert.equal(
      shouldShowCitations("  很抱歉，目前博客没有相关内容。  ", SAMPLE_CITATIONS),
      false,
    );
    assert.equal(shouldShowCitations("目前内容我还不懂", SAMPLE_CITATIONS), false);
    assert.equal(shouldShowCitations("目前内容我还不懂。", SAMPLE_CITATIONS), false);
  });
});

describe("isSafeCitationUrl", () => {
  test("accepts site paths and absolute http(s) URLs", () => {
    assert.equal(isSafeCitationUrl("/articles/local-grape"), true);
    assert.equal(isSafeCitationUrl("https://example.com/post"), true);
    assert.equal(isSafeCitationUrl("http://example.com/post"), true);
  });

  test("rejects protocol-relative, script-like, relative and empty URLs", () => {
    const unsafe = [
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "data:text/html,x",
      "evil.example",
      "",
      undefined,
    ];
    for (const url of unsafe) {
      assert.equal(isSafeCitationUrl(url), false, String(url));
    }
  });
});

describe("parseAgentSourcesHeader", () => {
  test("decodes base64url UTF-8 JSON payloads and preserves structured fields", () => {
    const raw = JSON.stringify(SAMPLE_CITATIONS);
    const encoded = Buffer.from(raw, "utf8").toString("base64url");
    assert.deepEqual(parseAgentSourcesHeader(encoded), [
      {
        id: "local-grape",
        title: "葡萄种植指南",
        url: "/articles/local-grape",
        kind: "article",
        domain: undefined,
      },
      {
        id: "local-pi-cli",
        title: "PI 终端助手",
        url: "/projects/local-pi-cli",
        kind: "project",
        domain: undefined,
      },
    ]);
  });

  test("keeps an About source from the response header through citation rendering", () => {
    const about = { id: "site-about", title: "关于博主", url: "/about", kind: "about" };
    const header = Buffer.from(JSON.stringify([about]), "utf8").toString("base64url");
    const citations = parseAgentSourcesHeader(header);

    assert.deepEqual(citations, [{ ...about, domain: undefined }]);

    const markup = renderToStaticMarkup(createElement(CitationList, { citations }));
    assert.match(markup, /<a [^>]*href="\/about"/);
    assert.match(markup, />关于博主<\/span>/);
    assert.match(markup, />关于<\/span>/);
  });

  test("returns empty array for missing, invalid base64url, or malformed JSON headers", () => {
    assert.deepEqual(parseAgentSourcesHeader(null), []);
    assert.deepEqual(parseAgentSourcesHeader("   "), []);
    assert.deepEqual(parseAgentSourcesHeader("%%%not-base64%%%"), []);
    assert.deepEqual(
      parseAgentSourcesHeader(Buffer.from("{bad-json", "utf8").toString("base64url")),
      [],
    );
  });
});
