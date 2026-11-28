// TLA+/TLC 跑批器：基线模型 + 4 个 mutation 熔断变体。
//
//   node verification/run-tlc.mjs              只跑基线（期望无错）
//   node verification/run-tlc.mjs --mutations  基线 + 变异体（期望各自打红对应不变量）
//
// 日志写 verification/out/tlc-*.log；任何与预期不符都以非零码退出。

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const verificationDir = dirname(fileURLToPath(import.meta.url));
const outDir = join(verificationDir, "out");
const jar = join(verificationDir, "tla2tools.jar");

const withMutations = process.argv.includes("--mutations");

if (!existsSync(jar)) {
  console.error(`✖ 缺少 ${jar}（TLC 1.8.0 的 tla2tools.jar）`);
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });

function runTlc({ label, cwd, module, config }) {
  const startedAt = Date.now();
  const result = spawnSync(
    "java",
    [
      "-XX:+UseParallelGC",
      "-cp",
      jar,
      "tlc2.TLC",
      "-config",
      config,
      "-workers",
      "8",
      module,
    ],
    { cwd, encoding: "utf8", timeout: 300_000, maxBuffer: 32 * 1024 * 1024 },
  );

  const log = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  writeFileSync(join(outDir, `tlc-${label}.log`), log, "utf8");

  if (result.error?.code === "ETIMEDOUT") {
    return { label, ok: false, detail: "TLC 超时（300s）", log, seconds: 300 };
  }
  if (result.error) {
    return { label, ok: false, detail: `无法启动 java：${result.error.message}`, log, seconds: 0 };
  }

  const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
  const violation = log.match(/Error: Invariant (\w+) is violated\./);
  const clean = log.includes("Model checking completed. No error has been found.");
  const states = log.match(/(\d+) states generated, (\d+) distinct states found/);

  return {
    label,
    ok: true,
    violation: violation?.[1] ?? null,
    clean,
    states: states ? `${states[2]} distinct / ${states[1]} generated` : "?",
    seconds,
    log,
  };
}

const results = [];

// 基线：必须干净。
const base = runTlc({
  label: "ChatGate",
  cwd: verificationDir,
  module: "ChatGate.tla",
  config: "ChatGate.cfg",
});
if (!base.ok) {
  console.log(`✖ ${base.label}：${base.detail}`);
  process.exit(1);
}
if (base.clean) {
  console.log(`✔ ChatGate 基线：无错（${base.states}，${base.seconds}s）`);
  results.push(true);
} else {
  console.log(`✖ ChatGate 基线：出现了违反或错误，见 out/tlc-ChatGate.log`);
  results.push(false);
}

if (withMutations) {
  const gen = spawnSync(process.execPath, ["gen.cjs"], {
    cwd: join(verificationDir, "mutations"),
    encoding: "utf8",
  });
  if (gen.status !== 0) {
    console.log(`✖ mutation 生成失败：\n${gen.stdout}${gen.stderr}`);
    process.exit(1);
  }

  // 每条变异只该打红它针对的那条规则。
  const expected = {
    m1: "BlockedOnlyAtLimit",
    m2: "NoDeltaAfterAbort",
    m3: "RepliesHaveRun",
    m4: "PruneSpareActive",
  };

  for (const [name, invariant] of Object.entries(expected)) {
    const result = runTlc({
      label: name,
      cwd: join(verificationDir, "mutations"),
      module: `ChatGate_${name}.tla`,
      config: `ChatGate_${name}.cfg`,
    });
    if (!result.ok) {
      console.log(`✖ ${name}：${result.detail}`);
      results.push(false);
      continue;
    }
    const ok = result.violation === invariant;
    console.log(
      ok
        ? `✔ ${name} 熔断：${invariant} 被打红（${result.seconds}s）`
        : `✖ ${name}：期望违反 ${invariant}，实际 ${result.violation ?? "未违反"}（见 out/tlc-${name}.log）`,
    );
    results.push(ok);
  }
}

const failed = results.filter((ok) => !ok).length;
if (failed > 0) {
  console.log(`\n✖ TLC 未通过：${failed}/${results.length} 项`);
  process.exit(1);
}
console.log(`\n✔ TLC 全部通过：${results.length}/${results.length} 项（日志在 verification/out/）`);
