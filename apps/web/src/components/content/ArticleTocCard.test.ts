import { describe, expect, test } from "vitest";
import { resolveActiveHeadingId, type ArticleTocItem } from "./ArticleTocCard";

const SAMPLE_ITEMS: readonly ArticleTocItem[] = [
  { depth: 2, id: "intro", text: "引言" },
  { depth: 3, id: "background", text: "背景说明" },
  { depth: 2, id: "design", text: "架构设计" },
  { depth: 2, id: "summary", text: "总结" },
];

describe("resolveActiveHeadingId", () => {
  test("returns empty string for empty list", () => {
    expect(
      resolveActiveHeadingId({
        items: [],
        tops: new Map(),
        scrollY: 0,
        maxScrollY: 1200,
      }),
    ).toBe("");
  });

  test("falls back to first heading before any heading reaches offset", () => {
    const tops = new Map<string, number>([
      ["intro", 240],
      ["background", 520],
      ["design", 960],
      ["summary", 1420],
    ]);

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops,
        scrollY: 0,
        maxScrollY: 1600,
      }),
    ).toBe("intro");
  });

  test("returns the last heading whose top is at or above activeOffsetPx during middle scroll", () => {
    const tops = new Map<string, number>([
      ["intro", -420],
      ["background", -110],
      ["design", 96],
      ["summary", 480],
    ]);

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops,
        scrollY: 640,
        maxScrollY: 1600,
      }),
    ).toBe("design");

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops,
        scrollY: 640,
        maxScrollY: 1600,
        activeOffsetPx: 80,
      }),
    ).toBe("background");
  });

  test("returns the last heading near the bottom of the page even when its top is below activeOffsetPx", () => {
    const tops = new Map<string, number>([
      ["intro", -980],
      ["background", -620],
      ["design", -140],
      ["summary", 260],
    ]);

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops,
        scrollY: 1592,
        maxScrollY: 1600,
      }),
    ).toBe("summary");
  });

  test("skips missing or non-finite DOM heading IDs cleanly", () => {
    const tops = new Map<string, number>([
      ["intro", -300],
      ["design", Number.NaN],
      ["summary", 420],
    ]);

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops,
        scrollY: 320,
        maxScrollY: 1600,
      }),
    ).toBe("intro");

    const bottomTops = new Map<string, number>([
      ["intro", -900],
      ["background", -400],
      ["design", 180],
    ]);

    expect(
      resolveActiveHeadingId({
        items: SAMPLE_ITEMS,
        tops: bottomTops,
        scrollY: 1600,
        maxScrollY: 1600,
      }),
    ).toBe("design");
  });
});
