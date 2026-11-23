/-
  `SlidingWindowRateLimiter` 的 Lean 模型与证明。
  对应实现：packages/core/src/rate-limit.ts（check / count）。

  这里只建模 `check()` 的纯函数部分，时间以整数 tick 传入（TS 里是毫秒）。
  周期性 sweep 不参与建模：它只删除已经落在窗口外的条目，`freshList` 本来也会滤掉它们，
  这一点由 `verification/lean/diff.mjs` 用真实实现做差分对拍兜底。
-/

namespace BlogVerify

variable {Key : Type}

/-- 限流器状态：窗口宽度、上限、已见最大时刻、每个 key 记录的尝试时刻。 -/
structure State (Key : Type) where
  window : Nat
  max : Nat
  clock : Nat
  buckets : Key → List Nat

/-- 窗口内仍有效的记录：TS `filter(ts => now - ts < windowMs)`。
Nat 减法截断在 0，与 JS 里「未来时间戳得到负数」一样视为仍在窗口内。 -/
def freshList (s : State Key) (k : Key) (now : Nat) : List Nat :=
  (s.buckets k).filter (fun t => decide (now - t < s.window))

/-- 只改一个 key 的记录。 -/
def setBucket [DecidableEq Key] (f : Key → List Nat) (k : Key) (v : List Nat) : Key → List Nat :=
  fun x => if x = k then v else f x

/-- TS `Math.max(1, Math.ceil(ms / 1000))`。 -/
def retrySeconds (ms : Nat) : Nat := max 1 ((ms + 999) / 1000)

structure Outcome where
  allowed : Bool
  retryAfterSeconds : Nat

/-- `check()`：先记录本次尝试，再判定；被拒时只保留最新的 `max` 条。 -/
def check [DecidableEq Key] (s : State Key) (k : Key) (now : Nat) : State Key × Outcome :=
  let pre := freshList s k now
  let fresh := pre ++ [now]
  if fresh.length > s.max then
    let oldest := fresh.headD now
    let retry := retrySeconds (oldest + s.window - now)
    let kept := fresh.drop (fresh.length - s.max)
    ( { s with
        clock := max s.clock now
        buckets := setBucket s.buckets k kept },
      { allowed := false, retryAfterSeconds := retry } )
  else
    ( { s with
        clock := max s.clock now
        buckets := setBucket s.buckets k fresh },
      { allowed := true, retryAfterSeconds := 0 } )

/-! ### 基础引理 -/

theorem mem_freshList {s : State Key} {k : Key} {now t : Nat} :
    t ∈ freshList s k now ↔ t ∈ s.buckets k ∧ now - t < s.window := by
  simp [freshList]

theorem freshList_length_le (s : State Key) (k : Key) (now : Nat) :
    (freshList s k now).length ≤ (s.buckets k).length :=
  List.length_filter_le _ _

theorem setBucket_same [DecidableEq Key] (f : Key → List Nat) (k : Key) (v : List Nat) :
    setBucket f k v k = v := by
  simp [setBucket]

theorem setBucket_ne [DecidableEq Key] (f : Key → List Nat) {a b : Key} (v : List Nat)
    (h : b ≠ a) : setBucket f a v b = f b := by
  simp [setBucket, h]

theorem filter_false_eq_nil (l : List Nat) (p : Nat → Bool) (h : ∀ x ∈ l, p x = false) :
    l.filter p = [] := by
  induction l with
  | nil => rfl
  | cons x xs ih =>
    have hx : p x = false := h x (by simp)
    have hxs : ∀ y ∈ xs, p y = false := fun y hy => h y (by simp [hy])
    simp [List.filter_cons, hx, ih hxs]

/-- 裁到「最新 `m` 条」之后的长度不会超过 `m`。 -/
theorem drop_length_le_max (l : List Nat) (m : Nat) : (l.drop (l.length - m)).length ≤ m := by
  rw [List.length_drop]
  by_cases h : l.length ≤ m
  · have hz : l.length - m = 0 := Nat.sub_eq_zero_of_le h
    rw [hz, Nat.sub_zero]
    exact h
  · have hm : m ≤ l.length := Nat.le_of_not_le h
    rw [Nat.sub_sub_self hm]
    exact Nat.le_refl m

/-! ### 规则 1：只有打满才拒 -/

