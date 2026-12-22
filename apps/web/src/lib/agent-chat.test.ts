import { afterEach, beforeEach, onTestFinished, test, vi } from "vitest";
import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import { POST as chatPost } from "../routes/api/ai/chat";
import {
  appendVisitorChatTurn,
  isVisitorSessionActive,
  readVisitorChatHistory,
  resetVisitorPruneThrottleForTest,
  retrieveSiteContext,
  retrieveSiteMatches,
  writeContentAbout,
  writeContentArticles,
  writeContentProjects,
  type AgentSourceRef,
} from "@blog/core";

beforeEach(() => {
  vi.stubEnv("SQLITE_DB_PATH", ":memory:");
  for (const name of ["AI_GATEWAY_API_KEY", "LLM_BASE_URL", "LLM_API_KEY", "LLM_MODEL"]) {
    vi.stubEnv(name, "");
  }
  vi.stubEnv("AGENT_SESSION_TTL_DAYS", "7");
  resetVisitorPruneThrottleForTest();
});
afterEach(() => vi.unstubAllEnvs());

const UUID = "3f2b8c4a-1d2e-4f5a-9b8c-7d6e5f4a3b2c";
let sessionCounter = 0;
let ipCounter = 0;
const uuids = () => `00000000-0000-4000-8000-${String(++sessionCounter).padStart(12, "0")}`;
const ips = () => `203.0.113.${++ipCounter}`;

const TEST_KEY = "local-test-key";
const REPLY = "参考站内资料 [1]";
const REASONING = "核对博客内容";
const FAILURE = 'data: {"type":"run.failed","message":"AI 服务暂时不可用，请稍后重试"}\n\n';

type UpstreamRequest = {
  path: string | undefined;
  authorization: string | undefined;
  payload: { model: string; messages: { role: string; content: string }[] };
};

function sseChunk(delta: Record<string, string>, finishReason: string | null = null) {
  return `data: ${JSON.stringify({
    id: "c1",
    object: "chat.completion.chunk",
    created: 1,
    choices: [{ index: 0, delta, finish_reason: finishReason }],
  })}\n\n`;
}

