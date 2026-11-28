const fs = require("fs");
const base = fs.readFileSync("../ChatGate.tla", "utf8");

const mk = (name, edits) => {
  let s = base;
  s = s.replace("MODULE ChatGate ", "MODULE ChatGate_" + name + " ");
  for (const [from, to] of edits) {
    if (!s.includes(from)) {
      console.log("MISS: " + name + " :: " + JSON.stringify(from.slice(0, 60)));
      return;
    }
    s = s.split(from).join(to);
  }
  fs.writeFileSync("ChatGate_" + name + ".tla", s);
  console.log("OK: ChatGate_" + name + ".tla");
};

// M1 限流提前拒人：放行阈值从 MaxReq 改小 1，窗口没满就 429
mk("m1", [["ok == pre < MaxReq", "ok == pre < MaxReq - 1"]]);

// M2 断连不静默：abort 后流态滞留（run 已取消），且 Delta 丢掉 runActive 与 clientGone 守卫
mk("m2", [
  [
    "  /\\ phase[ip] = \"streaming\"\n  /\\ runActive[ip]\n  /\\ ~clientGone[ip]\n",
    "  /\\ phase[ip] = \"streaming\"\n",
  ],
  [
    "  /\\ phase' = [phase EXCEPT ![ip] = \"idle\"]\n  /\\ runActive' = [runActive EXCEPT ![ip] = FALSE]\n  /\\ clientGone' = [clientGone EXCEPT ![ip] = TRUE]",
    "  /\\ phase' = [phase EXCEPT ![ip] = \"streaming\"]\n  /\\ runActive' = [runActive EXCEPT ![ip] = FALSE]\n  /\\ clientGone' = [clientGone EXCEPT ![ip] = TRUE]",
  ],
]);

// M3 run 取消后流态滞留：ClientAborts 不复位 runActive/phase，RunDone 无 runActive 守卫
mk("m3", [
  [
    "  /\\ runActive[ip]\n  /\\ runActive' = [runActive EXCEPT ![ip] = FALSE]\n  /\\ phase' = [phase EXCEPT ![ip] = \"replied\"]",
    "  /\\ runActive' = [runActive EXCEPT ![ip] = FALSE]\n  /\\ phase' = [phase EXCEPT ![ip] = \"streaming\"]",
  ],
  [
    "  /\\ doneWithoutRun' = [doneWithoutRun EXCEPT ![ip] = doneWithoutRun[ip] \\/ ~runActive[ip]]",
    "  /\\ doneWithoutRun' = [doneWithoutRun EXCEPT ![ip] = TRUE]",
  ],
]);

// M4 清理不避让在途 run：PruneSweeps 去掉 runActive 与 streaming 守卫
mk("m4", [["  /\\ ~runActive[s]\n  /\\ phase[s] # \"streaming\"\n", ""]]);
