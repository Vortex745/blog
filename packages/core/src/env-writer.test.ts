import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import { readEnvFile, writeEnvFile } from "./env-writer";

test("writeEnvFile rejects newline and null-byte injection and round-trips quoted values", () => {
  const dir = mkdtempSync(join(tmpdir(), "blog-env-test-"));
  const filePath = join(dir, ".env");
  try {
    assert.throws(
      () => writeEnvFile({ LLM_MODEL: "gpt-4\nADMIN_PASSWORD=hacked" }, filePath),
      /非法换行/,
    );
    assert.throws(() => writeEnvFile({ LLM_MODEL: "gpt-4\r\nX=1" }, filePath), /非法换行/);
    assert.throws(() => writeEnvFile({ LLM_MODEL: "gpt-4\0bad" }, filePath), /非法换行/);

    writeEnvFile({ LLM_MODEL: 'my "model" #1' }, filePath);
    const map = readEnvFile(filePath);
    assert.equal(map.get("LLM_MODEL"), 'my "model" #1');
  } finally {
    delete process.env.LLM_MODEL;
    rmSync(dir, { recursive: true, force: true });
  }
});
