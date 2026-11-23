----------------------------- MODULE ChatGate_m1 -----------------------------
\* 博客访客聊天门控 + bridge 运行生命周期 —— 设计级 TLA+ 模型。
\*
\* 代码对照（每个动作 = 代码里一个不可分的步骤）：
\*   VisitorSends      apps/web/src/routes/api/ai/chat.ts:51-61   限流在 body 解析之前
\*                     packages/core/src/rate-limit.ts:47-67      check() 先记录后判定（被拒也计数）
\*   ValidateRejects   apps/web/src/routes/api/ai/chat.ts:63-81   校验失败返回 400，本次尝试已计数
\*   Forward           apps/web/src/routes/api/ai/chat.ts:85-103  组装检索上下文后 fetch bridge，
\*                     AbortSignal.any([请求信号, 300s 超时]) 把访客断连传下去
\*   ClientAborts      chat.ts:102 + agent/bridge.py:250-252      访客断连 -> fetch abort -> finally run.aclose()
\*   Delta/RunDone/RunFail  agent/bridge.py:229-249              事件逐个经 SSE 透传
\*   PruneSweeps       agent/bridge.py:128-156                   TTL 清理只删 updated_at 早于 cutoff 的会话
\*
\* 建模选择：
\*   粘性标志（bad429Seen / deltaAfterAbort / doneWithoutRun / prunedWhileActive）
\*   由状态推导：真实现下守卫保证它恒 FALSE；mutation 破坏守卫时置位。
\*   attempts 只保留窗口内时间戳（t + Window > now），限流语义不变。
\*   一个 IP 恰好一个会话（session_key = "visitor:"+UUID，chat.ts:100）。
\*
\* 与 rate-limit.ts 的纯函数部分对应关系由 lean/ 目录下的 Lean 模型逐条证明，
\* 并与真实实现做差分对拍（lean/diff.mjs）；本文件只负责并发交错。
\*
\* 诚实边界：单 run 时长 << TTL（生产 7 天）；bridge token/实例启动后不变（/reload 已删）；
\* limiter 为进程内存态，blog 容器重启清零计数（模型无重启动作）。

EXTENDS Naturals, Sequences, FiniteSets, TLC

\* MaxReq  chat.ts:17  SlidingWindowRateLimiter({max: 10})
\* Window  chat.ts:17  windowMs（60_000）折算的 tick 数
\* Visitors getClientKeyFromRequest 的客户端 key 集合
\* TTL     bridge.py:29,58-63 AGENT_SESSION_TTL_DAYS 折算的 tick 数
\* TimeBound 状态约束：now <= TimeBound
CONSTANTS MaxReq, Window, Visitors, TTL, TimeBound

VARIABLES now, attempts, phase, runActive, clientGone, lastTurn, pruned,
     lastEvent, bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive

Sess == Visitors          \* IP 与会话 1:1：session ip 即会话 ip

PhaseOk == {"idle", "validating", "streaming", "replied", "failedSeen"}
EvOk == {"none", "429", "400", "delta", "completed", "failed"}

TypeOK ==
  /\ now \in Nat
  /\ attempts \in [Visitors -> Seq(Nat)]
  /\ phase \in [Visitors -> PhaseOk]
  /\ runActive \in [Visitors -> BOOLEAN]
  /\ clientGone \in [Visitors -> BOOLEAN]
  /\ lastTurn \in [Sess -> Nat]
  /\ pruned \subseteq Sess
  /\ lastEvent \in [Visitors -> EvOk]
  /\ bad429Seen \in [Visitors -> BOOLEAN]
  /\ deltaAfterAbort \in [Visitors -> BOOLEAN]
  /\ doneWithoutRun \in [Visitors -> BOOLEAN]
  /\ prunedWhileActive \in [Visitors -> BOOLEAN]

\* rate-limit.ts:47-51 滑动窗口：本次尝试之前，(now-Window, now] 内的尝试次数（按位置计，同 tick 多次都算）
WinCount(ip) == Cardinality({i \in DOMAIN attempts[ip] : attempts[ip][i] + Window > now})

Init ==
  /\ now = 0
  /\ attempts = [ip \in Visitors |-> <<>>]
  /\ phase = [ip \in Visitors |-> "idle"]
  /\ runActive = [ip \in Visitors |-> FALSE]
  /\ clientGone = [ip \in Visitors |-> FALSE]
  /\ lastTurn = [s \in Sess |-> 0]
  /\ pruned = {}
  /\ lastEvent = [ip \in Visitors |-> "none"]
  /\ bad429Seen = [ip \in Visitors |-> FALSE]
  /\ deltaAfterAbort = [ip \in Visitors |-> FALSE]
  /\ doneWithoutRun = [ip \in Visitors |-> FALSE]
  /\ prunedWhileActive = [ip \in Visitors |-> FALSE]

\* chat.ts:51-61 + rate-limit.ts:47-67：限流在解析之前；check() 先记录本次尝试再判定；新请求 = 新连接
VisitorSends(ip) ==
  /\ phase[ip] \in {"idle", "replied", "failedSeen"}
  /\ LET pre == WinCount(ip)
         ok == pre < MaxReq - 1
     IN
       /\ attempts' = [attempts EXCEPT
            ![ip] = Append(SelectSeq(attempts[ip], LAMBDA t: t + Window > now), now)]
       /\ clientGone' = [clientGone EXCEPT ![ip] = FALSE]
       /\ IF ok
            THEN /\ phase' = [phase EXCEPT ![ip] = "validating"]
                 /\ lastEvent' = [lastEvent EXCEPT ![ip] = "none"]
                 /\ bad429Seen' = bad429Seen
            ELSE /\ phase' = phase
                 /\ lastEvent' = [lastEvent EXCEPT ![ip] = "429"]
                 /\ bad429Seen' = [bad429Seen EXCEPT ![ip] = bad429Seen[ip] \/ pre < MaxReq]
       /\ UNCHANGED <<now, runActive, lastTurn, pruned, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:63-81：校验失败 -> 400（本次尝试已在 VisitorSends 计入窗口）
