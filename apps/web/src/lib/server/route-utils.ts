/**
 * Route handler 输入适配：导出的处理函数既要能被 Start 的 server route 直接
 * 调用（收到完整 Request），也要保持既有测试的调用形状不变（Astro 风格的
 * `{ request }` 上下文对象）。入口归一化一次，函数体只面向 Request。
 */
export type RouteHandlerInput = Request | { request: Request };

export function toRequest(input: RouteHandlerInput): Request {
  return input instanceof Request ? input : input.request;
}
