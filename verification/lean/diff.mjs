// 差分对拍：Lean 模型 vs 真实 TS 实现（packages/core/src/rate-limit.ts）。
//
// Lean 侧由 Extract.lean 编成可执行文件，在 Docker 里跑（本机不装 Lean）。
// TS 侧直接 import 真实现，用 bun 运行本文件。
//
//   bun verification/lean/diff.mjs
//
// 任何一行判定不一致都会打印首个分歧点并以非零码退出。

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { SlidingWindowRateLimiter } from "../../packages/core/src/rate-limit.ts";

const here = dirname(fileURLToPath(import.meta.url));
const IMAGE = process.env.LEAN_IMAGE ?? "lean4:v4.35.0";

/** 确定性伪随机（mulberry32），保证同一份 trace 可复现。 */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTrace(seed, { ops, keys, stepMax, quietEvery, burst }) {
  const r = rng(seed);
  let now = 0;
  const trace = [];
  for (let i = 0; i < ops; i++) {
    if (quietEvery > 0 && i > 0 && i % quietEvery === 0) {
      now += 20000; // 长静默：跨过任意窗口
    } else if (!burst) {
      now += Math.floor(r() * stepMax);
    }
    trace.push([now, Math.floor(r() * keys)]);
  }
  return trace;
}

function runDocker(args, input) {
  const result = spawnSync(
    "docker",
    [
      "run",
      "--rm",
      "-i",
      "-v",
      `${here}:/workspace`,
      "-w",
      "/workspace",
      IMAGE,
      ...args,
    ],
    { input, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  if (result.status !== 0) {
    throw new Error(`docker ${args.join(" ")} 失败：\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

function buildLean() {
  runDocker(["lake", "build", "extract"]);
}

function leanDecisions(window, max, trace) {
  const input = [`${window} ${max}`, ...trace.map(([now, key]) => `${now} ${key}`)].join("\n");
  const out = runDocker(["./.lake/build/bin/extract"], input);
  return out
    .trim()
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [allowed, retry] = line.trim().split(/\s+/);
      return { allowed: allowed === "true", retryAfterSeconds: Number(retry) };
    });
}

function tsDecisions(window, max, trace) {
  const limiter = new SlidingWindowRateLimiter({ windowMs: window, max });
  return trace.map(([now, key]) => {
    const result = limiter.check(`k${key}`, now);
    return { allowed: result.allowed, retryAfterSeconds: result.retryAfterSeconds };
  });
}

const CASES = [
  { name: "三 key / 5s 窗口 / max=3", seed: 12345, window: 5000, max: 3, ops: 400, keys: 3, stepMax: 1200, quietEvery: 97 },
  { name: "两 key / 1.5s 窗口 / max=10（窗口内不触发）", seed: 777, window: 1500, max: 10, ops: 400, keys: 2, stepMax: 300, quietEvery: 0 },
  { name: "四 key / 7ms 窗口 / max=1（窗口快速滑过）", seed: 2024, window: 7, max: 1, ops: 300, keys: 4, stepMax: 3, quietEvery: 41 },
  { name: "同一时刻突发 30 次（同 key）", seed: 99, window: 5000, max: 3, ops: 30, keys: 1, stepMax: 0, quietEvery: 0, burst: true },
  { name: "时间倒退（时钟抖动，t > now）", seed: 5, window: 5000, max: 2, ops: 120, keys: 2, stepMax: 40, quietEvery: 0, backwards: true },
];

function withBackwards(trace) {
  // 每 7 步把时间往回拨一点，模拟 NTP 校正/时钟抖动：TS 里 now - t 变负数。
  return trace.map(([now, key], i) => (i % 7 === 3 ? [Math.max(0, now - 2500), key] : [now, key]));
}

buildLean();

let failures = 0;
for (const testCase of CASES) {
  const raw = makeTrace(testCase.seed, testCase);
  const trace = testCase.backwards ? withBackwards(raw) : raw;
  const lean = leanDecisions(testCase.window, testCase.max, trace);
  const ts = tsDecisions(testCase.window, testCase.max, trace);

  if (lean.length !== ts.length) {
    console.log(`✖ ${testCase.name}：行数不同 Lean=${lean.length} TS=${ts.length}`);
    failures += 1;
    continue;
  }

  let firstMismatch = -1;
  for (let i = 0; i < ts.length; i += 1) {
    if (lean[i].allowed !== ts[i].allowed || lean[i].retryAfterSeconds !== ts[i].retryAfterSeconds) {
      firstMismatch = i;
      break;
    }
  }

  if (firstMismatch === -1) {
    const blocked = ts.filter((d) => !d.allowed).length;
    console.log(
      `✔ ${testCase.name}：${ts.length} 次判定逐行一致（放行 ${ts.length - blocked} / 拒绝 ${blocked}）`,
    );
  } else {
    const i = firstMismatch;
    console.log(`✖ ${testCase.name}：第 ${i} 行分歧`);
    console.log(`   trace     = ${JSON.stringify(trace.slice(Math.max(0, i - 3), i + 1))}`);
    console.log(`   lean      = ${JSON.stringify(lean[i])}`);
    console.log(`   ts(real)  = ${JSON.stringify(ts[i])}`);
    failures += 1;
  }
}

if (failures > 0) {
  console.log(`\n✖ 差分对拍失败：${failures}/${CASES.length}`);
  process.exit(1);
}
console.log(`\n✔ 差分对拍通过：${CASES.length}/${CASES.length} 组全等`);