/-- 允许，当且仅当窗口内此前记录的尝试次数还没到上限。 -/
theorem allowed_iff (s : State Key) [DecidableEq Key] (k : Key) (now : Nat) :
    (check s k now).2.allowed = true ↔ (freshList s k now).length < s.max := by
  by_cases hblock : s.max < (freshList s k now).length + 1
  · have hnot : ¬ ((freshList s k now).length < s.max) := by omega
    simp [check, hblock, hnot]
  · have hyes : (freshList s k now).length < s.max := by omega
    simp [check, hblock, hyes]

/-- 被拒时，窗口里确实已经攒了至少 `max` 次尝试：不存在「提前拒人」。 -/
theorem blocked_pre_ge_max (s : State Key) [DecidableEq Key] (k : Key) (now : Nat)
    (h : (check s k now).2.allowed = false) : s.max ≤ (freshList s k now).length := by
  by_cases hblock : s.max < (freshList s k now).length + 1
  · simp [check, hblock] at h
    omega
  · simp [check, hblock] at h

/-! ### 规则 2：内存有界 -/

/-- 单 key 的记录长度不超过上限：被拒时裁到 `max`，放行时本来就不足 `max`。 -/
theorem check_bucket_length_le (s : State Key) [DecidableEq Key] (k : Key) (now : Nat) :
    ((check s k now).1.buckets k).length ≤ s.max := by
  have hlen : (freshList s k now ++ [now]).length = (freshList s k now).length + 1 := by simp
  by_cases hblock : s.max < (freshList s k now).length + 1
  · have hkept :
        (List.drop ((freshList s k now).length + 1 - s.max)
            (freshList s k now ++ [now])).length ≤ s.max := by
      simpa [hlen] using drop_length_le_max (freshList s k now ++ [now]) s.max
    simpa [check, hblock, setBucket_same] using hkept
  · have hfresh : (freshList s k now ++ [now]).length ≤ s.max := by omega
    simpa [check, hblock, setBucket_same] using hfresh

/-! ### 规则 3：跨 key 不串扰 -/

theorem check_other_key (s : State Key) [DecidableEq Key] {a b : Key} (now : Nat) (h : b ≠ a) :
    ((check s a now).1.buckets b) = s.buckets b := by
  have hset : ∀ v, setBucket s.buckets a v b = s.buckets b := fun v => setBucket_ne _ v h
  by_cases hblock : s.max < (freshList s a now).length + 1
  · simp [check, hblock, hset]
  · simp [check, hblock, hset]

/-! ### 规则 4：重试时长的下界 -/

/-- 被拒时重试等待时间至少 1 秒（TS 的 `Math.max(1, ...)`）。 -/
theorem retry_ge_one_of_blocked (s : State Key) [DecidableEq Key] (k : Key) (now : Nat)
    (h : (check s k now).2.allowed = false) : 1 ≤ (check s k now).2.retryAfterSeconds := by
  by_cases hblock : s.max < (freshList s k now).length + 1
  · simp [check, hblock, retrySeconds]
    exact Nat.le_max_left 1 _
  · simp [check, hblock] at h

/-- 放行时不带重试等待。 -/
theorem retry_eq_zero_of_allowed (s : State Key) [DecidableEq Key] (k : Key) (now : Nat)
    (h : (check s k now).2.allowed = true) : (check s k now).2.retryAfterSeconds = 0 := by
  by_cases hblock : s.max < (freshList s k now).length + 1
  · simp [check, hblock] at h
  · simp [check, hblock]

/-! ### 规则 5：安静一整个窗口后必然放行 -/

/-- 若该 key 的记录都不晚于 `clock`，静默 `window` 个 tick 之后，下一次请求一定放行。 -/
theorem quiet_allows (s : State Key) [DecidableEq Key] (k : Key) (dt : Nat)
    (hmax : 1 ≤ s.max)
    (hsilent : ∀ t, t ∈ s.buckets k → t ≤ s.clock)
    (hdt : s.window ≤ dt) :
    (check s k (s.clock + dt)).2.allowed = true := by
  rw [allowed_iff]
  have hempty : freshList s k (s.clock + dt) = [] := by
    apply filter_false_eq_nil
    intro t ht
    have hle : t ≤ s.clock := hsilent t ht
    have hnot : ¬ (s.clock + dt - t < s.window) := by omega
    simp [hnot]
  simp [hempty]
  omega

end BlogVerify
