/-
  把模型跑起来：读标准输入里的操作序列，输出模型的判定。
  供 diff.mjs 与真实 TS 实现逐行对拍。

  输入：
    第一行为 "window max"
    之后每行 "now key"
  输出：每行 "allowed retryAfterSeconds"（Bool 打印为 true/false）
-/
import BlogVerify.RateLimit

open BlogVerify

structure Config where
  window : Nat
  max : Nat

def trim (s : String) : String := s.trimAscii.toString

def parseNat (s : String) : Option Nat := (trim s).toNat?

def parseConfig (line : String) : Option Config :=
  match line.splitOn " " with
  | [w, m] =>
    match parseNat w, parseNat m with
    | some window, some max => some { window, max }
    | _, _ => none
  | _ => none

def main : IO Unit := do
  let input ← (← IO.getStdin).readToEnd
  let lines := (input.splitOn "\n").map trim |>.filter (fun l => !l.isEmpty)
  match lines with
  | [] => IO.println "empty input"
  | header :: ops =>
    match parseConfig header with
    | none => IO.println "bad config header"
    | some cfg =>
      let mut st : State Nat :=
        { window := cfg.window, max := cfg.max, clock := 0, buckets := fun _ => [] }
      let mut out : Array String := #[]
      for line in ops do
        match line.splitOn " " with
        | [ns, ks] =>
          match parseNat ns, parseNat ks with
          | some now, some key =>
            let (st', o) := check st key now
            st := st'
            out := out.push s!"{o.allowed} {o.retryAfterSeconds}"
          | _, _ => pure ()
        | _ => pure ()
      IO.println (String.intercalate "\n" out.toList)
