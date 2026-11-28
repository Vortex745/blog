import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { buildDonutSegments } from "./donut-chart";

describe("buildDonutSegments", () => {
  test("ignores zero/invalid values and computes shares summing to 1", () => {
    const { placed, total } = buildDonutSegments(
      [
        { id: "articles", name: "文章", color: "var(--chart-1)", value: 6 },
        { id: "projects", name: "项目", color: "var(--chart-2)", value: 4 },
        { id: "gallery", name: "图库", color: "var(--chart-3)", value: 0 },
      ],
      { radius: 80, thickness: 20, gap: 4 },
    );

    assert.equal(total, 10);
    assert.equal(placed.length, 2);
    assert.equal(placed[0]?.share, 0.6);
    assert.equal(placed[1]?.share, 0.4);
    assert.ok(placed[0]?.path.startsWith("M "));
  });

  test("draws a full dual-arc ring when only one positive segment exists", () => {
    const { placed, total } = buildDonutSegments(
      [{ id: "articles", name: "文章", color: "var(--chart-1)", value: 3 }],
      { radius: 80, thickness: 20, gap: 4 },
    );

    assert.equal(total, 3);
    assert.equal(placed.length, 1);
    assert.equal(placed[0]?.share, 1);
    // Full ring uses two SVG arc commands ("A ... A ...")
    const arcCount = (placed[0]?.path.match(/\bA\b/g) ?? []).length;
    assert.equal(arcCount, 2);
  });

  test("returns empty placed list when all values are zero", () => {
    const { placed, total } = buildDonutSegments(
      [{ id: "empty", name: "空", color: "var(--chart-1)", value: 0 }],
      { radius: 80, thickness: 20, gap: 4 },
    );

    assert.equal(total, 0);
    assert.equal(placed.length, 0);
  });
});
