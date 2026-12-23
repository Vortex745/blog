#!/bin/sh
set -eu

exec node --input-type=module <<'NODE'
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const server = spawn(process.execPath, ["--env-file-if-exists=.env", "server.mjs"], {
  env: { ...process.env, SQLITE_DB_PATH: ":memory:" },
  stdio: "inherit",
});
const origin = "http://127.0.0.1:" + process.env.PORT;
const signal = AbortSignal.timeout(30_000);
try {
  let favicon;
  while (!favicon) {
    if (server.exitCode !== null || server.signalCode !== null) {
      throw new Error("Production server exited before it was ready");
    }
    try {
      favicon = await fetch(origin + "/favicon.svg", { signal });
    } catch (error) {
      if (error.cause?.code !== "ECONNREFUSED") throw error;
      await sleep(250);
    }
  }
  assert.equal(favicon.status, 200, "GET /favicon.svg failed");

  const response = await fetch(origin + "/api/articles", { signal });
  assert.equal(response.status, 200, "GET /api/articles failed");
  const data = await response.json();
  assert.equal(data.ok, true);
  assert.equal(data.storage, "sqlite");
  assert.ok(Array.isArray(data.articles), "Expected an articles array");
  console.log("Production server served the favicon and read articles from SQLite");
} finally {
  server.kill();
}
NODE