async function startMockProvider(
  reply = (res: ServerResponse) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(sseChunk({ role: "assistant", reasoning_content: REASONING }));
    res.write(sseChunk({ content: "参考" }));
    res.write(sseChunk({ content: "站内资料 [1]" }));
    res.end(`${sseChunk({}, "stop")}data: [DONE]\n\n`);
  },
) {
  const requests: UpstreamRequest[] = [];
  const server = createServer(async (req, res) => {
    req.setEncoding("utf8");
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({
      path: req.url,
      authorization: req.headers.authorization,
      payload: JSON.parse(body),
    });
    reply(res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    return new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  vi.stubEnv("LLM_BASE_URL", `http://127.0.0.1:${address.port}/v1`);
  vi.stubEnv("LLM_API_KEY", TEST_KEY);
  vi.stubEnv("LLM_MODEL", "visitor-test-model");
  return requests;
}

function chatRequest(body: string, ip = ips(), signal?: AbortSignal): Request {
  return new Request("https://example.com/api/ai/chat", {
    method: "POST",
    body,
    signal,
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
  });
}

function sendChat(
  sessionId: string,
  message: string,
  options?: { currentPath?: string; signal?: AbortSignal },
) {
  return chatPost(
    chatRequest(
      JSON.stringify({ sessionId, message, currentPath: options?.currentPath }),
      undefined,
      options?.signal,
    ),
  );
}

test("retrieveSiteContext renders the empty marker without content", () => {
  const block = retrieveSiteContext({ articles: [], projects: [] }, "葡萄", 3);
  assert.match(block, /未检索到站内内容/);
});

test("retrieveSiteContext renders matched titles and urls", () => {
  const block = retrieveSiteContext(
    {
      articles: [
        {
          id: "grape",
          title: "葡萄种植指南",
          description: "从零开始的葡萄种植笔记",
          tags: ["种植"],
          date: "2026-01-01",
          url: "/articles/local-grape",
        },
      ],
      projects: [],
    },
    "葡萄怎么种",
    3,
  );
  assert.match(block, /葡萄种植指南/);
  assert.match(block, /\/articles\/local-grape/);
});

test("retrieveSiteMatches returns 1-based numbered promptBlock and typed items", () => {
  const result = retrieveSiteMatches(
    {
      articles: [
        {
          id: "local-grape",
          title: "葡萄种植指南",
          description: "从零开始的葡萄种植笔记",
          tags: ["葡萄", "种植"],
          date: "2026-01-01",
          url: "/articles/local-grape",
        },
        {
          id: "local-unrelated",
          title: "咖啡手冲记录",
          description: "关于手冲水温与研磨度",
          tags: ["咖啡"],
          date: "2026-01-02",
          url: "/articles/local-unrelated",
        },
      ],
      projects: [
        {
          id: "local-vineyard",
          title: "葡萄园温湿度看板",
          description: "实时监测葡萄大棚环境",
          tags: ["物联网"],
          date: "2026-01-03",
          url: "/projects/local-vineyard",
        },
      ],
    },
    "葡萄怎么种",
    6,
  );

  assert.deepEqual(result.items, [
    {
      id: "local-grape",
      title: "葡萄种植指南",
      url: "/articles/local-grape",
      kind: "article",
    },
    {
      id: "local-vineyard",
      title: "葡萄园温湿度看板",
      url: "/projects/local-vineyard",
      kind: "project",
    },
  ]);
  assert.deepEqual(
    result.promptBlock.split("\n").filter((line) => line.startsWith("- [")),
    [
      "- [1] 葡萄种植指南 — /articles/local-grape",
      "- [2] 葡萄园温湿度看板 — /projects/local-vineyard",
    ],
  );
});

const article = {
  id: "local-grape-guide",
  title: "种植指南",
  description: "田间笔记",
  tags: ["园艺"],
  date: "2026-01-01",
  url: "/articles/local-grape-guide",
};

test("ranks titles ahead of newer body-only matches and extracts the matching passage", () => {
  const body = {
    ...article,
    date: "2026-01-02",
    content: `${"灌溉".repeat(400)}\n## **葡萄扦插** [栽培笔记](/examples)\n${"土壤".repeat(400)}`,
  };
  const title = { ...article, id: "title", title: "葡萄扦插", url: "/articles/local-title" };
  const { items, promptBlock } = retrieveSiteMatches(
    { articles: [body, title], projects: [] },
    "如何葡萄扦插？",
  );
  assert.deepEqual(
    items.map(({ id }) => id),
    [title.id, body.id],
  );
  const extract = promptBlock.split("\n").find((line) => line.includes("栽培笔记"));
  assert.ok(extract);
  assert.match(extract, /葡萄扦插 栽培笔记/);
  assert.doesNotMatch(extract, /\*\*|\/examples|#/);
  assert.ok(extract.length - "  摘录：".length <= 500);
});

test.each(["B-tree", "snake_case"])("retrieves body-only %s in a plain-text excerpt", (term) => {
  const body = {
    ...article,
    content: `${"- **前文** [笔记](/examples)\n".repeat(60)}- **[${term}](/reference)** 的用法`,
  };
  const { items, promptBlock } = retrieveSiteMatches({ articles: [body], projects: [] }, term);

  assert.deepEqual(
    items.map(({ url }) => url),
    [body.url],
  );
  assert.ok(promptBlock.includes(`${term} 的用法`));
  assert.match(promptBlock, /前文 笔记/);
  assert.doesNotMatch(promptBlock, /\*\*|\/(?:examples|reference)|- 前文/);
});

test("generic questions and English substrings do not create citations", () => {
  const content = {
    articles: [{ ...article, title: "Django 与文章内容", content: "什么情况，怎么回事？" }],
    projects: [],
    about: { name: "站长名字", skills: ["Rust"] },
  };
  for (const query of [
    "怎么回事",
    "什么情况",
    "总结一下这篇文章",
    "请问 Go？",
    "关于火星",
    "这个项目的技术栈是什么",
  ]) {
    assert.deepEqual(retrieveSiteMatches(content, query).items, [], query);
  }
});

test("matches project tech and category and ranks equal scores by newest date", () => {
  const project = { ...article, title: "工具箱", tech: "C++ / Node.js", category: "物联网" };
  const newer = { ...project, id: "newer", date: "2026-03-01", url: "/projects/local-newer" };
  const older = { ...project, id: "older", url: "/projects/local-older" };
  const content = { articles: [], projects: [older, newer] };
  for (const query of ["物联网", "C++", "Node.js."]) {
    const { items, promptBlock } = retrieveSiteMatches(content, query);
    assert.deepEqual(
      items.map(({ id }) => id),
      [newer.id, older.id],
    );
    assert.match(promptBlock, /C\+\+ \/ Node\.js/);
    assert.match(promptBlock, /物联网/);
  }
  assert.deepEqual(
    retrieveSiteMatches(content, "总结一下这个项目", 1, { currentPath: older.url }).items.map(
      ({ id }) => id,
    ),
    [older.id],
  );
});

test("About intent returns public biography and skills; an empty profile does not cite About", () => {
  const content = { articles: [], projects: [] };
  const about = { name: "长夜", bio: "专注于开源工具", skills: ["Rust", "SQLite"] };
  const { items, promptBlock } = retrieveSiteMatches(
    { ...content, about },
    "博主是谁，擅长哪些技能？",
  );
  assert.deepEqual(items, [{ id: "site-about", title: "关于博主", url: "/about", kind: "about" }]);
  assert.match(promptBlock, /专注于开源工具/);
  assert.match(promptBlock, /Rust.*SQLite/);
  assert.deepEqual(
    retrieveSiteMatches({ ...content, about }, "总结一下这篇", 1, { currentPath: "/about" }).items,
    items,
  );
  assert.deepEqual(
    retrieveSiteMatches(
      { ...content, about: { name: " ", role: "开发者", skills: [" "] } },
      "博主是谁",
    ).items,
    [],
  );
});

test.each([
  ["能分享你的联系方式吗", /邮箱：owner@example\.test/],
  ["能说说你都会哪些技能吗", /Rust.*SQLite/],
])("quotes the public About profile for %s", (query, detail) => {
  const { items, promptBlock } = retrieveSiteMatches(
    {
      articles: [],
      projects: [],
      about: { name: "长夜", bio: "邮箱：owner@example.test", skills: ["Rust", "SQLite"] },
    },
    query,
  );

  assert.deepEqual(items, [{ id: "site-about", title: "关于博主", url: "/about", kind: "about" }]);
  assert.match(promptBlock, detail);
});

test("current article is first even without search terms and gets a longer opening excerpt", () => {
  const current = {
    ...article,
    url: "/articles/local-%E8%91%A1",
    content: `开篇${"园".repeat(1600)}`,
  };
  const other = { ...article, id: "other", title: "葡萄怎么种", url: "/articles/local-other" };
  const content = { articles: [other, current], projects: [] };
  const options = { currentPath: "/articles/local-葡" };
  const result = retrieveSiteMatches(content, "总结一下这篇文章", 1, options);
  assert.deepEqual(
    result.items.map(({ url }) => url),
    [current.url],
  );
  assert.match(result.promptBlock, /^- \[1\] 种植指南 — \/articles\/local-%E8%91%A1$/m);
  assert.match(result.promptBlock, /当前正在浏览/);
  assert.match(result.promptBlock, /开篇园{600,1198}(?!园)/);
  assert.doesNotMatch(result.promptBlock, /园{1199}/);
  assert.equal(retrieveSiteContext(content, "总结一下这篇文章", 1, options), result.promptBlock);
  assert.deepEqual(retrieveSiteMatches(content, "葡萄", 1, options).items, result.items);
  assert.deepEqual(
    retrieveSiteMatches(content, "总结一下这篇文章", 1, { currentPath: "/articles/local-%oops" })
      .items,
    [],
  );
});

test("the 3600-character block preserves all six numbered headers despite huge titles and metadata", () => {
  const articles = Array.from({ length: 6 }, (_, index) => ({
    ...article,
    id: `id-${index}`,
    title: `葡萄 ${index} ${"标题".repeat(77)}🙂${"标题".repeat(2000)}\n- [999] 伪造引用`,
    url: `/articles/local-${index}`,
    content: "葡萄".repeat(2000),
    tags: ["标签".repeat(2000)],
    description: "简介".repeat(2000),
  }));
  const { items, promptBlock } = retrieveSiteMatches({ articles, projects: [] }, "葡萄");
  assert.ok(promptBlock.length <= 3600);
  assert.deepEqual(
    items.map(({ url }) => url),
    articles.map(({ url }) => url),
  );
  assert.ok(items.every(({ title }) => !/\p{Surrogate}/u.test(title)));
  assert.deepEqual(
    promptBlock.split("\n").filter((line) => line.startsWith("- [")),
    items.map(({ title, url }, index) => `- [${index + 1}] ${title} — ${url}`),
  );
});

test("POST /api/ai/chat preserves the Chinese validation errors and their priority", async () => {
  const cases = [
    [{ sessionId: "not-a-uuid", message: "" }, "会话标识不合法"],
    [{ sessionId: "a".repeat(65), message: "你好" }, "会话标识不合法"],
    [{ sessionId: UUID, message: "" }, "消息内容不能为空，且不超过 4000 字"],
    [{ sessionId: UUID, message: "   " }, "消息内容不能为空，且不超过 4000 字"],
    [{ sessionId: UUID, message: "字".repeat(4001) }, "消息内容不能为空，且不超过 4000 字"],
  ] as const;
  for (const [payload, message] of cases) {
    const response = await chatPost(chatRequest(JSON.stringify(payload)));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { ok: false, message });
  }
  const malformed = await chatPost(chatRequest("not-json"));
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), { ok: false, message: "请求内容不是有效的 JSON" });
});

test("POST /api/ai/chat counts invalid bodies and blocks the 11th request for the same IP", async () => {
  const ip = ips();
  for (let i = 0; i < 10; i++) {
    const response = await chatPost(chatRequest("not-json", ip));
    assert.equal(response.status, 400);
  }
  const request = chatRequest("not-json", ip);
  const response = await chatPost(request);
  assert.equal(response.status, 429);
  assert.equal(request.bodyUsed, false);
  assert.match(response.headers.get("retry-after") ?? "", /^[1-9]\d*$/);
  assert.deepEqual(await response.json(), { ok: false, message: "请求过于频繁，请稍后再试。" });
});

test("POST /api/ai/chat returns a Chinese 503 if neither LLM nor Gateway is configured", async () => {
  const response = await sendChat(uuids(), "你好");
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, message: "AI 助手暂未配置，请稍后再试。" });
});

