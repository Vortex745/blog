import { afterEach, expect, test, vi } from "vitest";
import { log } from "./logger";

function capturedLines() {
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  return () => logSpy.mock.calls.map((call) => String(call[0]));
}

afterEach(() => {
  vi.restoreAllMocks();
});

test("emits one JSON line with the core record keys", () => {
  const capture = capturedLines();
  log("info", "hello", { path: "/a" });
  const lines = capture();

  expect(lines).toHaveLength(1);
  const record = JSON.parse(lines[0]) as Record<string, unknown>;
  expect(record.level).toBe("info");
  expect(record.msg).toBe("hello");
  expect(record.path).toBe("/a");
  expect(Number.isNaN(Date.parse(record._timestamp as string))).toBe(false);
});

test("caller fields win when they collide with a core key", () => {
  const capture = capturedLines();
  log("info", "core", { msg: "caller" });
  const lines = capture();

  const record = JSON.parse(lines[0]) as Record<string, unknown>;
  expect(record.msg).toBe("caller");
  expect(record.level).toBe("info");
});

test("keeps a record on one line across newlines and unicode", () => {
  const capture = capturedLines();
  log("info", "第一行\n第二行", { emoji: "🥔" });
  const lines = capture();

  expect(lines).toHaveLength(1);
  const record = JSON.parse(lines[0]) as Record<string, unknown>;
  expect(record.msg).toBe("第一行\n第二行");
  expect(record.emoji).toBe("🥔");
});

test("warn and error pass through as the level", () => {
  const capture = capturedLines();
  log("warn", "w");
  log("error", "e");
  const lines = capture();

  expect(lines).toHaveLength(2);
  expect((JSON.parse(lines[0]) as Record<string, unknown>).level).toBe("warn");
  expect((JSON.parse(lines[1]) as Record<string, unknown>).level).toBe("error");
});

test("fields with undefined values are dropped from the line", () => {
  const capture = capturedLines();
  log("info", "m", { a: undefined, b: 1 });
  const lines = capture();

  const record = JSON.parse(lines[0]) as Record<string, unknown>;
  expect("a" in record).toBe(false);
  expect(record.b).toBe(1);
});
