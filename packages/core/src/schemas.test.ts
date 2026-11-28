import { test } from "vitest";
import assert from "node:assert/strict";
import {
  aiChatSchema,
  articlesPutSchema,
  envConfigUpdateSchema,
  galleryPutSchema,
  githubRepoQuerySchema,
  aboutPutSchema,
  imageUrlSyntaxSchema,
  imageUrlProtocolSchema,
  llmChatSchema,
  llmMessagesSchema,
  projectsPutSchema,
  searchQuerySchema,
} from "./schemas";

const UUID = "0123abcd-0123-4abc-8abc-0123456789ab";

test("articles PUT schema accepts bare arrays and {articles} envelopes", () => {
  const item = {
    id: "grape",
    title: "葡萄种植指南",
    content: "葡萄喜欢阳光。",
    tags: "种植",
  };
  assert.deepEqual(articlesPutSchema.parse([item]), [item]);
  assert.deepEqual(articlesPutSchema.parse({ articles: [item] }), [item]);
  assert.deepEqual(articlesPutSchema.parse({}), []);
  assert.deepEqual(articlesPutSchema.parse({ articles: "不是数组" }), []);
});

test("articles items keep optional fields per domain-types (missing title normalizes, not rejects)", () => {
  const parsed = articlesPutSchema.parse([{ content: "只有正文" }]);
  assert.deepEqual(parsed, [{ content: "只有正文" }]);
});

test("articles schema rejects items whose fields break the wire types", () => {
  assert.equal(articlesPutSchema.safeParse([{ title: 42, content: "x" }]).success, false);
  assert.equal(articlesPutSchema.safeParse([{ title: "t", tags: 5 }]).success, false);
  assert.equal(articlesPutSchema.safeParse([{ title: "t", tags: [1, 2] }]).success, false);
  assert.equal(articlesPutSchema.safeParse(null).success, false);
});

test("projects and gallery schemas extract their envelope keys", () => {
  const project = { id: "pi-cli", title: "PI", tech: "Node" };
  assert.deepEqual(projectsPutSchema.parse({ projects: [project] }), [project]);

  const shot = { id: "shot-1", title: "像素点", imageData: "/uploads/dot.png" };
  assert.deepEqual(galleryPutSchema.parse([shot]), [shot]);
  assert.deepEqual(galleryPutSchema.parse({ gallery: [shot], extra: 1 }), [shot]);
});

test("about schema unwraps payloadKey objects with bare-object fallback", () => {
  const about = { name: "测试站长", bio: "写代码，也写文字。" };
  assert.deepEqual(aboutPutSchema.parse({ about }), about);
  assert.deepEqual(aboutPutSchema.parse(about), about);
  // 非对象 payload 按空对象归一化，保持今天的回退语义。
  assert.deepEqual(aboutPutSchema.parse("不是对象"), {});
});

test("env-config schema keeps whitelisted string keys only", () => {
  const parsed = envConfigUpdateSchema.parse({
    LLM_MODEL: "gpt-x",
    LLM_API_KEY: "sk-test",
    UNKNOWN_KEY: "ignored",
    LLM_BASE_URL: 123,
  });
  assert.equal(parsed.LLM_MODEL, "gpt-x");
  assert.equal(parsed.LLM_API_KEY, "sk-test");
  assert.equal(parsed.LLM_BASE_URL, undefined);
  assert.equal(parsed.UNKNOWN_KEY, undefined);
});

test("ai/chat schema rejects invalid session ids and over-length messages", () => {
  assert.equal(aiChatSchema.safeParse({ sessionId: "not-a-uuid", message: "你好" }).success, false);
  assert.equal(aiChatSchema.safeParse({ sessionId: "", message: "你好" }).success, false);
  assert.equal(
    aiChatSchema.safeParse({ sessionId: UUID, message: "字".repeat(4001) }).success,
    false,
  );
  assert.equal(aiChatSchema.safeParse({ sessionId: UUID, message: "   " }).success, false);
});

