----------------------------- MODULE ChatGate_m1 -----------------------------
\* 博客访客聊天门控与 Pi 流式会话生命周期：设计级 TLA+ 模型。
\*
\* 代码对照：
\*   VisitorSends        apps/web/src/routes/api/ai/chat.ts:66-80   限流在 body 解析之前
\*                       packages/core/src/rate-limit.ts:47-67    check() 先记录后判定（被拒也计数）
\*   ValidateRejects     apps/web/src/routes/api/ai/chat.ts:82-101  校验失败返回 400，本次尝试已计数
\*   Forward             chat.ts:103-138                            组装检索上下文，配置就绪后启动流
\*                       packages/core/src/pi/visitor-chat.ts:64-73 注册在途会话并调用 Pi
\*   ClientAborts        chat.ts:122-146 + visitor-chat.ts:78-86,96-114  传递中止信号，静默结束并注销在途记录
\*   Delta/RunDone/RunFail  visitor-chat.ts:78-110                    映射增量与终止事件，只在成功时保存 turn
\*   PruneSweeps         visitor-chat.ts:111-125 + packages/core/src/visitor-chat-store.ts:64-95
\*                       TTL 清理只删除早于 cutoff 且没有在途 run 的会话
\*
\* 建模选择：
\*   粘性标志（bad429Seen / deltaAfterAbort / doneWithoutRun / prunedWhileActive）
\*   由状态推导：真实现下守卫保证它恒 FALSE；mutation 破坏守卫时置位。
\*   attempts 只保留窗口内时间戳（t + Window > now），限流语义不变。
\*   模型把一个限流 key 对应到一个会话并串行发请求；实际以 IP 限流、按 sessionId 持久化，
\*   同一会话的并发 run 由 visitor-chat.ts 的计数跟踪，不在模型里枚举。
\*
\* 与 rate-limit.ts 的纯函数部分对应关系由 lean/ 目录下的 Lean 模型逐条证明，
\* 并与真实实现做差分对拍（lean/diff.mjs）；本文件只负责并发交错。
\*
\* 模型假定 Pi 已配置，不模拟配置缺失（chat.ts:113-116 返回 503）、清理节流或进程重启。

EXTENDS Naturals, Sequences, FiniteSets, TLC

\* MaxReq  chat.ts:22  SlidingWindowRateLimiter({max: 10})
\* Window  chat.ts:22  windowMs（60_000）折算的 tick 数
\* Visitors getClientKeyFromRequest 的客户端 key 集合
\* TTL     chat.ts:118-121 + visitor-chat-store.ts:7 AGENT_SESSION_TTL_DAYS 折算的 tick 数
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

\* chat.ts:66-80 + rate-limit.ts:47-67：限流在解析之前；check() 先记录本次尝试再判定；新请求 = 新连接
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

\* chat.ts:82-101：校验失败 -> 400（本次尝试已在 VisitorSends 计入窗口）
ValidateRejects(ip) ==
  /\ phase[ip] = "validating"
  /\ phase' = [phase EXCEPT ![ip] = "idle"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "400"]
  /\ UNCHANGED <<now, attempts, runActive, clientGone, lastTurn, pruned,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:103-138 + visitor-chat.ts:64-73：组装提示并启动 run；lastTurn 不变 ——
\* 会话 updated_at 要等 turn 持久化（RunDone）才刷新，这正是 prune 竞态的来源
Forward(ip) ==
  /\ phase[ip] = "validating"
  /\ phase' = [phase EXCEPT ![ip] = "streaming"]
  /\ runActive' = [runActive EXCEPT ![ip] = TRUE]
  /\ UNCHANGED <<now, attempts, clientGone, lastTurn, pruned, lastEvent,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:139-140 + visitor-chat.ts:78-84：delta 只在 run 在途且访客连接存活时到达该访客
Delta(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ ~clientGone[ip]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "delta"]
  /\ deltaAfterAbort' = [deltaAfterAbort EXCEPT ![ip] = deltaAfterAbort[ip] \/ clientGone[ip]]
  /\ UNCHANGED <<now, attempts, phase, runActive, clientGone, lastTurn, pruned,
                 bad429Seen, doneWithoutRun, prunedWhileActive>>

\* visitor-chat.ts:89-100 + visitor-chat-store.ts:31-49：run 完成；turn 持久化 -> updated_at 刷新
RunDone(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ phase' = [phase EXCEPT ![ip] = "replied"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "completed"]
  /\ lastTurn' = [lastTurn EXCEPT ![ip] = now]
  /\ doneWithoutRun' = [doneWithoutRun EXCEPT ![ip] = doneWithoutRun[ip] \/ ~runActive[ip]]
  /\ UNCHANGED <<now, attempts, clientGone, pruned, bad429Seen, deltaAfterAbort, prunedWhileActive>>

\* visitor-chat.ts:85-110：非中止失败 -> run.failed 事件
RunFail(ip) ==
  /\ phase[ip] = "streaming"
  /\ runActive[ip]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ phase' = [phase EXCEPT ![ip] = "failedSeen"]
  /\ lastEvent' = [lastEvent EXCEPT ![ip] = "failed"]
  /\ UNCHANGED <<now, attempts, clientGone, lastTurn, pruned,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* chat.ts:122-146 + visitor-chat.ts:78-86,96-114：访客断连 -> 中止流并注销在途记录；
\* 请求结束，回到可重发状态，之后不再有任何回复事件
ClientAborts(ip) ==
  /\ phase[ip] \in {"validating", "streaming"}
  /\ phase' = [phase EXCEPT ![ip] = "idle"]
  /\ runActive' = [runActive EXCEPT ![ip] = FALSE]
  /\ clientGone' = [clientGone EXCEPT ![ip] = TRUE]
  /\ UNCHANGED <<now, attempts, lastTurn, pruned, lastEvent,
                 bad429Seen, deltaAfterAbort, doneWithoutRun, prunedWhileActive>>

\* visitor-chat.ts:111-125 + visitor-chat-store.ts:64-95：只删 lastTurn 早于 cutoff 且无在途 run 的会话；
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