ValidateRejects(ip) ==
  /\ phase[ip] = "validating"
  /\ phase' = [phase EXCEPT ![ip] = "idle"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "400"]
  /\ UNCHANGED <<now, attempts, runActive, clientGone, lastTurn, pruned,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:85-103 + bridge.py:211-228：转发并启动 run；lastTurn 不变 ——
\* 会话 updated_at 要等 turn 持久化（RunDone）才刷新，这正是 prune 竞态的来源
Forward(ip) ==
  /\ phase[ip] = "validating"
  /\ phase' = [phase EXCEPT ![ip] = "streaming"]
  /\ runActive' = [runActive EXCEPT ![ip] = TRUE]
  /\ UNCHANGED <<now, attempts, clientGone, lastTurn, pruned, lastEvent,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* bridge.py:229-232：delta 只在 run 在途且访客连接存活时到达该访客
Delta(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ ~clientGone[ip]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "delta"]
  /\ deltaAfterAbort' = [deltaAfterAbort EXCEPT ![ip] = deltaAfterAbort[ip] \/ clientGone[ip]]
  /\ UNCHANGED <<now, attempts, phase, runActive, clientGone, lastTurn, pruned,
                 bad429Seen, doneWithoutRun, prunedWhileActive>>

\* bridge.py:233-242：run 完成；turn 持久化 -> updated_at 刷新
RunDone(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ phase' = [phase EXCEPT ![ip] = "replied"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "completed"]
  /\ lastTurn' = [lastTurn EXCEPT ![ip] = now]
  /\ doneWithoutRun' = [doneWithoutRun EXCEPT ![ip] = doneWithoutRun[ip] \/ ~runActive[ip]]
  /\ UNCHANGED <<now, attempts, clientGone, pruned, bad429Seen, deltaAfterAbort, prunedWhileActive>>

\* bridge.py:243-249：run 失败 -> run.failed 事件
RunFail(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ phase' = [phase EXCEPT ![ip] = "failedSeen"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "failed"]
  /\ UNCHANGED <<now, attempts, clientGone, lastTurn, pruned,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:102 + bridge.py:250-252：访客断连 -> fetch abort -> run 取消；
\* 请求结束，回到可重发状态，之后不再有任何回复事件
ClientAborts(ip) ==
  /\ phase[ip] \in {"validating", "streaming"}
  /\ phase' = [phase EXCEPT ![ip] = "idle"]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ clientGone' = [clientGone EXCEPT ![ip] = TRUE]
  /\ UNCHANGED <<now, attempts, lastTurn, pruned, lastEvent,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* bridge.py:128-156 TTL worker：只删 lastTurn 早于 cutoff 且无在途 run 的会话；
\* updated_at 在整个流式期间停留在上一个完成的 turn —— 竞态窗口即在此
PruneSweeps(s) ==
  /\ s \notin pruned
  /\ lastTurn[s] + TTL < now
  /\ ~runActive[s]
  /\ phase[s] # "streaming"
  /\ pruned' = pruned \union {s}
  /\ prunedWhileActive' = [prunedWhileActive EXCEPT ![s] = prunedWhileActive[s] \/ runActive[s]]
  /\ UNCHANGED <<now, attempts, phase, runActive, clientGone, lastTurn,
                 lastEvent, bad429Seen, deltaAfterAbort, doneWithoutRun>>

Tick == /\ now' = now + 1
        /\ UNCHANGED <<attempts, phase, runActive, clientGone, lastTurn, pruned,
                       lastEvent, bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

Next ==
  \/ \E ip \in Visitors :
       \/ VisitorSends(ip) \/ ValidateRejects(ip) \/ Forward(ip) \/ Delta(ip)
       \/ RunDone(ip) \/ RunFail(ip) \/ ClientAborts(ip)
  \/ \E s \in Sess : PruneSweeps(s)
  \/ Tick

vars == <<now, attempts, phase, runActive, clientGone, lastTurn, pruned,
     lastEvent, bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

Spec == Init /\ [][Next]_vars

TimeBoundC == now <= TimeBound

\* 状态约束：限流窗口内的尝试序列有界（被限流的垃圾请求也会计数，模型封顶防爆）
AttsBound == \A ip \in Visitors : Cardinality(DOMAIN attempts[ip]) <= 8

\* 规则 1「429 只该在打满时出现」：访客看到 429，当且仅当窗口在此之前已满 MaxReq 次。
BlockedOnlyAtLimit == \A ip \in Visitors : ~bad429Seen[ip]

\* 规则 2「断连即静默」：访客关掉页面后，不会再收到任何流式增量。
NoDeltaAfterAbort == \A ip \in Visitors : ~deltaAfterAbort[ip]

\* 规则 3「回复必有在途 run」：completed/failed 事件只在 run 真正启动过之后出现。
RepliesHaveRun == \A ip \in Visitors : ~doneWithoutRun[ip]

\* 规则 4「清理不碰在途会话」：TTL 清理从不删除还有在途 run 的会话。
PruneSpareActive == \A s \in Sess : ~prunedWhileActive[s]

=============================================================================