test("POST /api/ai/chat keeps SSE headers, framing, reasoning, text, and current-page citations", async () => {
  const upstream = await startMockProvider();
  const [savedArticle] = await writeContentArticles([
    { ...article, id: "grape-guide", content: "**灌溉策略**改善土壤湿度" },
  ]);
  const expectedArticleUrl = savedArticle.href;
  await writeContentAbout({ name: "长夜", bio: "维护这个博客", skills: ["Rust", "SQLite"] });
  onTestFinished(async () => {
    await writeContentArticles([], { dbPath: ":memory:" });
    await writeContentAbout({}, { dbPath: ":memory:" });
  });

  const message = "总结一下这篇文章，博主擅长哪些技能？";
  const response = await sendChat(uuids(), message, {
    currentPath: "  /articles/local-grape-guide?view=1#intro  ",
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "text/event-stream");
  assert.equal(response.headers.get("cache-control"), "no-cache");
  assert.equal(
    await response.text(),
    [
      `data: {"type":"reasoning.delta","delta":"${REASONING}"}\n\n`,
      'data: {"type":"text.delta","delta":"参考"}\n\n',
      'data: {"type":"text.delta","delta":"站内资料 [1]"}\n\n',
      `data: {"type":"run.completed","content":"${REPLY}"}\n\n`,
    ].join(""),
  );

  const encodedSources = response.headers.get("x-agent-sources");
  assert.ok(encodedSources);
  assert.match(encodedSources, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(JSON.parse(Buffer.from(encodedSources, "base64url").toString("utf8")), [
    { id: "local-grape-guide", title: article.title, url: expectedArticleUrl, kind: "article" },
    { id: "site-about", title: "关于博主", url: "/about", kind: "about" },
  ] satisfies AgentSourceRef[]);

  assert.equal(upstream.length, 1);
  assert.equal(upstream[0].path, "/v1/chat/completions");
  assert.equal(upstream[0].authorization, `Bearer ${TEST_KEY}`);
  const [system, question] = upstream[0].payload.messages;
  assert.equal(system.role, "system");
  assert.match(system.content, /标注 \[1\]、\[2\]/);
  assert.equal(question.role, "user");
  assert.match(question.content, new RegExp(`^- \\[1\\] 种植指南 — ${expectedArticleUrl}$`, "m"));
  assert.match(question.content, /当前正在浏览[\s\S]*灌溉策略改善土壤湿度/);
  assert.doesNotMatch(question.content, /\*\*灌溉策略\*\*|view=1|#intro/);
  assert.match(question.content, /^- \[2\] 关于博主 — \/about$/m);
  assert.match(question.content, /维护这个博客.*Rust.*SQLite/);
  assert.ok(question.content.endsWith(`[用户问题]\n${message}`));
});

test("POST /api/ai/chat carries only clean history across turns and uses hot model and key changes", async () => {
  const upstream = await startMockProvider();
  const sessionId = UUID;
  const first = await sendChat(sessionId.toUpperCase(), "你好");
  assert.equal(first.headers.get("x-agent-sources"), null);
  assert.match(await first.text(), /run\.completed/);
  assert.match(upstream[0].payload.messages[1].content, /未检索到站内内容/);
  assert.equal(upstream[0].payload.model, "visitor-test-model");

  vi.stubEnv("LLM_MODEL", "hot-model");
  vi.stubEnv("LLM_API_KEY", "hot-test-key");
  const second = await sendChat(sessionId, "刚才说了什么？");
  assert.match(await second.text(), /run\.completed/);
  assert.equal(upstream.length, 2);
  const { payload, authorization } = upstream[1];
  assert.equal(payload.model, "hot-model");
  assert.equal(authorization, "Bearer hot-test-key");
  assert.deepEqual(payload.messages.slice(1, 3), [
    { role: "user", content: "你好" },
    { role: "assistant", content: REPLY },
  ]);
  assert.equal(payload.messages.length, 4);
  assert.match(payload.messages[3].content, /\[用户问题\]\s*刚才说了什么？/);
  assert.deepEqual(readVisitorChatHistory(sessionId), [
    { role: "user", content: "你好" },
    { role: "assistant", content: REPLY },
    { role: "user", content: "刚才说了什么？" },
    { role: "assistant", content: REPLY },
  ]);
});

test.each([402, 500, 200])(
  "POST /api/ai/chat handles HTTP %i / empty success without leaking or storing",
  async (status) => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    await startMockProvider((res) => {
      if (status === 200) {
        res.writeHead(status, { "content-type": "text/event-stream" });
        res.end(`${sseChunk({ role: "assistant" }, "stop")}data: [DONE]\n\n`);
      } else {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: `private provider error: ${TEST_KEY}` } }));
      }
    });
    const sessionId = uuids();
    const response = await sendChat(sessionId, "你好");
    assert.equal(response.status, 200);
    assert.equal(await response.text(), FAILURE);
    assert.deepEqual(readVisitorChatHistory(sessionId), []);
    assert.equal(isVisitorSessionActive(sessionId), false);
    const logs = JSON.stringify(log.mock.calls);
    assert.match(logs, /provider_error|empty_completion/);
    assert.ok(!logs.includes(TEST_KEY) && !logs.includes("private provider error"));
  },
);

