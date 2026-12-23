import { renderMarkdownDocument } from "@blog/core/markdown";
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import {
  buildMarkdownTable,
  computeIndentEdit,
  computeMarkdownToolbarEdit,
  convertTsvToMarkdownTable,
} from "./AdminMarkdownEditor";

describe("buildMarkdownTable", () => {
  test("builds a clean GFM table with header, divider, and data rows without blank lines", () => {
    const table = buildMarkdownTable(1, 2);
    assert.equal(table, "| 列 1 | 列 2 |\n| --- | --- |\n| 内容 | 内容 |");
    assert.equal(table.includes("\n\n"), false);
  });

  test("scales to arbitrary rows and columns and renders to HTML table", () => {
    const table = buildMarkdownTable(3, 4);
    const lines = table.split("\n");
    assert.equal(lines.length, 5);
    assert.equal(lines[0], "| 列 1 | 列 2 | 列 3 | 列 4 |");
    assert.equal(lines[1], "| --- | --- | --- | --- |");
    assert.equal(lines[2], "| 内容 | 内容 | 内容 | 内容 |");
    assert.equal(lines[4], "| 内容 | 内容 | 内容 | 内容 |");

    const { html } = renderMarkdownDocument(table);
    assert.match(html, /<div class="markdown-table-wrap"><table>/);
    assert.match(html, /<th>列 4<\/th>/);
  });

  test("clamps non-positive dimensions to at least 1 data row and 1 column", () => {
    assert.equal(buildMarkdownTable(0, 0), "| 列 1 |\n| --- |\n| 内容 |");
  });
});

describe("computeMarkdownToolbarEdit", () => {
  test("wraps selected text with bold and italic markers", () => {
    const bold = computeMarkdownToolbarEdit("hello world", 6, 11, "bold");
    assert.deepEqual(bold, {
      value: "hello **world**",
      selectionStart: 8,
      selectionEnd: 13,
    });

    const italic = computeMarkdownToolbarEdit("hello world", 0, 5, "italic");
    assert.deepEqual(italic, {
      value: "*hello* world",
      selectionStart: 1,
      selectionEnd: 6,
    });
  });

  test("inserts heading cleanly at line start or mid-line", () => {
    const atStart = computeMarkdownToolbarEdit("", 0, 0, "heading");
    assert.deepEqual(atStart, {
      value: "## ",
      selectionStart: 3,
      selectionEnd: 3,
    });

    const midLine = computeMarkdownToolbarEdit("intro", 5, 5, "heading");
    assert.deepEqual(midLine, {
      value: "intro\n## ",
      selectionStart: 9,
      selectionEnd: 9,
    });
  });

  test("formats links with url selection when text is selected and inner caret when empty", () => {
    const withSelection = computeMarkdownToolbarEdit("read docs now", 5, 9, "link");
    assert.deepEqual(withSelection, {
      value: "read [docs](url) now",
      selectionStart: 12,
      selectionEnd: 15,
    });

    const empty = computeMarkdownToolbarEdit("", 0, 0, "link");
    assert.deepEqual(empty, {
      value: "[](url)",
      selectionStart: 1,
      selectionEnd: 1,
    });
  });

  test("inserts GFM table with custom size and selects first header cell", () => {
    const result = computeMarkdownToolbarEdit("前文", 2, 2, "table", "block", {
      rows: 2,
      cols: 3,
    });
    const expectedTable = buildMarkdownTable(2, 3);
    assert.equal(result.value, `前文\n\n${expectedTable}\n`);
    assert.equal(result.value.slice(result.selectionStart, result.selectionEnd), "列 1");
  });

  test("supports inline-placeholders variant", () => {
    const bold = computeMarkdownToolbarEdit("", 0, 0, "bold", "inline-placeholders");
    assert.deepEqual(bold, {
      value: "**粗体文字**",
      selectionStart: 2,
      selectionEnd: 6,
    });

    const link = computeMarkdownToolbarEdit("", 0, 0, "link", "inline-placeholders");
    assert.equal(link.value, "[链接文字](https://)");
    assert.equal(link.value.slice(link.selectionStart, link.selectionEnd), "https://");
  });

  test("toggles formatting off when clicking the same toolbar action again", () => {
    assert.deepEqual(computeMarkdownToolbarEdit("hello **world**", 8, 13, "bold"), {
      value: "hello world",
      selectionStart: 6,
      selectionEnd: 11,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("*hello* world", 0, 7, "italic"), {
      value: "hello world",
      selectionStart: 0,
      selectionEnd: 5,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("## 标题", 5, 5, "heading"), {
      value: "标题",
      selectionStart: 2,
      selectionEnd: 2,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("- item", 2, 6, "ul"), {
      value: "item",
      selectionStart: 0,
      selectionEnd: 4,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("1. item", 0, 7, "ol"), {
      value: "item",
      selectionStart: 0,
      selectionEnd: 4,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("> quote", 3, 3, "quote"), {
      value: "quote",
      selectionStart: 1,
      selectionEnd: 1,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("[Docs](https://example.com)", 2, 2, "link"), {
      value: "Docs",
      selectionStart: 0,
      selectionEnd: 4,
    });
    assert.deepEqual(computeMarkdownToolbarEdit("```ts\nconst a = 1;\n```", 0, 22, "code"), {
      value: "const a = 1;",
      selectionStart: 0,
      selectionEnd: 12,
    });
  });
});

describe("convertTsvToMarkdownTable", () => {
  test("converts valid multi-line TSV clipboard data to a GFM table", () => {
    const tsv = "名称\t分数\t备注\r\nAlice\t95\tA|B\r\nBob\t88\tOK\r\n";
    assert.equal(
      convertTsvToMarkdownTable(tsv),
      "| 名称 | 分数 | 备注 |\n| --- | --- | --- |\n| Alice | 95 | A\\|B |\n| Bob | 88 | OK |",
    );
  });

  test("rejects mismatched column counts", () => {
    assert.equal(convertTsvToMarkdownTable("A\tB\n1\t2\t3"), null);
  });

  test("rejects single-line TSV", () => {
    assert.equal(convertTsvToMarkdownTable("A\tB\tC"), null);
  });

  test("rejects indented code on line 1", () => {
    assert.equal(convertTsvToMarkdownTable("  const a = 1;\t// x\n  const b = 2;\t// y"), null);
    assert.equal(convertTsvToMarkdownTable("\tfoo\tbar\n\tbaz\tqux"), null);
  });

  test("rejects lines without tabs", () => {
    assert.equal(convertTsvToMarkdownTable("A\tB\nplain text"), null);
  });
});

describe("computeIndentEdit", () => {
  test("indents single caret and outdents multi-line selection", () => {
    const indented = computeIndentEdit("line1\nline2", 0, 11, false);
    assert.deepEqual(indented, {
      value: "  line1\n  line2",
      selectionStart: 2,
      selectionEnd: 15,
    });

    const outdented = computeIndentEdit(
      indented.value,
      indented.selectionStart,
      indented.selectionEnd,
      true,
    );
    assert.deepEqual(outdented, {
      value: "line1\nline2",
      selectionStart: 0,
      selectionEnd: 11,
    });
  });
});
