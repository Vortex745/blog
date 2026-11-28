# verification —— 形式化验证

两层互补的检查，覆盖访客聊天链路上"单测很难穷尽"的部分：

| 层 | 工具 | 管什么 | 入口 |
| --- | --- | --- | --- |
| 并发交错 | TLA+ / TLC | 限流、校验、断连、Pi 流式会话与 TTL 清理在**所有交错**下的 4 条规则 | `node verification/run-tlc.mjs --mutations` |
| 纯函数语义 | Lean 4 | `SlidingWindowRateLimiter.check()` 的判定边界、内存上界、跨 key 隔离、静默解封 | `node verification/run-lean.mjs` |

单测（`bun run test`）覆盖的是代表性路径；这两层补的是"所有交错"与"所有输入"。

## 前置

- Java ≥ 17（跑 TLC）。`tla2tools.jar`（TLC 1.8.0）已随仓库放在本目录。
- Docker（跑 Lean）。镜像默认 `lean4:v4.35.0`，可用 `LEAN_IMAGE` 覆盖；**本机不需要装 Lean**。
- bun（差分对拍要直接 import TS 源码）。

## 一、TLA+ / TLC：聊天门控与 Pi 流式会话

模型 `ChatGate.tla`，配置 `ChatGate.cfg`（MaxReq=3、Window=4 tick、TTL=4 tick、TimeBound=6、单访客）。

四条规则（每条都能被一个 mutation 打红）：

1. `BlockedOnlyAtLimit` —— 窗口没满时绝不 429。
2. `NoDeltaAfterAbort` —— 访客断开后不再收到任何 delta。
3. `RepliesHaveRun` —— completed/failed 只出现在 run 真正启动之后。
4. `PruneSpareActive` —— TTL 清理不碰在途会话。

```sh
node verification/run-tlc.mjs               # 只跑基线
node verification/run-tlc.mjs --mutations   # 基线 + 4 个变异体（验证检查本身是活的）
```

期望输出（2026-11 实测）：

```
✔ ChatGate 基线：无错（53074 distinct / 126504 generated，1.6s）
✔ m1 熔断：BlockedOnlyAtLimit 被打红（1.2s）
✔ m2 熔断：NoDeltaAfterAbort 被打红（1.2s）
✔ m3 熔断：RepliesHaveRun 被打红（1.1s）
✔ m4 熔断：PruneSpareActive 被打红（1.4s）
```

变体由 `mutations/gen.cjs` 从基线文本生成（改一处守卫），日志落 `verification/out/tlc-*.log`。
**若某个变异体不再打红，说明检查失效**，先修 spec 再谈通过。

手工复现基线：

```sh
cd verification && java -XX:+UseParallelGC -cp tla2tools.jar tlc2.TLC -config ChatGate.cfg -workers 8 ChatGate.tla
```

覆盖与同步点：

- `apps/web/src/routes/api/ai/chat.ts`：66–80 限流先于解析，82–101 校验，103–146 组装检索提示、启动 SSE 并传递中止信号。
- `packages/core/src/rate-limit.ts`：47–67 先记录再判定。
- `packages/core/src/pi/visitor-chat.ts`：64–110 跟踪在途会话，调用 Pi，将增量和终止事件映射到 SSE；111–125 注销已结束的 run 后触发 TTL 检查。
- `packages/core/src/visitor-chat-store.ts`：31–49 在写入完整轮次时更新会话时间，64–95 清理过期会话并排除在途会话。

这些文件的行为改动后先跑本检查。模型与代码不符时更新建模，不要放宽规则。

诚实边界：

- 模型只检查单访客，把限流 key 和会话一一对应并串行发请求；代码按 IP 限流、按 sessionId 持久化，并用在途计数支持同一会话的并发 run。
- 不建模 blog 容器重启（limiter 是进程内存态，重启即清零）。
- 模型假定 Pi 已配置，不覆盖缺少配置时的 503。TTL 只抽象删除条件，不建模 7 天默认值、`0` 禁用或每小时最多清理一次的触发节流。

## 二、Lean 4：限流器的纯函数语义

目录 `lean/`，Lake 工程 `blog_verify`，只依赖 Lean 自带库（不拉 mathlib）。

模型 `lean/BlogVerify/RateLimit.lean` 逐行对应 `packages/core/src/rate-limit.ts`：
`freshList` = 窗口过滤、`check` = 先记录后判定 + 被拒时裁剪到最新 `max` 条、`retrySeconds` = `max(1, ceil(ms/1000))`。

已证明（全部 `#print axioms` 只依赖 `propext` / `Quot.sound`，无 `sorryAx`）：

| 定理 | 人话 |
| --- | --- |
| `allowed_iff` | 放行 ⟺ 窗口内此前的尝试次数 < max |
| `blocked_pre_ge_max` | 被拒 ⟹ 窗口里已经攒满 max 次，不存在提前拒人 |
| `check_bucket_length_le` | 任何一次 check 之后，该 key 的记录长度 ≤ max（内存有界） |
| `check_other_key` | 对 key a 的 check 不改动 key b 的记录 |
| `retry_ge_one_of_blocked` | 被拒时 retryAfterSeconds ≥ 1 |
| `retry_eq_zero_of_allowed` | 放行时 retryAfterSeconds = 0 |
| `quiet_allows` | 静默满一个窗口后，下一次请求必然放行 |
| `drop_length_le_max` | 裁剪到"最新 m 条"后长度 ≤ m（辅助引理） |

```sh
node verification/run-lean.mjs
```

三步全跑：`lake build` → 公理体检（`CheckAxioms.lean`，出现 `sorryAx` 即失败）→ 差分对拍。

### 差分对拍（模型 vs 真实现）

`lean/diff.mjs` 用确定性随机生成 5 组操作序列（多 key、突发同刻、极短窗口、长静默、时钟倒退），
把同一份序列分别喂给 Lean 编译出的 `extract`（在 Docker 里）和真实的 `SlidingWindowRateLimiter`，
逐行比对 `allowed` 与 `retryAfterSeconds`。2026-11 实测 **1250 次判定全等**（含 4 类边界）。

这一步是"模型没跑偏"的证据：定理证明的是模型的性质，对拍证明模型的性质就是代码的性质。

## 覆盖不到的地方

- 跨进程/多实例：limiter 是单进程内存态，多副本部署时每副本各算各的。
- Pi SDK 内部与提供方协议不建模。这里检查博客对增量、终止事件和在途会话的处理。
- 网络层（反向代理超时与缓冲、断连信号的实际传播）：模型假设中止信号能到达博客进程。
- 前端：聊天面板的流式渲染/错误态由 `verify-blog` 技能的浏览器配方覆盖，不在本目录。

## 相关技能

`.zcode/skills/verify-chat-gate/SKILL.md` 是这份 TLA 检查的操作手册（规则白话、读结果、变异测试）；
`.zcode/skills/verify-blog/features/chat.md` 覆盖浏览器侧的同一条链路。
