import { z } from "zod";
import { CONFIGURABLE_KEYS } from "./env-writer";

// 入口校验 schema：每个 API 输入一份，路由入口 parse 一次，之后使用定型值。
// 语义对齐各路由现有的手工校验——schema 只接住今天已经检查的东西，不多不少；
// 今天"容忍并归一化"的输入（缺字段、未知键、非字符串值）保持容忍。

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 字符串字段缺失容忍：非字符串值按缺失处理（对齐 typeof 手工检查的丢弃语义）。 */
function optionalStringField() {
  return z.preprocess(
    (value) => (typeof value === "string" ? value : undefined),
    z.string().optional(),
  );
}

/** 数值字段缺失容忍：非数值按缺失处理（对齐 typeof number 手工检查）。 */
function optionalNumberField() {
  return z.preprocess(
    (value) => (typeof value === "number" ? value : undefined),
    z.number().optional(),
  );
}

/** 去除首尾空白的可选字符串字段，非字符串按缺失处理（对齐 readString）。 */
function optionalTrimmedStringField() {
  return z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : undefined),
    z.string().optional(),
  );
}

/** 去除首尾空白的字符串字段，非字符串按空串处理（对齐 readString）。 */
function trimmedStringField() {
  return z.preprocess((value) => (typeof value === "string" ? value.trim() : ""), z.string());
}

/** 标签字段：字符串（逗号/话题分隔）或字符串数组，两种形状 normalize 都接受。 */
const tagsField = z.union([z.string(), z.array(z.string())]).optional();

/** 领域条目输入：字段按 domain-types 定型，全部可选（缺失字段由 normalize 归一化）。 */
const articleItemSchema = z.looseObject({
  id: z.string().optional(),
  title: z.string().optional(),
  content: z.string().optional(),
  description: z.string().optional(),
  coverImage: z.string().optional(),
  tags: tagsField,
  date: z.string().optional(),
  updatedAt: z.string().optional(),
});

const projectItemSchema = z.looseObject({
  id: z.string().optional(),
  title: z.string().optional(),
  category: z.string().optional(),
  tech: z.string().optional(),
  url: z.string().optional(),
  description: z.string().optional(),
  imageData: z.string().optional(),
  tags: tagsField,
  date: z.string().optional(),
  updatedAt: z.string().optional(),
});

const galleryItemSchema = z.looseObject({
  id: z.string().optional(),
  title: z.string().optional(),
  imageData: z.string().optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  tags: tagsField,
  date: z.string().optional(),
  updatedAt: z.string().optional(),
});

export type ArticleItemInput = z.infer<typeof articleItemSchema>;
export type ProjectItemInput = z.infer<typeof projectItemSchema>;
export type GalleryItemInput = z.infer<typeof galleryItemSchema>;

function listEnvelope(key: "articles" | "projects" | "gallery", itemSchema: z.ZodType) {
  // 与现有路由一致的 envelope 抽取：裸数组或 { [key]: 数组 }；
  // 键缺失或值不是数组时按空数组处理（维持今天的容忍语义）；
  // 数组与对象之外的 payload 一律拒绝（今天分别是 500 崩溃与静默清空，都不该保留）。
  return z.preprocess((value) => {
    if (Array.isArray(value)) return value;
    if (isRecord(value)) {
      return Array.isArray(value[key]) ? value[key] : [];
    }
    return null;
  }, z.array(itemSchema));
}

export const articlesPutSchema = listEnvelope("articles", articleItemSchema);
export const projectsPutSchema = listEnvelope("projects", projectItemSchema);
export const galleryPutSchema = listEnvelope("gallery", galleryItemSchema);

export const aboutInputSchema = z.looseObject({
  name: z.string().optional(),
  role: z.string().optional(),
  avatar: z.string().optional(),
  bio: z.string().optional(),
  description: z.string().optional(),
  philosophy: z.union([z.string(), z.array(z.string())]).optional(),
  skills: z.union([z.string(), z.array(z.string())]).optional(),
  updatedAt: z.string().optional(),
});

export type AboutInput = z.infer<typeof aboutInputSchema>;

export const aboutPutSchema = z.preprocess((value) => {
  // 与现有路由一致：{ about: {...} } 取内层，其他形状退回裸对象；非对象按空对象归一化。
  if (isRecord(value) && value.about != null && isRecord(value.about)) return value.about;
  if (isRecord(value)) return value;
  return {};
}, aboutInputSchema);