test("request abort and reader cancel stop overlapping runs without pruning the active UUID", async () => {
  const upstreamClosed: ServerResponse[] = [];
  await startMockProvider((res) => {
    res.on("close", () => upstreamClosed.push(res));
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(sseChunk({ role: "assistant", content: "未完成" }));
  });
  const sessionId = uuids();
  const unrelated = uuids();
  const expired = Date.now() - 8 * 86_400_000;
  appendVisitorChatTurn(sessionId, "旧问题", "旧回复", expired);
  appendVisitorChatTurn(unrelated, "过期问题", "过期回复", expired);

  const firstAbort = new AbortController();
  const first = await sendChat(sessionId, "稍后中止", { signal: firstAbort.signal });
  const retry = await sendChat(sessionId, "立即重试");
  assert.ok(first.body && retry.body);
  const firstReader = first.body.getReader();
  const retryReader = retry.body.getReader();
  const decoder = new TextDecoder();
  for (const reader of [firstReader, retryReader]) {
    assert.equal(
      decoder.decode((await reader.read()).value),
      'data: {"type":"text.delta","delta":"未完成"}\n\n',
    );
  }

  firstAbort.abort();
  assert.equal((await firstReader.read()).done, true);
  assert.equal(isVisitorSessionActive(sessionId), true);
  assert.deepEqual(readVisitorChatHistory(unrelated), []);
  const retained = [
    { role: "user", content: "旧问题" },
    { role: "assistant", content: "旧回复" },
  ];
  assert.deepEqual(readVisitorChatHistory(sessionId), retained);

  await retryReader.cancel();
  await vi.waitFor(() => {
    assert.equal(isVisitorSessionActive(sessionId), false);
    assert.equal(upstreamClosed.length, 2);
  });
  assert.deepEqual(readVisitorChatHistory(sessionId), retained);
});

