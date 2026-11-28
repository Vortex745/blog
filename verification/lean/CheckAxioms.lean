/-
  证明体检：每条定理只允许依赖 Lean 的三个公理
  （propext / Classical.choice / Quot.sound），出现 sorryAx 即说明有洞。
  由 run-lean.mjs 调用：lake env lean CheckAxioms.lean，输出里不允许出现 sorryAx。
-/
import BlogVerify.RateLimit

open BlogVerify

#print axioms allowed_iff
#print axioms blocked_pre_ge_max
#print axioms check_bucket_length_le
#print axioms check_other_key
#print axioms retry_ge_one_of_blocked
#print axioms retry_eq_zero_of_allowed
#print axioms quiet_allows
#print axioms drop_length_le_max
