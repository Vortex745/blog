// ChatGate 状态图视图：把模型状态翻译成读者语言。
// 坐标、配色由 am/statechart 渲染器负责，这里只提供词。

const label = (ip, v) => {
  const phase = v.phase[ip];
  const gone = v.clientGone[ip];
  const ev = v.lastEvent[ip];
  const pruned = (v.pruned || []).includes ? (v.pruned || []).map(Number).includes(ip) : false;
  let s;
  if (phase === "validating") s = "校验中";
  else if (phase === "streaming") s = "流式回复中";
  else if (phase === "replied") s = "已回复";
  else if (phase === "failedSeen") s = "回复失败";
  else if (gone) s = "断开后（可重发）";
  else if (ev === "429") s = "被限流（429）";
  else if (ev === "400") s = "消息未通过校验";
  else s = "空闲";
  if (pruned) s += "·会话已清理";
  return s;
};

export const state = (v) => ({
  "访客 A": label(1, v),
  "访客 B": label(2, v),
});

export const step = (action, from, to) => {
  switch (action) {
    case "VisitorSends":
      return to.phase[1] === "validating" || to.phase[2] === "validating"
        ? "你发送了一条消息"
        : "你发送了消息，但被限流（429）";
    case "ValidateRejects":
      return "消息没通过校验（400）";
    case "Forward":
      return "请求转发给 agent，run 启动";
    case "Delta":
      return null; // 同标签自环，不画；规则路径见报告
    case "RunDone":
      return "run 完成，回复收尾";
    case "RunFail":
      return "run 失败";
    case "ClientAborts":
      return "你断开了连接";
    case "PruneSweeps":
      return "TTL 清理扫过这个会话";
    case "Tick":
      return null; // 时间流逝每态都有，画出来只剩噪音
    default:
      return action;
  }
};

export const group = (v) => {
  if (v.phase[1] === "streaming" || v.phase[2] === "streaming") return "运行中";
  if (v.phase[1] === "validating" || v.phase[2] === "validating") return "处理中";
  return "空闲";
};

export const colors = {
  "运行中": "ok",
  "处理中": "info",
  "空闲": "muted",
};

export const title = "访客聊天门控与 bridge 生命周期";