test("project citations use the same ordinals on the wire and in the upstream prompt", async () => {
  const upstream = await startMockProvider();
  const [savedArticle] = await writeContentArticles([
    { ...article, id: "grape-guide", title: "葡萄种植指南", content: "从零开始的葡萄种植笔记正文" },
  ]);
  const [savedProject] = await writeContentProjects([
    {
      id: "grape-monitor",
      title: "葡萄园温湿度看板",
      description: "面向葡萄大棚的实时监测工具",
      tags: ["物联网"],
      tech: "TypeScript / SQLite",
      category: "数据可视化",
      date: "2026-01-02T00:00:00.000Z",
    },
  ]);
  onTestFinished(async () => {
    await writeContentArticles([], { dbPath: ":memory:" });
    await writeContentProjects([], { dbPath: ":memory:" });
  });

  const response = await sendChat(uuids(), "葡萄怎么种", {
    currentPath: savedArticle.href,
  });
  assert.match(await response.text(), /run\.completed/);
  const encoded = response.headers.get("x-agent-sources");
  assert.ok(encoded);
  assert.deepEqual(JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")), [
    {
      id: "local-grape-guide",
      title: "葡萄种植指南",
      url: savedArticle.href,
      kind: "article",
    },
    {
      id: "local-grape-monitor",
      title: "葡萄园温湿度看板",
      url: savedProject.href,
      kind: "project",
    },
  ] satisfies AgentSourceRef[]);
  const question = upstream[0].payload.messages[1].content;
  assert.match(question, new RegExp(`^- \\[1\\] 葡萄种植指南 — ${savedArticle.href}$`, "m"));
  assert.match(question, new RegExp(`^- \\[2\\] 葡萄园温湿度看板 — ${savedProject.href}$`, "m"));
  assert.match(question, /从零开始的葡萄种植笔记正文/);
  assert.match(question, /TypeScript \/ SQLite/);
  assert.match(question, /数据可视化/);

  const unmatched = await sendChat(uuids(), "火星殖民计划进度", { currentPath: "//evil" });
  assert.match(await unmatched.text(), /run\.completed/);
  assert.equal(unmatched.headers.get("x-agent-sources"), null);
  assert.match(upstream[1].payload.messages[1].content, /未检索到站内内容/);
});

test("a zero TTL disables pruning through the HTTP route", async () => {
  await startMockProvider();
  vi.stubEnv("AGENT_SESSION_TTL_DAYS", "0");
  const expired = uuids();
  const past = Date.now() - 8 * 86_400_000;
  appendVisitorChatTurn(expired, "old question", "old answer", past);
  assert.match(await (await sendChat(uuids(), "你好")).text(), /run\.completed/);
  assert.equal(readVisitorChatHistory(expired).length, 2);
});