export const homeInputSchema = z.looseObject({
  generatedDate: z.string().optional(),
  guidance: z.string().optional(),
  heroTitle: z.string().optional(),
  heroLead: z.string().optional(),
  quoteText: z.string().optional(),
  quoteAuthor: z.string().optional(),
  updatedAt: z.string().optional(),
});

export type HomeInput = z.infer<typeof homeInputSchema>;

export const homePutSchema = z.preprocess((value) => {
  if (isRecord(value) && value.home != null && isRecord(value.home)) return value.home;
  if (isRecord(value)) return value;
  return {};
}, homeInputSchema);

// ── env-config POST ──────────────────────────────────────────────────────
// 仅白名单键、仅字符串值；未知键在入口剥除（路由只读白名单键，行为不变），
// 非字符串值按缺失丢弃。
const envConfigShape = Object.fromEntries(
  CONFIGURABLE_KEYS.map((key) => [key, optionalStringField()] as const),
);

export const envConfigUpdateSchema = z.object(envConfigShape);

// ── ai/chat POST ─────────────────────────────────────────────────────────
export const AI_CHAT_SESSION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const AI_CHAT_MAX_MESSAGE_LENGTH = 4000;

export const aiChatSchema = z.preprocess(
  // 非对象 payload 按空对象处理，走会话标识校验失败（与既有校验顺序一致）。
  (value) => (isRecord(value) ? value : {}),
  z.looseObject({
    sessionId: trimmedStringField().pipe(z.string().regex(AI_CHAT_SESSION_ID_PATTERN)),
    message: trimmedStringField().pipe(z.string().min(1).max(AI_CHAT_MAX_MESSAGE_LENGTH)),
  }),
);

// ── github-repo GET ──────────────────────────────────────────────────────
export const GITHUB_REPO_PARAM_PATTERN = /^[a-zA-Z0-9._-]+$/;

export const githubRepoQuerySchema = z.object({
  owner: z.string().regex(GITHUB_REPO_PARAM_PATTERN),
  repo: z.string().regex(GITHUB_REPO_PARAM_PATTERN),
});

// ── validate-image-url GET ───────────────────────────────────────────────
// 两段式与现有两道检查一一对应：先 URL 语法，再协议白名单。
export const imageUrlSyntaxSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z.url(),
);

export const imageUrlProtocolSchema = z.preprocess(
  (value) => (typeof value === "string" ? value.trim() : ""),
  z.url({ protocol: /^https?$/ }),
);

// ── upload（content / cover）─────────────────────────────────────────────
// FormData 的非 File 字段只有文件名字符串；MIME 与 32MB 检查留在
// readImageFormData（zod 无法有意义地校验 File 对象），此处不做重复检查。
export const uploadImageFilenameSchema = z.string();

// ── llm POST ─────────────────────────────────────────────────────────────
export const llmMessageSchema = z.looseObject({
  role: z.enum(["system", "user", "assistant"]),
  content: z.string().refine((value) => value.trim().length > 0, { error: "消息内容不能为空" }),
});

export const llmMessagesSchema = z.array(llmMessageSchema);

export type LlmMessageInput = z.infer<typeof llmMessageSchema>;

/** llm POST 入口：标量字段按今天的容忍语义定型；messages 在路由内既定位置校验以保持错误优先级。 */
export const llmChatSchema = z.preprocess(
  (value) => (isRecord(value) ? value : {}),
  z.looseObject({
    baseUrl: optionalTrimmedStringField(),
    model: optionalTrimmedStringField(),
    apiKey: optionalTrimmedStringField(),
    temperature: optionalNumberField(),
    maxTokens: optionalNumberField(),
    messages: z.unknown().optional(),
  }),
);

// ── search GET ───────────────────────────────────────────────────────────
export const searchQuerySchema = z.object({
  q: z.preprocess(
    (value) => (typeof value === "string" ? value : ""),
    z.string().transform((value) => value.trim().toLowerCase()),
  ),
  type: z.preprocess((value) => (typeof value === "string" && value ? value : "all"), z.string()),
  year: z.preprocess((value) => (typeof value === "string" && value ? value : "all"), z.string()),
});

export type SearchQuery = z.infer<typeof searchQuerySchema>;
