// Lean4 跑批器：编译证明 → 检查公理依赖（无 sorry）→ 与真实 TS 实现差分对拍。
//
//   node verification/run-lean.mjs
//
// Lean 装在本机 Docker 镜像里（默认 lean4:v4.35.0，可用 LEAN_IMAGE 覆盖），
// 本机不需要 elan / lake / lean，也不往全局环境写任何东西。

import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const verificationDir = dirname(fileURLToPath(import.meta.url));
const leanDir = join(verificationDir, "lean");
const image = process.env.LEAN_IMAGE ?? "lean4:v4.35.0";

const forbiddenAxioms = ["sorryAx", "Lean.ofReduceBool", "Lean.trustCompiler"];

function docker(args, { allowFailure = false } = {}) {
  const result = spawnSync(
    "docker",
    ["run", "--rm", "-v", `${leanDir}:/workspace`, "-w", "/workspace", image, ...args],
    { encoding: "utf8", timeout: 600_000, maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) {
    throw new Error(`无法执行 docker（需要 Docker Desktop 与镜像 ${image}）：${result.error.message}`);
  }
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`docker ${args.join(" ")} 失败：\n${(result.stdout ?? "") + (result.stderr ?? "")}`);
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

let failed = 0;
const fail = (message) => {
  console.log(`✖ ${message}`);
  failed += 1;
};

// 1) 编译
try {
  const out = docker(["lake", "build"]);
  const errors = out
    .split("\n")
    .filter((line) => line.includes("error:"))
    .slice(0, 5);
  if (errors.length > 0) {
    fail(`Lean 编译失败：\n   ${errors.join("\n   ")}`);
  } else {
    console.log("✔ Lean 编译通过（BlogVerify 库 + extract 可执行文件）");
  }
} catch (error) {
  fail(error.message);
  process.exit(1);
}

// 2) 公理体检：只允许 propext / Quot.sound / Classical.choice
try {
  const out = docker(["lake", "env", "lean", "CheckAxioms.lean"]);
  const lines = out.split("\n").filter((line) => line.includes("depends on axioms"));
  const dirty = lines.filter((line) => forbiddenAxioms.some((axiom) => line.includes(axiom)));
  if (lines.length === 0) {
    fail("公理体检没有输出：CheckAxioms.lean 可能没跑起来");
  } else if (dirty.length > 0) {
    fail(`证明里存在未闭合的公理依赖：\n   ${dirty.join("\n   ")}`);
  } else {
    console.log(`✔ 公理体检：${lines.length} 条定理只用 propext / Quot.sound（无 sorryAx）`);
  }
} catch (error) {
  fail(error.message);
}

// 3) 差分对拍：Lean 模型 vs packages/core/src/rate-limit.ts
const diff = spawnSync("bun", ["run", join(leanDir, "diff.mjs")], {
  encoding: "utf8",
  timeout: 600_000,
  maxBuffer: 64 * 1024 * 1024,
});
if (diff.error) {
  fail(`无法运行 bun（差分对拍需要 bun）：${diff.error.message}`);
} else {
  const tail = `${diff.stdout ?? ""}`.trim().split("\n");
  for (const line of tail) console.log(`   ${line}`);
  if (diff.status !== 0) fail("差分对拍未通过");
}

if (failed > 0) {
  console.log(`\n✖ Lean 层未通过：${failed} 项失败`);
  process.exit(1);
}
console.log("\n✔ Lean 层全部通过：编译 + 公理体检 + 差分对拍");
