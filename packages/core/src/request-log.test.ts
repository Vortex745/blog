import { afterEach, expect, test, vi } from "vitest";
import { logRequest } from "./request-log";

afterEach(() => {
  vi.restoreAllMocks();
});

function captureLogs() {
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  return () => logSpy.mock.calls.map((call) => String(call[0]));
}

test("static asset requests produce no log line", () => {
  const capture = captureLogs();
  logRequest({
    request: new Request("http://x/favicon.svg"),
    status: 200,
    startedAt: Date.now(),
  });

  expect(capture()).toHaveLength(0);
});

test("non-static requests emit one line without the query string", () => {
  const capture = captureLogs();
  logRequest({
    request: new Request("http://x/api/ai/chat?token=secret-value"),
    status: 200,
    startedAt: Date.now(),
  });

  const lines = capture();
  expect(lines).toHaveLength(1);
  const record = JSON.parse(lines[0]) as Record<string, unknown>;
  expect(record.msg).toBe("request");
  expect(record.level).toBe("info");
  expect(record.method).toBe("GET");
  expect(record.path).toBe("/api/ai/chat");
  expect(record.status).toBe(200);
  expect(typeof record.dur_ms).toBe("number");
  expect(record.dur_ms as number).toBeGreaterThanOrEqual(0);
  expect(record.ip).toBe("unknown");
});
