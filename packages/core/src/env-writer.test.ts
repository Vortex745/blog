import assert from "node:assert/strict";
import { linkSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, vi } from "vitest";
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

test("writeEnvFile updates the file visible through an existing hard link", () => {
  const dir = mkdtempSync(join(tmpdir(), "blog-env-test-"));
  const sourcePath = join(dir, "host.env");
  const filePath = join(dir, ".env");
  try {
    vi.stubEnv("LLM_MODEL", "old-model");
    writeFileSync(sourcePath, "LLM_MODEL=old-model\n", "utf-8");
    linkSync(sourcePath, filePath);

    writeEnvFile({ LLM_MODEL: "new" }, filePath);

    assert.equal(readFileSync(sourcePath, "utf-8"), "LLM_MODEL=new\n");
    assert.equal(process.env.LLM_MODEL, "new");
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
});