test("ai/chat schema trims and accepts a valid session id and message", () => {
  const parsed = aiChatSchema.parse({ sessionId: ` ${UUID} `, message: "  你好  " });
  assert.equal(parsed.sessionId, UUID);
  assert.equal(parsed.message, "你好");
});

test("ai/chat schema keeps only the normalized current pathname", () => {
  const input = { sessionId: UUID, message: "你好" };
  assert.equal(aiChatSchema.parse(input).currentPath, undefined);
  assert.equal(
    aiChatSchema.parse({ ...input, currentPath: "  /articles/local-%E8%91%A1?a=b#part  " })
      .currentPath,
    "/articles/local-%E8%91%A1",
  );
  assert.equal(
    aiChatSchema.parse({ ...input, currentPath: "/about#part?other" }).currentPath,
    "/about",
  );
  const boundary = "/" + "x".repeat(255);
  assert.equal(
    aiChatSchema.parse({ ...input, currentPath: `${boundary}?ignore` }).currentPath,
    boundary,
  );
  for (const currentPath of [
    null,
    42,
    {},
    "",
    "about",
    "https://evil.com",
    "//evil",
    "/\\evil",
    `${boundary}x`,
  ]) {
    assert.equal(aiChatSchema.parse({ ...input, currentPath }).currentPath, undefined);
  }
});

test("github-repo schema rejects bad owner params and accepts valid ones", () => {
  assert.equal(githubRepoQuerySchema.safeParse({ owner: "../etc", repo: "repo" }).success, false);
  assert.equal(githubRepoQuerySchema.safeParse({ owner: "", repo: "repo" }).success, false);
  assert.equal(githubRepoQuerySchema.safeParse({ owner: "user", repo: "a b" }).success, false);
  const parsed = githubRepoQuerySchema.parse({ owner: "user.name-1", repo: "repo_2.x" });
  assert.deepEqual(parsed, { owner: "user.name-1", repo: "repo_2.x" });
});

test("validate-image-url schemas split URL syntax from the protocol whitelist", () => {
  assert.equal(imageUrlSyntaxSchema.safeParse("不是 URL").success, false);
  assert.equal(imageUrlSyntaxSchema.safeParse("https://example.com/a.png").success, true);
  assert.equal(imageUrlProtocolSchema.safeParse("ftp://example.com/a.png").success, false);
  assert.equal(imageUrlProtocolSchema.safeParse("https://example.com/a.png").success, true);
});

test("llm messages schema replaces the isMessageList type guard", () => {
  assert.equal(
    llmMessagesSchema.safeParse([
      { role: "user", content: "你好" },
      { role: "assistant", content: "在的" },
    ]).success,
    true,
  );
  assert.equal(llmMessagesSchema.safeParse([{ role: "hacker", content: "x" }]).success, false);
  assert.equal(llmMessagesSchema.safeParse([{ role: "user", content: "   " }]).success, false);
  assert.equal(llmMessagesSchema.safeParse("不是数组").success, false);
});

test("llm chat schema tolerates scalar shapes like the manual checks it replaces", () => {
  const parsed = llmChatSchema.parse({
    baseUrl: " https://api.example.com/ ",
    model: 42,
    temperature: "high",
    maxTokens: 512,
  });
  assert.equal(
    parsed.baseUrl,
    "https://api.example.com/",
    "schema trims; the route strips trailing slashes",
  );
  assert.equal(parsed.model, undefined, "non-string model degrades to absent");
  assert.equal(parsed.temperature, undefined, "non-number temperature degrades to absent");
  assert.equal(parsed.maxTokens, 512);
});

test("search schema normalizes q and falls back to the same defaults", () => {
  const parsed = searchQuerySchema.parse({ q: "  葡萄  ", type: "", year: "2026" });
  assert.equal(parsed.q, "葡萄");
  assert.equal(parsed.type, "all");
  assert.equal(parsed.year, "2026");
  assert.deepEqual(searchQuerySchema.parse({}), { q: "", type: "all", year: "all" });
});
