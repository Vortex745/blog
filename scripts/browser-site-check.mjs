/**
 * Full-site browser check (prove-it gate).
 *
 * Boots the built Start server against an in-memory SQLite and a loopback
 * OpenAI-compatible SSE mock, seeds every content module through the real admin APIs, then
 * walks the site in headless Chrome: public pages, article detail,
 * RSS/sitemap, 404, admin login, admin pages/modals, and the visitor AI
 * chat panel (including multi-session history dropdown). Any page error or
 * console error fails the run. Screenshots land in screenshots/.
 *
 * Usage: node scripts/browser-site-check.mjs   (requires `bun run build` first)
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import net from "node:net";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createBrowserFixtureDirectory, startMockOpenAi } from "./mock-openai-sse.mjs";

function getFreePort() {
  return new Promise((done, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => done(port));
    });
  });
}

const PORT = await getFreePort();
let grapeHref = "/articles/local-grape";
let evalHref = "/articles/local-markdown-eval";
let tocHref = "/articles/local-sidebar-toc-guide";
let piHref = "/projects/local-pi-cli";
let markdownArticleHref = `${grapeHref}?from=chat#article-content`;
const markdownDeltas = [
  "### 种植要点\n\n**阳光",
  "充足**，保持 *通风*。根据站内文章 [1]。\n这是巡检流式回复。\n\n- 浇水\n- 修剪\n\n1. 选苗\n2. 定植\n\n> 注意排水\n\n检查 `[1]`。\n\n```txt\n编号 [1]",
  `\n\`\`\`\n\n记录完成。\n\n[阅读种植全文](${markdownArticleHref})`,
];
let markdownReply = markdownDeltas.join("");
const pageContextQuestion = "总结一下这篇文章。博主是谁？";
let pageContextPrompt = "";
let markdownStream;

const adminLlmQuestion = "验证后台共用的模型设置";
const adminLlmReply = "后台巡检已连接同一个模拟模型。";
const mockLlm = await startMockOpenAi({
  apiKey: "site-check-llm-key",
  model: "site-check-model",
  onChat(messages, stream) {
    const prompt = messages.findLast(({ role }) => role === "user")?.content;
    if (prompt === adminLlmQuestion) {
      stream.write({ content: adminLlmReply });
      stream.end();
      return;
    }
    stream.write({ reasoning_content: "正在核对站内文章内容…" });
    if (typeof prompt === "string" && prompt.endsWith("\n\n[用户问题]\n" + pageContextQuestion)) {
      pageContextPrompt = prompt;
      stream.write({ content: "本文介绍葡萄种植 [1]。" });
      stream.write({ content: "博主是巡检站长 [2]。" });
      stream.end();
      return;
    }
    // Release each Markdown delta only after Chrome has observed the previous state.
    markdownStream = stream;
  },
});

const fixtureDirectory = createBrowserFixtureDirectory();
const server = spawn(process.execPath, [resolve("apps/web/server.mjs")], {
  cwd: fixtureDirectory,
  env: {
    ...process.env,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(PORT),
    SQLITE_DB_PATH: ":memory:",
    UPLOAD_DIR: resolve(fixtureDirectory, "public/uploads"),
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD: "site-check-password",
    ADMIN_SECRET: "site-check-secret",
    ...mockLlm.env,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stderr.on("data", (data) => process.stderr.write(`[server] ${data}`));

async function waitForServer(url, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`server not ready at ${url}`);
}

const base = `http://127.0.0.1:${PORT}`;

async function api(path, options = {}) {
  return fetch(`${base}${path}`, options);
}

const SEEDED_PI_GITHUB_URL =
  "https://github.com/zijin-studio/pi-terminal-assistant-monorepo-workspace";
const SEEDED_PI_WEB_LABEL = "pi-terminal-assistant.zijin.online/workspace/interactive-preview/v2";
const SEEDED_PI_WEB_HREF = `https://${SEEDED_PI_WEB_LABEL}`;
const SEEDED_PROJECTS = [
  {
    id: "pi-cli",
    title: "PI 终端助手",
    description:
      "命令行里的 AI 助手\n\n| 模块 | 技术选型 | 运行环境 | 观测指标 |\n| :--- | :--- | :---: | ---: |\n| 前端 | TypeScript, React 19, TanStack Start, Tailwind CSS | Browser | 100% |\n| 后端与编排 | Node.js, `SQLite | Drizzle ORM`, Better Auth | Server | 200ms |\n| 文档解析 | WeKnora DocReader, PyMuPDF, MarkItDown, 火山引擎 OCR | Worker | 99.9% |",
    category: "工具",
    tech: "Node",
    githubUrl: SEEDED_PI_GITHUB_URL,
    url: SEEDED_PI_WEB_LABEL,
  },
];

async function seedContent() {
  const login = await api("/api/auth/sign-in/username", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "site-check-password" }),
  });
  if (!login.ok) throw new Error(`login failed: ${login.status}`);
  const cookie = login.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  const auth = { "content-type": "application/json", cookie };

  const put = async (path, body) => {
    const response = await api(path, { method: "PUT", headers: auth, body: JSON.stringify(body) });
    if (!response.ok)
      throw new Error(`seed ${path} failed: ${response.status} ${await response.text()}`);
    return response.json();
  };

  const seededArticlesRes = await put("/api/articles", [
    {
      id: "grape",
      title: "葡萄种植指南",
      description: "从零开始的葡萄种植笔记",
      content: "葡萄喜欢阳光充足的环境，种植时要注意修剪和浇水。",
    },
    {
      id: "coffee",
      title: "咖啡冲煮入门",
      description: "手冲咖啡第一课",
      content: "手冲咖啡需要现磨咖啡豆，水温控制在九十度左右。",
    },
    {
      id: "markdown-eval",
      title: "Agent 评估与 Markdown 渲染示例",
      description: "覆盖行内代码、KaTeX 公式、代码高亮与嵌套列表",
      content: [
        "### 2. 用 `pass@k` 和 `pass^k` 戳破“平均成功率”的幻觉",
        "",
        "- `pass@k`（试 $k$ 次，至少一次的概率）：随着尝试次数 $k$ 变大，这个分数会越来越高。",
        "- `pass^k`（试 $k$ 次，次次全成功的概率）：随着 $k$ 变大，这个分数会断崖式下跌。",
        "",
        "概率就只剩 $0.75^3 \\approx 42\\%$。紧邻中文：就只剩$0.75^3 \\approx 42\\%$。",
        "",
        "常用做法（如 $\\tau$-Bench / $\\tau^2$-Bench）是请另一个大模型来扮演真实用户。",
        "",
        "$$",
        "\\text{pass}@k := \\mathbb{E}_{\\text{problems}}\\left[1 - \\frac{\\binom{n-c}{k}}{\\binom{n}{k}}\\right] = 1 - \\prod_{i=1}^{k} \\frac{n - c - i + 1}{n - i + 1}",
        "$$",
        "",
        "- [x] 移除行内代码自动反引号",
        "- [ ] 持续补齐边界用例",
        "",
        "```ts",
        "export function passAtK(n: number, c: number, k: number): number {",
        "  if (n - c < k) return 1; // 必然至少命中一次",
        "  return 1 - Array.from({ length: k }, (_, i) => (n - c - i) / (n - i)).reduce((a, b) => a * b, 1);",
        "}",
        "```",
      ].join("\n"),
    },
    {
      id: "sidebar-toc-guide",
      title: "长文导航与左侧固定目录交互设计实践",
      description: "用于校验文章详情桌面端左侧吸顶目录、滚动联动与移动端折叠目录的完整长文示例",
      tags: ["前端架构", "交互设计"],
      content: [
        "在阅读长篇技术文档时，读者往往需要在宏观结构与局部细节之间频繁切换。合理的目录组件应当在不打断正文阅读的前提下，持续标示当前位置并支持一键定位。",
        "",
        "## 一、信息架构与左侧栏阅读心智模型（Information Architecture）",
        "桌面端双栏布局天然形成了左侧上下文、右侧正文的稳定结构。将目录放置在作者卡片与标签卡片下方，能够延续既有视觉锚点，而无需压缩正文阅读宽度。",
        "为了避免侧栏随页面滚动留下大面积空白，目录卡片需要在进入视口顶部后转为吸顶定位，并在高度上严格受限于当前视口可用空间，从而保证任何章节都触手可及。",
        "",
        "### 1.1 为什么不采用三栏布局而是复用左侧固定栏",
        "三栏布局在 1280px 常见笔记本屏幕上会明显挤压正文容器宽度，导致代码块与数据表格过早出现横向滚动条。复用左侧栏则让正文保持舒适的每行字数与留白比例。",
        "同时，目录与标签卡片共享同一套圆角、边框和背景令牌，读者进入文章详情页时不会感受到突兀的模块拼接。",
        "",
        "### 1.2 标题层级筛选策略：仅索引 H2 与 H3 节点",
        "过深的 H4/H5 标题会让目录膨胀为难以扫视的树状列表。只提取二级与三级标题，并通过左内边距与字号区分层级，可以在信息密度与可读性之间取得平衡。",
        "当文章正文不包含任何二级或三级标题时，左侧目录卡片与移动端折叠目录都应当完全缺席，不留空白占位卡片。",
        "",
        "## 二、粘性定位与视口高度约束（Sticky Layout & Viewport Budget）",
        "在 1280×720 笔记本视口中，顶部预留 16px 呼吸间距后，目录卡片最大高度被约束在 calc(100dvh - 2rem)。这保证目录既不会顶到浏览器上沿，也不会伸出视口底端。",
        "当目录条目较多时，标题栏固定在卡片顶部，仅由内部导航区域承担纵向滚动职责，避免出现双层滚动条干扰。",
        "",
        "### 2.1 标签卡片与目录卡片的垂直衔接关系",
        "文章页存在目录时，取消标签卡片的吸顶属性，转而由目录卡片单独吸顶。这样随着页面向下滚动，标签卡片自然离开视口，目录卡片平滑接管顶部 16px 位置，永不重叠。",
        "在无目录的首页或短文中，标签卡片仍保持原有吸顶行为，确保全站交互体验一致且可预期。",
        "",
        "### 2.2 与右下角回到顶部按钮及 AI 助手浮标的空间隔离",
        "回到顶部按钮与访客 AI 助手浮标固定在视口右下角，而目录卡片锚定在左侧边栏列内。两者分处不同水平区域，即使在较窄的桌面断点下也完全互不遮挡。",
        "在自动化巡检中，应当显式测量两者的屏幕边界矩形，防止未来样式调整无意破坏这一空间隔离契约。",
        "",
        "## 三、基于 useSyncExternalStore 的滚动高亮状态机",
        "为了恪守项目零新增 useEffect 的架构约束，目录高亮追踪直接通过 useSyncExternalStore 订阅 window 的 scroll、resize 与 hashchange 事件。",
        "服务端渲染阶段默认高亮首个标题，客户端水合完成后依据各标题相对视口顶部的位置实时计算当前激活章节，避免首屏闪烁与水合失配。",
        "",
        "### 3.1 激活阈值 offset 与触底回落规则",
        "当标题顶部滚过 96px 激活线时，该标题成为当前高亮项；若页面滚动接近底部（距最大滚动距离 8px 以内），则自动回落至最后一个可见标题。",
        "这一规则解决了文章末尾短章节永远无法滚动到视口顶部的问题，让读者滚到底部时总能看到末节被正确点亮。",
        "",
        "### 3.2 目录内部滚动容器自动跟随激活项（Auto-Reveal Active Link）",
        "长文目录超出内部导航高度时，高亮项可能滚出目录自身的可视窗口。通过回调 ref 测量激活链接的 offsetTop 与导航区 scrollTop，可将其平滑维持在可视区内。",
        "所有计算均发生在元素挂接或激活项变更瞬间，不额外引入副作用周期或全局定时器，保持渲染链路轻量可控。",
        "",
        "## 四、锚点跳转体验与平滑滚动校准（Anchor Navigation & Scroll Margin）",
        "点击目录条目跳转至对应章节时，若缺乏上边距补偿，标题文字会紧贴视口顶边，视觉上显得局促。为正文标题统一设置 scroll-margin-top 可以留出恰当的阅读缓冲带。",
        "配合文档根元素的平滑滚动设置，点击任意中后段章节链接后，目标标题既能准确落入顶部阅读带，又能立即同步更新 aria-current 状态。",
        "",
        "### 4.1 标题 ID 去重与中英文混排 Slug 生成机制",
        "技术文章常同时包含中文说明、英文术语与标点符号，甚至在不同大节中出现同名小节。Markdown 渲染管线需要在构建阶段生成稳定且唯一的锚点 ID。",
        "目录链接与正文标题共享同一份解析结果，从根源上杜绝点击目录后找不到目标锚点的问题。",
        "",
        "### 4.2 键盘焦点环与超长标题两行截断规范",
        "每个目录链接均提供完整的 title 属性与清晰可见的 focus-visible 焦点环，同时通过 line-clamp-2 限制最多两行展示，防止超长标题把单个目录项撑得过高。",
        "无论目录中存在多少条目，每个链接的高度都必须保持足够的点击热区，避免在 flex 布局中被意外压扁。",
        "",
        "## 五、深浅主题令牌同步与卡片表面一致性（Theme Tokens）",
        "前台所有内容卡片均遵循 .public-surface 的扁平设计规范：移除冗余阴影、使用柔和的边框层次，并在深浅色主题切换时同步更新表面底色与高亮条颜色。",
        "左侧栏自身不声明独立的 view-transition-name，以确保全站圆形扩散主题切换和页面级过渡动画期间不会出现侧栏错位或残影。",
        "",
        "### 5.1 浅色与深色模式下的高亮指示条对比度",
        "激活目录项通过左侧垂直强调条与柔和底色双重标示当前位置。深色模式下通过 --public-accent 与 --public-accent-soft 令牌自动反相，确保弱光阅读依然清晰辨识。",
        "主题切换后，无需重新加载页面即可立即呈现匹配深色表面的目录卡片底色与文字对比度。",
        "",
        "### 5.2 规避动画层叠上下文导致的吸顶失效陷阱",
        "CSS 规范规定，若祖先节点存在 transform、filter 或特定的 overflow 裁剪，sticky 定位将失效。因此侧栏容器必须避免不必要的层叠上下文与视图过渡命名。",
        "在巡检脚本中校验 aside 未设置 viewTransitionName，能够提前拦截破坏吸顶行为的布局回归。",
        "",
        "## 六、响应式断点切换与移动端折叠目录策略（Responsive Inline TOC）",
        "在小屏移动设备（如 375×812）上，左侧栏会重排至正文下方。如果此时仍在侧栏渲染目录，读者必须翻完整篇文章才能看到目录，完全丧失导航价值。",
        "因此桌面端与移动端采用互补显隐策略：大屏显示左侧吸顶卡片并隐藏正文顶部折叠目录；小屏隐藏侧栏目录卡片，只在正文上方展示原生 details 折叠目录。",
        "",
        "### 6.1 避免移动端底部重复渲染目录卡片",
        "通过响应式工具类在 lg 断点以下直接隐藏侧栏目录卡片，保证移动端 DOM 视觉上仅存在正文上方一处目录入口，不拖长页尾滚动距离。",
        "原生 details/summary 组件零依赖且天然支持键盘展开收起，点击目录项即可直接定位至对应章节。",
        "",
        "### 6.2 移动端横向溢出防线与排版留白验证",
        "长英文术语、嵌套代码与宽屏公式在 375px 视口下最容易引发整页横向滚动。移动端目录与正文区域均需确保 scrollWidth 不超过 innerWidth。",
        "结合真浏览器截图留档与像素级矩形断言，可以在每次提交前系统性地守住桌面浅色、桌面深色与移动端三套阅读体验。",
      ].join("\n"),
    },
  ]);
  const grapeRow = seededArticlesRes.articles?.find((item) => item.id === "grape");
  const evalRow = seededArticlesRes.articles?.find((item) => item.id === "markdown-eval");
  const tocRow = seededArticlesRes.articles?.find((item) => item.id === "sidebar-toc-guide");
  if (grapeRow?.href) grapeHref = grapeRow.href;
  if (evalRow?.href) evalHref = evalRow.href;
  if (tocRow?.href) tocHref = tocRow.href;
  markdownArticleHref = `${grapeHref}?from=chat#article-content`;
  markdownDeltas[2] = `\n\`\`\`\n\n记录完成。\n\n[阅读种植全文](${markdownArticleHref})`;
  markdownReply = markdownDeltas.join("");
  const seededProjectsRes = await put("/api/projects", SEEDED_PROJECTS);
  const piRow = seededProjectsRes.projects?.find((item) => item.id === "pi-cli");
  if (piRow?.href) piHref = piRow.href;
  await put("/api/about", {
    about: { name: "巡检站长", bio: "这是一段用于全站巡检的关于页介绍。" },
  });

  const form = new FormData();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  form.append("image", new Blob([png], { type: "image/png" }), "dot.png");
  const upload = await api("/api/upload/content", {
    method: "POST",
    headers: { cookie, origin: base },
    body: form,
  });
  if (!upload.ok) throw new Error(`upload failed: ${upload.status}`);
  const { image } = await upload.json();
  // Runtime-uploads proof: the file was written after the server booted, so
  // serving it proves the uploads dir is read per-request, not scanned at boot.
  const uploadedFile = await api(image.url);
  if (!uploadedFile.ok)
    throw new Error(`uploaded file not served: ${image.url} -> ${uploadedFile.status}`);
  await put("/api/gallery", [
    { id: "shot-1", title: "巡检截图", imageData: image.url },
    { id: "shot-2", title: "巡检截图二", imageData: image.url },
  ]);
  return cookie;
}

const failures = [];
let adminSession = null;
function check(name, ok, detail = "") {
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
}

// Rects of the open chat panel and the bottom Dock. The panel must never cover the
// Dock, or the search box and the theme toggle become unreachable while chat is open.
async function measurePanelVsDock(page) {
  return page.evaluate(() => {
    const pick = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
      };
    };
    return {
      viewport: `${innerWidth}x${innerHeight}`,
      panel: pick(document.getElementById("agent-chat-panel")),
      dock: pick(document.querySelector('[data-slot="dock"]')),
    };
  });
}

function panelOverlapsDock(metrics) {
  return Boolean(
    metrics.panel &&
    metrics.dock &&
    metrics.panel.left < metrics.dock.right &&
    metrics.panel.bottom > metrics.dock.top,
  );
}

async function inspectHomeProjectCard(page, projectTitle) {
  return page.evaluate((title) => {
    const cards = Array.from(
      document.querySelectorAll('section[aria-label="内容列表"] [data-slot="card"]'),
    );
    const projectCards = cards.filter((card) =>
      Boolean(card.querySelector('a[href^="/projects/"]')),
    );
    const hasLegacyDemoLink = projectCards.some((card) =>
      Array.from(card.querySelectorAll("a, [data-project-link]")).some(
        (el) => (el.textContent || "").trim() === "演示",
      ),
    );
    const hasDangerousHref = Array.from(document.querySelectorAll("[data-project-link]")).some(
      (el) => {
        if (el.tagName !== "A") return false;
        const href = (el.getAttribute("href") || "").trim().toLowerCase();
        return (
          href.startsWith("javascript:") || href.startsWith("vbscript:") || href.startsWith("data:")
        );
      },
    );
    const card = projectCards.find(
      (item) => (item.querySelector('a[href^="/projects/"]')?.textContent || "").trim() === title,
    );
    if (!card) {
      return {
        found: false,
        hasLegacyDemoLink,
        hasDangerousHref,
        docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    }

    const cardRect = card.getBoundingClientRect();
    const inspectLink = (kind) => {
      const el = card.querySelector(`[data-project-link="${kind}"]`);
      if (!el) return null;
      const span = el.querySelector(".truncate");
      const rect = el.getBoundingClientRect();
      const spanRect = span?.getBoundingClientRect() ?? null;
      const textOverflow = span ? getComputedStyle(span).textOverflow : "";
      const scrollWidth = span ? span.scrollWidth : 0;
      const clientWidth = span ? span.clientWidth : 0;
      const rawSpanHeight = spanRect ? spanRect.height : 0;
      const truncated = Boolean(span && scrollWidth > clientWidth);
      return {
        tagName: el.tagName,
        href: el.getAttribute("href"),
        target: el.getAttribute("target"),
        hasSvg: Boolean(el.querySelector("svg")),
        text: (span?.textContent || el.textContent || "").trim(),
        textOverflow,
        scrollWidth,
        clientWidth,
        top: Number(rect.top.toFixed(1)),
        height: Number(rect.height.toFixed(1)),
        spanHeight: Number(rawSpanHeight.toFixed(1)),
        truncated,
        compactSingleLine: Boolean(
          span &&
          clientWidth > 0 &&
          clientWidth <= 90 &&
          rawSpanHeight > 0 &&
          rawSpanHeight <= 24 &&
          textOverflow === "ellipsis" &&
          truncated === true,
        ),
        withinCard: rect.right <= cardRect.right + 1,
        withinViewport: rect.right <= window.innerWidth + 1,
      };
    };

    const githubEl = card.querySelector('[data-project-link="github"]');
    const webEl = card.querySelector('[data-project-link="web"]');
    const metaRow = githubEl?.parentElement ?? webEl?.parentElement ?? null;
    const tagLinks = metaRow ? Array.from(metaRow.querySelectorAll('a[href*="tag="]')) : [];
    const lastTagLink = tagLinks.at(-1) ?? null;
    const tagsEl =
      metaRow && lastTagLink
        ? (Array.from(metaRow.children).find((child) => child.contains(lastTagLink)) ?? lastTagLink)
        : null;
    const tagsRect = tagsEl?.getBoundingClientRect() ?? null;
    const githubRect = githubEl?.getBoundingClientRect() ?? null;
    const webRect = webEl?.getBoundingClientRect() ?? null;
    const github = inspectLink("github");
    const web = inspectLink("web");
    const presentLinks = [github, web].filter(Boolean);
    const githubSameRowAsTags = Boolean(
      githubRect && tagsRect && Math.abs(githubRect.top - tagsRect.top) <= 6,
    );
    const webSameRowAsGithub = Boolean(
      webRect && githubRect && Math.abs(webRect.top - githubRect.top) <= 6,
    );
    const compactSingleLine =
      presentLinks.length > 0 && presentLinks.every((link) => link.compactSingleLine);

    return {
      found: true,
      linkCount: card.querySelectorAll("[data-project-link]").length,
      hasLegacyDemoLink,
      hasDangerousHref,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
      bothInSameMetaRow: Boolean(
        metaRow && githubEl?.parentElement === metaRow && webEl?.parentElement === metaRow,
      ),
      githubAfterTags: Boolean(
        lastTagLink &&
        githubEl &&
        (lastTagLink.compareDocumentPosition(githubEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
      webAfterGithub: Boolean(
        githubEl &&
        webEl &&
        (githubEl.compareDocumentPosition(webEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
      tags: tagsRect
        ? {
            top: Number(tagsRect.top.toFixed(1)),
            height: Number(tagsRect.height.toFixed(1)),
          }
        : null,
      githubSameRowAsTags,
      webSameRowAsGithub,
      compactSingleLine,
      github,
      web,
    };
  }, projectTitle);
}

function isSeededPiProjectCardValid(metrics, { requireSingleRowWithTags = true } = {}) {
  return Boolean(
    metrics.found &&
    !metrics.hasLegacyDemoLink &&
    !metrics.hasDangerousHref &&
    !metrics.docOverflow &&
    metrics.bothInSameMetaRow &&
    metrics.githubAfterTags &&
    metrics.webAfterGithub &&
    metrics.compactSingleLine &&
    metrics.webSameRowAsGithub &&
    (!requireSingleRowWithTags || metrics.githubSameRowAsTags) &&
    metrics.github &&
    metrics.github.tagName === "A" &&
    metrics.github.href === SEEDED_PI_GITHUB_URL &&
    metrics.github.target === "_blank" &&
    metrics.github.hasSvg &&
    metrics.github.textOverflow === "ellipsis" &&
    metrics.github.truncated &&
    metrics.github.withinCard &&
    metrics.github.withinViewport &&
    metrics.web &&
    metrics.web.tagName === "A" &&
    metrics.web.href === SEEDED_PI_WEB_HREF &&
    metrics.web.target === "_blank" &&
    metrics.web.hasSvg &&
    metrics.web.text === SEEDED_PI_WEB_LABEL &&
    metrics.web.textOverflow === "ellipsis" &&
    metrics.web.truncated &&
    metrics.web.withinCard &&
    metrics.web.withinViewport,
  );
}

mkdirSync("screenshots", { recursive: true });

await waitForServer(`${base}/favicon.svg`);
const token = await seedContent();

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
const consoleErrors = [];
const pageErrors = [];
// Console noise we deliberately tolerate, each tied to a known cause:
// - the intentional 404 visit: browsers log the document's own 404 status.
const CONSOLE_TOLERATED_PREFIXES = [`${base}/definitely-not-a-page`, `${base}/admin/home`];
function consoleErrorTolerated(text) {
  return CONSOLE_TOLERATED_PREFIXES.some((prefix) => text.startsWith(prefix));
}
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(`${page.url()} :: ${message.text()}`);
});
page.on("pageerror", (error) => pageErrors.push(`${page.url()} :: ${String(error)}`));

async function visit(path, label, expectStatus = 200) {
  const response = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
  const statusOk = response ? response.status() === expectStatus : false;
  check(
    `${label}（${path}）HTTP ${expectStatus}`,
    statusOk,
    response ? `实际 ${response.status()}` : "无响应",
  );
  await page.screenshot({ path: `screenshots/site-${label}.png` });
  return response;
}

async function expectText(label, text) {
  try {
    await page
      .getByText(text, { exact: false })
      .first()
      .waitFor({ state: "visible", timeout: 8000 });
    check(`${label}：页面出现「${text}」`, true);
  } catch {
    check(`${label}：页面出现「${text}」`, false, "超时未出现");
  }
}

async function checkPublicDetailLink(label, path, title) {
  const link = page
    .getByRole("link", { name: `查看前台 ${title}`, exact: true })
    .and(page.locator(`a[href="${path}"]`));
  const [popup] = await Promise.all([page.waitForEvent("popup"), link.click()]);
  try {
    await popup.getByRole("heading", { name: title, exact: true }).waitFor({ state: "visible" });
    check(
      `后台${label}管理：查看前台在新标签页打开已发布详情`,
      popup.url() === `${base}${path}`,
      popup.url(),
    );
  } finally {
    await popup.close();
  }
}

async function installPageTransitionProbe(page) {
  await page.evaluate(() => {
    const record = {
      seen: false,
      sharedDuring: false,
      mainNameDuring: "",
      dockNameDuring: "",
      chatNameDuring: "",
      dockZDuring: "",
      readyGroups: [],
      animations: [],
    };
    window.__siteCheckPageTransition = record;
    const activeStageName = () => {
      const target = window.matchMedia("(min-width: 64rem)").matches
        ? document.querySelector('[data-slot="public-main"]')
        : document.querySelector('[data-slot="public-layout"]');
      return target ? getComputedStyle(target).viewTransitionName : "";
    };
    const readVtn = (selector) => {
      const el = document.querySelector(selector);
      return el ? getComputedStyle(el).viewTransitionName : "";
    };
    if (!window.__siteCheckTransitionObserver) {
      window.__siteCheckTransitionObserver = new MutationObserver(() => {
        const cur = window.__siteCheckPageTransition;
        if (!cur || document.documentElement.dataset.pageTransition === undefined) return;
        cur.seen = true;
        if (document.documentElement.dataset.sharedTransition !== undefined) {
          cur.sharedDuring = true;
        }
        cur.mainNameDuring = activeStageName();
        cur.dockNameDuring = readVtn('[data-slot="public-dock"]');
        cur.chatNameDuring = readVtn("#agent-chat-root");
      });
      window.__siteCheckTransitionObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-page-transition", "data-shared-transition"],
      });
    }
    if (!window.__siteCheckOrigAnimate) {
      window.__siteCheckOrigAnimate = document.documentElement.animate.bind(
        document.documentElement,
      );
      document.documentElement.animate = (keyframes, options) => {
        const frames = Array.isArray(keyframes) ? keyframes : [keyframes];
        const cur = window.__siteCheckPageTransition;
        if (cur) {
          cur.animations.push({
            pseudo: options?.pseudoElement ?? "",
            duration: options?.duration ?? 0,
            first: frames[0],
            last: frames[frames.length - 1],
          });
        }
        return window.__siteCheckOrigAnimate(keyframes, options);
      };
    }
    const nativeVT = (window.__siteCheckNativeStartVT ??=
      document.startViewTransition.bind(document));
    document.startViewTransition = (arg) => {
      const vt = nativeVT(arg);
      void vt.ready.then(() => {
        queueMicrotask(() => {
          const cur = window.__siteCheckPageTransition;
          if (!cur || document.documentElement.dataset.pageTransition === undefined) return;
          cur.dockZDuring = getComputedStyle(
            document.documentElement,
            "::view-transition-group(public-dock)",
          ).zIndex;
          cur.readyGroups = document
            .getAnimations()
            .map((a) => (a.effect && "pseudoElement" in a.effect ? a.effect.pseudoElement : null))
            .filter(Boolean);
        });
      });
      return vt;
    };
  });
}

async function runObservedThemeToggle(page, targetDark) {
  await page.evaluate(() => {
    const record = {
      mainNameDuring: "",
      dockNameDuring: "",
      chatNameDuring: "",
      cardNameDuring: "",
      groups: [],
    };
    window.__siteCheckThemeTransition = record;
    const nativeVT = (window.__siteCheckNativeStartVT ??=
      document.startViewTransition.bind(document));
    document.startViewTransition = (arg) => {
      const vt = nativeVT(arg);
      void vt.ready.then(() => {
        const vtn = (sel) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).viewTransitionName : "";
        };
        record.mainNameDuring = vtn('[data-slot="public-main"]');
        record.dockNameDuring = vtn('[data-slot="public-dock"]');
        record.chatNameDuring = vtn("#agent-chat-root");
        record.cardNameDuring = vtn("main [data-slot='card']");
        record.groups = document
          .getAnimations()
          .map((a) => (a.effect && "pseudoElement" in a.effect ? a.effect.pseudoElement : null))
          .filter(Boolean);
      });
      return vt;
    };
  });
  await page.click("#theme-toggle");
  await page.waitForFunction(
    (expectDark) =>
      document.documentElement.classList.contains("dark") === expectDark &&
      !document.documentElement.dataset.beuiVt,
    targetDark,
    { timeout: 3000 },
  );
  return page.evaluate(() => {
    if (window.__siteCheckNativeStartVT) {
      document.startViewTransition = window.__siteCheckNativeStartVT;
    }
    return window.__siteCheckThemeTransition;
  });
}

function readPageTransitionProbe(page) {
  return page.evaluate(() => {
    const record = window.__siteCheckPageTransition;
    const pick = (pseudo) => record.animations.findLast((entry) => entry.pseudo === pseudo) ?? null;
    const main = document.querySelector('[data-slot="public-main"]');
    const dock = document.querySelector('[data-slot="public-dock"]');
    return {
      seen: record.seen,
      sharedDuring: record.sharedDuring,
      mainNameDuring: record.mainNameDuring,
      mainNameNow: main ? getComputedStyle(main).viewTransitionName : "",
      dockNameDuring: record.dockNameDuring,
      dockNameNow: dock ? getComputedStyle(dock).viewTransitionName : "",
      chatNameDuring: record.chatNameDuring,
      dockZDuring: record.dockZDuring,
      sidebarName: document.querySelector("aside")?.style.viewTransitionName ?? "",
      dockName: dock?.style.viewTransitionName ?? "",
      staleRouteWrapper: document.querySelectorAll("main [data-transition-dir]").length,
      readyGroups: record.readyGroups,
      group: pick("::view-transition-group(page-transition)"),
      old: pick("::view-transition-old(page-transition)"),
      fresh: pick("::view-transition-new(page-transition)"),
    };
  });
}

async function checkCossThemeAndSearch() {
  await page.locator(".search-result-card").first().waitFor({ state: "visible", timeout: 8000 });
  check("coss ui：动态搜索结果渲染", true);

  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.click("#theme-toggle");
  await page.waitForFunction(
    () =>
      document.documentElement.classList.contains("dark") &&
      !document.documentElement.dataset.beuiVt,
    { timeout: 3000 },
  );
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(
    "coss ui：主题切换按钮切换深色模式",
    darkBg !== lightBg,
    `light=${lightBg} -> dark=${darkBg}`,
  );
  await page.screenshot({ path: "screenshots/site-搜索页深色模式.png" });
  await page.click("#theme-toggle");
  await page.waitForFunction(
    () =>
      !document.documentElement.classList.contains("dark") &&
      !document.documentElement.dataset.beuiVt,
    { timeout: 3000 },
  );
}

try {
  await visit("/", "首页");
  await expectText("首页", "巡检站长");
  await expectText("首页", "这是一段用于全站巡检的关于页介绍。");
  await expectText("首页", "葡萄种植指南");
  await expectText("首页", "PI 终端助手");
  const headerCount = await page.locator("header").count();
  check("首页：顶栏 header 已移除", headerCount === 0, `header count=${headerCount}`);
  const homeTocCount = await page.locator("[data-article-toc]").count();
  check("首页：不渲染左侧文章目录卡片", homeTocCount === 0, `toc count=${homeTocCount}`);

  const dock = page.locator('[data-slot="public-dock"]');
  const dockVisible = await dock.isVisible();
  const dockRect = dockVisible
    ? await dock.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      })
    : null;
  check(
    "首页：底部悬浮 Dock 可见且位于视口下半区",
    Boolean(dockVisible && dockRect && dockRect.bottom > 600),
    dockRect ? `top=${Math.round(dockRect.top)}, bottom=${Math.round(dockRect.bottom)}` : "不可见",
  );

  const navLabels = await page
    .locator('nav[aria-label="主导航"] a')
    .evaluateAll((els) => els.map((el) => (el.textContent || "").trim()));
  const navIconCount = await page.locator('nav[aria-label="主导航"] a svg').count();
  check(
    "底部 Dock 导航顺序与图标：首页 / 归档 / 关于 / 图库",
    JSON.stringify(navLabels) === JSON.stringify(["首页", "归档", "关于", "图库"]) &&
      navIconCount === 4,
    `${navLabels.join(" -> ")} (svg=${navIconCount})`,
  );

  // Expandable Dock nav & search resting / hover / click verification
  const restingDockWidths = await page.evaluate(() => {
    const links = Array.from(document.querySelectorAll('nav[aria-label="主导航"] a'));
    const tabs = links.map((a) => ({
      label: (a.textContent || "").trim(),
      width: Math.round(a.getBoundingClientRect().width),
      expanded: a.hasAttribute("data-expanded"),
      current: a.getAttribute("aria-current") === "page",
    }));
    const searchEl = document.querySelector('[data-slot="dock-search"]');
    return {
      tabs,
      searchWidth: searchEl ? Math.round(searchEl.getBoundingClientRect().width) : 0,
      searchExpanded: Boolean(searchEl?.hasAttribute("data-expanded")),
    };
  });
  check(
    "底部 Dock 常态：仅选中项展开文字，未选中项与搜索为纯图标",
    restingDockWidths.tabs.length === 4 &&
      restingDockWidths.tabs[0].current &&
      restingDockWidths.tabs[0].expanded &&
      restingDockWidths.tabs[0].width > 56 &&
      restingDockWidths.tabs.slice(1).every((t) => !t.expanded && t.width <= 42) &&
      !restingDockWidths.searchExpanded &&
      restingDockWidths.searchWidth <= 42,
    `${restingDockWidths.tabs.map((t) => `${t.label}:${t.width}px`).join(" ")} | search:${restingDockWidths.searchWidth}px`,
  );

  const archiveNavLink = page.locator('nav[aria-label="主导航"] a', { hasText: "归档" });
  await archiveNavLink.hover();
  await page.waitForFunction(
    () => {
      const link = Array.from(document.querySelectorAll('nav[aria-label="主导航"] a')).find(
        (el) => (el.textContent || "").trim() === "归档",
      );
      return Boolean(link && link.getBoundingClientRect().width > 56);
    },
    { timeout: 3000 },
  );
  await page.waitForTimeout(260);
  await page.screenshot({ path: "screenshots/site-Dock悬停展开.png" });
  const hoveredArchiveWidth = await archiveNavLink.evaluate((el) =>
    Math.round(el.getBoundingClientRect().width),
  );
  await page.mouse.move(10, 10);
  await page.waitForFunction(
    () => {
      const link = Array.from(document.querySelectorAll('nav[aria-label="主导航"] a')).find(
        (el) => (el.textContent || "").trim() === "归档",
      );
      return Boolean(link && link.getBoundingClientRect().width <= 42);
    },
    { timeout: 3000 },
  );
  check(
    "底部 Dock 悬停：未选中项悬停单项展开、移出收起",
    hoveredArchiveWidth > 56,
    `hover=${hoveredArchiveWidth}px`,
  );

  const dockSearch = page.locator('[data-slot="dock-search"]');
  await dockSearch.hover();
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[data-slot="dock-search"]');
      return Boolean(el && el.getBoundingClientRect().width > 120);
    },
    { timeout: 3000 },
  );
  await page.waitForTimeout(260);
  await page.screenshot({ path: "screenshots/site-Dock搜索展开.png" });
  await dockSearch.locator('button[type="submit"]').click();
  const searchFocused = await dockSearch
    .locator('input[name="q"]')
    .evaluate((el) => document.activeElement === el);
  const stayedOnHome = new URL(page.url()).pathname === "/";
  await page.keyboard.press("Escape");
  await page.mouse.move(10, 10);
  await page.waitForFunction(
    () => {
      const el = document.querySelector('[data-slot="dock-search"]');
      return Boolean(el && el.getBoundingClientRect().width <= 42);
    },
    { timeout: 3000 },
  );
  check(
    "底部 Dock 搜索：悬停/点击展开并聚焦输入框、空词不误提交、Esc 收起",
    searchFocused && stayedOnHome,
    `focused=${searchFocused}, stayedOnHome=${stayedOnHome}`,
  );
  const placeholderImgCount = await page.locator('img[src*="placeholder"]').count();
  check(
    "首页：无封面内容不渲染默认占位图",
    placeholderImgCount === 0,
    `placeholder img count=${placeholderImgCount}`,
  );
  const primaryHeroCtaCount = await page.locator('[data-slot="primary-hero-cta"]').count();
  check(
    "首页：「浏览项目」按钮已移除扩展动效（使用标准 Button）",
    primaryHeroCtaCount === 0,
    `primary-hero-cta count=${primaryHeroCtaCount}`,
  );
  const footerCount = await page.locator("footer").count();
  check("首页：无底部 footer 横条", footerCount === 0, `footer count=${footerCount}`);

  const homeProjectDesktopLight = await inspectHomeProjectCard(page, "PI 终端助手");
  check(
    "首页（1280×720 浅色）：项目双链接与标签同行、紧凑单行省略截断且无旧「演示」文案",
    isSeededPiProjectCardValid(homeProjectDesktopLight),
    JSON.stringify(homeProjectDesktopLight),
  );
  await page.screenshot({ path: "screenshots/site-首页项目链接桌面.png" });

  const themeTransition = await runObservedThemeToggle(page, true);
  check(
    "主题切换 circle-blur：主列、Dock 与 AI 浮窗均不带 view-transition-name，整页随圆形扩散同步变色",
    themeTransition.mainNameDuring === "none" &&
      themeTransition.dockNameDuring === "none" &&
      themeTransition.chatNameDuring === "none" &&
      themeTransition.groups.includes("::view-transition-new(root)") &&
      !themeTransition.groups.some((group) => group.includes("(page-transition)")),
    `mainName=${themeTransition.mainNameDuring}, dockName=${themeTransition.dockNameDuring}, chatName=${themeTransition.chatNameDuring}, groups=${JSON.stringify(themeTransition.groups)}`,
  );

  await page.mouse.move(10, 10);
  const homeProjectDesktopDark = await inspectHomeProjectCard(page, "PI 终端助手");
  check(
    "首页（1280×720 深色）：项目双链接与标签同行、紧凑单行截断正常且无溢出",
    isSeededPiProjectCardValid(homeProjectDesktopDark),
    JSON.stringify(homeProjectDesktopDark),
  );
  await page.screenshot({ path: "screenshots/site-首页项目链接深色.png" });
  await page.click("#theme-toggle");
  await page.waitForFunction(
    () =>
      !document.documentElement.classList.contains("dark") &&
      !document.documentElement.dataset.beuiVt,
    { timeout: 3000 },
  );
  await page.mouse.move(10, 10);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));
  const homeProjectMobile = await inspectHomeProjectCard(page, "PI 终端助手");
  check(
    "首页（375×812 移动端）：项目双链接同行紧凑单行截断且不撑破卡片与视口",
    isSeededPiProjectCardValid(homeProjectMobile, { requireSingleRowWithTags: false }),
    JSON.stringify(homeProjectMobile),
  );
  await page.screenshot({ path: "screenshots/site-首页项目链接移动端.png" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));

  await page.locator('#home-type-filters button[data-filter="article"]').click();
  await page.waitForURL((url) => url.searchParams.get("type") === "article", { timeout: 5000 });
  const feedMotion = await page.locator("#home-feed-panel").evaluate((el) => ({
    dir: el.getAttribute("data-transition-dir"),
    animationName: getComputedStyle(el).animationName,
  }));
  check(
    "首页筛选切换向下飞入过渡：全部 -> 文章为 down",
    feedMotion.dir === "down" && feedMotion.animationName === "public-main-enter-down",
    `dir=${feedMotion.dir}, animation=${feedMotion.animationName}`,
  );

  await page.evaluate(() => {
    window.__siteCheckDockToken = "dock-spa-alive";
  });
  await installPageTransitionProbe(page);
  await page.locator('nav[aria-label="主导航"] a', { hasText: "归档" }).click();
  await page.waitForURL((url) => url.pathname === "/archive", { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const routeTransition = await readPageTransitionProbe(page);
  check(
    "页面切换 stack 过渡：首页 -> 归档锁定固定舞台、Dock 与 AI 浮窗置顶、旧页后退压暗且新页以卡片堆叠方式短距落下",
    routeTransition.seen &&
      routeTransition.mainNameDuring === "page-transition" &&
      routeTransition.mainNameNow === "none" &&
      routeTransition.dockNameDuring === "public-dock" &&
      routeTransition.dockNameNow === "none" &&
      routeTransition.chatNameDuring === "public-agent-chat" &&
      routeTransition.dockZDuring === "2" &&
      routeTransition.sidebarName === "" &&
      routeTransition.dockName === "" &&
      routeTransition.staleRouteWrapper === 0 &&
      routeTransition.group?.duration === 360 &&
      routeTransition.group?.first?.height === "704px" &&
      routeTransition.group?.last?.height === "704px" &&
      routeTransition.old?.last?.transform === "translateY(-8px) scale(0.96)" &&
      routeTransition.old?.last?.opacity === 0.6 &&
      routeTransition.old?.duration === 360 &&
      routeTransition.fresh?.first?.transform === "translateY(32px) scale(0.985)" &&
      routeTransition.fresh?.first?.opacity === 0 &&
      routeTransition.fresh?.last?.transform === "translateY(0px) scale(1)" &&
      routeTransition.fresh?.duration === 360,
    `seen=${routeTransition.seen}, stageH=${routeTransition.group?.first?.height}, dockZ=${routeTransition.dockZDuring}, old=${JSON.stringify(routeTransition.old?.last)}, new=${JSON.stringify(routeTransition.fresh?.first)}`,
  );
  await page.mouse.move(10, 10);
  await page.waitForFunction(
    () => {
      const links = Array.from(document.querySelectorAll('nav[aria-label="主导航"] a'));
      const home = links.find((el) => (el.textContent || "").trim() === "首页");
      const archive = links.find((el) => (el.textContent || "").trim() === "归档");
      return Boolean(
        home &&
        archive &&
        home.getBoundingClientRect().width <= 40 &&
        archive.getBoundingClientRect().width >= 62,
      );
    },
    { timeout: 3000 },
  );
  await page.waitForTimeout(220);
  const afterSwitchWidths = await page.evaluate(() =>
    Array.from(document.querySelectorAll('nav[aria-label="主导航"] a')).map((a) => ({
      label: (a.textContent || "").trim(),
      width: Math.round(a.getBoundingClientRect().width),
      current: a.getAttribute("aria-current") === "page",
    })),
  );
  check(
    "底部 Dock 点击切换：归档保持展开、首页收起为纯图标",
    afterSwitchWidths[0].width <= 42 &&
      afterSwitchWidths[1].current &&
      afterSwitchWidths[1].width > 56,
    afterSwitchWidths.map((t) => `${t.label}:${t.width}px`).join(" "),
  );

  await installPageTransitionProbe(page);
  await page.locator('nav[aria-label="主导航"] a', { hasText: "关于" }).click();
  await page.waitForURL((url) => url.pathname === "/about", { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const toAboutTransition = await readPageTransitionProbe(page);
  check(
    "Dock 切至矮页（归档 -> 关于）：舞台仍为 704px，新页只短距落下 32px / 360ms",
    toAboutTransition.seen &&
      toAboutTransition.group?.first?.height === "704px" &&
      toAboutTransition.fresh?.first?.transform === "translateY(32px) scale(0.985)" &&
      toAboutTransition.fresh?.duration === 360,
    `stageH=${toAboutTransition.group?.first?.height}, new=${JSON.stringify(toAboutTransition.fresh?.first)}`,
  );

  await page.locator('nav[aria-label="主导航"] a', { hasText: "图库" }).click();
  await page.waitForURL((url) => url.pathname === "/gallery", { timeout: 5000 });
  await page.mouse.move(10, 10);
  await page.waitForTimeout(340);
  const dockMultiHop = await page.evaluate(() => {
    const ind = document.querySelector('[data-slot="dock-nav-tabs"] [data-tabs-indicator]');
    const active = document.querySelector('[data-slot="dock-nav-tab"][data-active]');
    const ir = ind?.getBoundingClientRect();
    const ar = active?.getBoundingClientRect();
    return {
      spaAlive: window.__siteCheckDockToken === "dock-spa-alive",
      hydrationPending: window.__TSR_HYDRATION_PENDING__ === true,
      dLeft: ir && ar ? Math.abs(ir.left - ar.left) : 999,
      dWidth: ir && ar ? Math.abs(ir.width - ar.width) : 999,
    };
  });
  check(
    "底部 Dock 多跳切换：无整页重载且药丸指示器精准对齐激活项",
    dockMultiHop.spaAlive &&
      !dockMultiHop.hydrationPending &&
      dockMultiHop.dLeft <= 2 &&
      dockMultiHop.dWidth <= 2,
    `spa=${dockMultiHop.spaAlive}, pending=${dockMultiHop.hydrationPending}, dL=${dockMultiHop.dLeft.toFixed(1)}, dW=${dockMultiHop.dWidth.toFixed(1)}`,
  );

  await installPageTransitionProbe(page);
  await page.locator('[data-slot="dock-search"] button[type="submit"]').click();
  await page.locator('[data-slot="dock-search"] input[name="q"]').fill("葡萄");
  await page.locator('[data-slot="dock-search"] input[name="q"]').press("Enter");
  await page.waitForURL((url) => url.pathname === "/search", { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const dockSearchTransition = await readPageTransitionProbe(page);
  const dockSearchSpaAlive = await page.evaluate(
    () => window.__siteCheckDockToken === "dock-spa-alive",
  );
  check(
    "底部 Dock 搜索提交：走 SPA 路由且播统一短距 stack 过渡",
    dockSearchSpaAlive &&
      dockSearchTransition.seen &&
      dockSearchTransition.group?.first?.height === "704px" &&
      dockSearchTransition.fresh?.first?.transform === "translateY(32px) scale(0.985)",
    `spa=${dockSearchSpaAlive}, stageH=${dockSearchTransition.group?.first?.height}, new=${JSON.stringify(dockSearchTransition.fresh?.first)}`,
  );

  check(
    "多数字编号链接：文章与项目均生成 YYYYMMDDNN 编号路径",
    /^\/articles\/\d{10,}$/.test(grapeHref) &&
      /^\/articles\/\d{10,}$/.test(evalHref) &&
      /^\/articles\/\d{10,}$/.test(tocHref) &&
      /^\/projects\/\d{10,}$/.test(piHref),
    `grape=${grapeHref}, eval=${evalHref}, toc=${tocHref}, pi=${piHref}`,
  );
  const sidebarRssRemoved = await page.evaluate(() => ({
    hasRssLink: Boolean(document.querySelector('aside a[href="/rss.xml"]')),
    hasRssHead: Boolean(document.querySelector('link[type="application/rss+xml"]')),
    hasAboutLink: Boolean(document.querySelector('aside a[href="/about"]')),
  }));
  check(
    "侧栏与 Head：已移除 RSS 入口，仅保留「关于」",
    !sidebarRssRemoved.hasRssLink &&
      !sidebarRssRemoved.hasRssHead &&
      sidebarRssRemoved.hasAboutLink,
    JSON.stringify(sidebarRssRemoved),
  );
  await visit("/", "首页");
  await expectText("首页", "葡萄种植指南");
  await installPageTransitionProbe(page);
  await page.locator(`main a[href="${grapeHref}"]`).first().click();
  await page.waitForURL((url) => url.pathname === grapeHref, { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const forwardShared = await readPageTransitionProbe(page);
  const forwardCard = await page.evaluate(() => {
    const card = document.querySelector("main [data-slot='card']");
    return {
      vtShared: card?.getAttribute("data-vt-shared") ?? "",
      cardComputedAtRest: card ? getComputedStyle(card).viewTransitionName : "",
      dockCount: document.querySelectorAll('[data-slot="public-dock"]').length,
    };
  });
  check(
    "共享形变：首页点文章卡片进入详情，双端配对 pt-card 并在结束后清空计算过渡名",
    forwardShared.seen &&
      forwardShared.sharedDuring &&
      forwardShared.readyGroups.includes("::view-transition-old(pt-card)") &&
      forwardShared.readyGroups.includes("::view-transition-new(pt-card)") &&
      forwardCard.vtShared === "card" &&
      forwardCard.cardComputedAtRest === "none" &&
      forwardShared.fresh?.first?.transform === "translateY(32px) scale(0.985)",
    `seen=${forwardShared.seen}, shared=${forwardShared.sharedDuring}, rest=${forwardCard.cardComputedAtRest}, groups=${JSON.stringify(forwardShared.readyGroups)}`,
  );
  check("文章详情：底部 Dock 已隐藏", forwardCard.dockCount === 0, `dock=${forwardCard.dockCount}`);

  await installPageTransitionProbe(page);
  await page.goBack();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const backShared = await readPageTransitionProbe(page);
  const backSharedNodes = await page.evaluate(
    () => document.querySelectorAll("main [data-vt-shared]").length,
  );
  check(
    "共享形变：浏览器 Back 回到首页触发反向过渡与双端 pt-card 配对，且不残留共享过渡名",
    backShared.seen &&
      backShared.sharedDuring &&
      backShared.readyGroups.includes("::view-transition-old(pt-card)") &&
      backShared.readyGroups.includes("::view-transition-new(pt-card)") &&
      backSharedNodes === 0 &&
      backShared.fresh?.first?.transform === "translateY(-32px) scale(0.985)",
    `seen=${backShared.seen}, sharedNodes=${backSharedNodes}, groups=${JSON.stringify(backShared.readyGroups)}, new=${JSON.stringify(backShared.fresh?.first)}`,
  );

  await page.locator(`main a[href="${grapeHref}"]`).first().click();
  await page.waitForURL((url) => url.pathname === grapeHref, { timeout: 5000 });
  await page.waitForFunction(() => document.documentElement.dataset.pageTransition === undefined, {
    timeout: 3000,
  });
  await installPageTransitionProbe(page);
  await page.locator('nav[aria-label="breadcrumb"] a[href="/"]').click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 5000 });
  await page.waitForFunction(
    () =>
      Boolean(window.__siteCheckPageTransition?.seen) &&
      document.documentElement.dataset.pageTransition === undefined,
    { timeout: 3000 },
  );
  const detailToHome = await readPageTransitionProbe(page);
  check(
    "文章详情点面包屑回首页：触发反向 pt-card 共享过渡",
    detailToHome.seen && detailToHome.sharedDuring,
    `seen=${detailToHome.seen}, shared=${detailToHome.sharedDuring}`,
  );

  await visit("/articles", "文章列表");
  await expectText("文章列表", "葡萄种植指南");

  await visit(grapeHref, "文章详情");
  await expectText("文章详情", "阳光充足");
  const grapeTocCount = await page.locator("[data-article-toc]").count();
  check(
    "无标题文章详情：不渲染左侧文章目录卡片",
    grapeTocCount === 0,
    `toc count=${grapeTocCount}`,
  );
  await visit("/articles/local-grape", "旧文章链接兼容");
  await expectText("旧文章链接兼容", "阳光充足");

  await visit(evalHref, "文章详情 Markdown 回归");
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.evaluate(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
  });
  await page.locator("#back-to-top").waitFor({ state: "visible", timeout: 4000 });
  await page.waitForFunction(
    () => {
      const el = document.getElementById("back-to-top");
      if (!el || getComputedStyle(el).opacity !== "1") return false;
      const rect = el.getBoundingClientRect();
      const targetBottom = window.innerHeight - 76;
      return Math.abs(rect.bottom - targetBottom) <= 2;
    },
    undefined,
    { timeout: 4000 },
  );
  const backToTopRects = await page.evaluate(() => {
    const topBtn = document.getElementById("back-to-top")?.getBoundingClientRect();
    const fab = document.getElementById("agent-chat-fab")?.getBoundingClientRect();
    return {
      scrollY: Math.round(window.scrollY),
      dockCount: document.querySelectorAll('[data-slot="public-dock"]').length,
      overlap: Boolean(topBtn && fab && topBtn.bottom > fab.top),
      gap: topBtn && fab ? Math.round(fab.top - topBtn.bottom) : -1,
      topBottom: topBtn ? Math.round(topBtn.bottom) : -1,
      fabTop: fab ? Math.round(fab.top) : -1,
    };
  });
  await page.screenshot({ path: "screenshots/site-文章详情无Dock.png" });
  await page.click("#back-to-top");
  await page.waitForFunction(() => window.scrollY <= 5, { timeout: 5000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  check(
    "回到顶部按钮：文章详情滚动后浮现、不遮挡 AI 按钮并可平滑回顶",
    backToTopRects.scrollY > 240 && backToTopRects.dockCount === 0 && !backToTopRects.overlap,
    JSON.stringify(backToTopRects),
  );
  await page.evaluate(() => document.fonts.ready);
  const mdLight = await page.evaluate(() => {
    const article = document.querySelector("article#article-content");
    const inlineCode = article?.querySelector("li code");
    const mathBlock = article?.querySelector(".markdown-math-block");
    const hljsKeyword = article?.querySelector("pre code.hljs.language-ts .hljs-keyword");
    const beforeContent = inlineCode ? getComputedStyle(inlineCode, "::before").content : "";
    const afterContent = inlineCode ? getComputedStyle(inlineCode, "::after").content : "";
    const codeBg = inlineCode ? getComputedStyle(inlineCode).backgroundColor : "";
    const text = article?.innerText ?? "";
    const loadedFonts = Array.from(document.fonts)
      .filter((font) => font.status === "loaded")
      .map((font) => font.family);
    return {
      hasInlineCode: Boolean(inlineCode),
      beforeContent,
      afterContent,
      codeBg,
      katexCount: article?.querySelectorAll(".katex").length ?? 0,
      hasDisplayMath: Boolean(mathBlock?.querySelector(".katex-display")),
      hasTaskCheckbox: Boolean(article?.querySelector('input.task-list-checkbox[type="checkbox"]')),
      hasRawLatex: text.includes("$k$") || text.includes("$0.75^3") || text.includes("$\\tau$"),
      keywordColor: hljsKeyword ? getComputedStyle(hljsKeyword).color : "",
      hasKatexFont: loadedFonts.some((family) => family.includes("KaTeX")),
    };
  });
  check(
    "文章详情：行内代码无自动反引号且带芯片底色，KaTeX 公式、代码高亮与任务列表正常渲染",
    mdLight.hasInlineCode &&
      mdLight.beforeContent === "none" &&
      mdLight.afterContent === "none" &&
      mdLight.codeBg !== "rgba(0, 0, 0, 0)" &&
      mdLight.katexCount >= 7 &&
      mdLight.hasDisplayMath &&
      mdLight.hasTaskCheckbox &&
      !mdLight.hasRawLatex &&
      mdLight.keywordColor.length > 0 &&
      mdLight.hasKatexFont,
    JSON.stringify(mdLight),
  );
  await page.screenshot({ path: "screenshots/site-markdown-渲染桌面.png", fullPage: true });
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  const mdDarkKeywordColor = await page.evaluate(() => {
    const el = document.querySelector("article#article-content pre code.hljs .hljs-keyword");
    return el ? getComputedStyle(el).color : "";
  });
  check(
    "文章详情：深色模式代码高亮配色自动切换",
    mdDarkKeywordColor.length > 0 && mdDarkKeywordColor !== mdLight.keywordColor,
    `light=${mdLight.keywordColor}, dark=${mdDarkKeywordColor}`,
  );
  await page.screenshot({ path: "screenshots/site-markdown-渲染深色.png", fullPage: true });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));
  await page.setViewportSize({ width: 375, height: 812 });
  const mdMobile = await page.evaluate(() => {
    const mathBlock = document.querySelector("article#article-content .markdown-math-block");
    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      mathOverflowX: mathBlock ? getComputedStyle(mathBlock).overflowX : "",
    };
  });
  check(
    "文章详情（375×812）：宽块级公式内部横滑且整页无横向溢出",
    mdMobile.docScrollWidth <= mdMobile.innerWidth && mdMobile.mathOverflowX === "auto",
    JSON.stringify(mdMobile),
  );
  await page.screenshot({ path: "screenshots/site-markdown-渲染移动端.png", fullPage: true });
  await page.setViewportSize({ width: 1280, height: 720 });

  await visit(tocHref, "长文详情左侧目录");
  await expectText("长文详情左侧目录", "长文导航与左侧固定目录交互设计实践");
  const inlineTocVisibleDesktop = await page
    .locator('[data-slot="article-inline-toc"]')
    .isVisible();
  const sidebarTocVisibleDesktop = await page.locator("[data-article-toc]").isVisible();
  const tocDesktopInit = await page.evaluate(() => {
    const tocEl = document.querySelector("[data-article-toc]");
    const aside = document.querySelector("aside");
    const tagsCard = Array.from(document.querySelectorAll('aside [data-slot="card"]')).find(
      (el) => (el.querySelector("h2")?.textContent || "").trim() === "标签",
    );
    const tocRect = tocEl?.getBoundingClientRect() ?? null;
    const tagsRect = tagsCard?.getBoundingClientRect() ?? null;
    const tocLinks = Array.from(
      document.querySelectorAll('[data-article-toc] nav[aria-label="文章目录"] a[href^="#"]'),
    );
    const h2Paddings = [];
    const h3Paddings = [];
    for (const link of tocLinks) {
      const id = (link.getAttribute("href") || "").slice(1);
      const target = id ? document.getElementById(id) : null;
      const paddingLeft = Number.parseFloat(getComputedStyle(link).paddingLeft);
      if (target?.tagName === "H2") h2Paddings.push(paddingLeft);
      if (target?.tagName === "H3") h3Paddings.push(paddingLeft);
    }
    const firstHeading = document.querySelector(
      "article#article-content h2, article#article-content h3",
    );
    const activeLinks = Array.from(
      document.querySelectorAll('[data-article-toc] a[aria-current="location"]'),
    );
    return {
      tocSlot: tocEl?.getAttribute("data-slot") ?? "",
      boxShadow: tocEl ? getComputedStyle(tocEl).boxShadow : "",
      backgroundColor: tocEl ? getComputedStyle(tocEl).backgroundColor : "",
      title: (tocEl?.querySelector("h2")?.textContent || "").trim(),
      tocRect: tocRect
        ? {
            left: Number(tocRect.left.toFixed(1)),
            right: Number(tocRect.right.toFixed(1)),
            top: Number(tocRect.top.toFixed(1)),
            bottom: Number(tocRect.bottom.toFixed(1)),
          }
        : null,
      tagsRect: tagsRect
        ? {
            left: Number(tagsRect.left.toFixed(1)),
            right: Number(tagsRect.right.toFixed(1)),
            top: Number(tagsRect.top.toFixed(1)),
            bottom: Number(tagsRect.bottom.toFixed(1)),
          }
        : null,
      linkCount: tocLinks.length,
      maxH2PaddingLeft: h2Paddings.length > 0 ? Math.max(...h2Paddings) : -1,
      minH3PaddingLeft: h3Paddings.length > 0 ? Math.min(...h3Paddings) : -1,
      firstHeadingId: firstHeading?.id ?? "",
      activeCount: activeLinks.length,
      activeHref: activeLinks[0]?.getAttribute("href") ?? "",
      asideInlineVtn: aside?.style.viewTransitionName ?? "",
      asideComputedVtn: aside ? getComputedStyle(aside).viewTransitionName : "",
    };
  });
  check(
    "长文详情（1280×720 浅色）：桌面端隐藏折叠目录，显示左侧「目录」卡片且与标签卡片左右对齐、无阴影、H3 缩进更深且初始高亮首节",
    !inlineTocVisibleDesktop &&
      sidebarTocVisibleDesktop &&
      tocDesktopInit.tocSlot === "card" &&
      tocDesktopInit.boxShadow === "none" &&
      tocDesktopInit.title === "目录" &&
      tocDesktopInit.tocRect !== null &&
      tocDesktopInit.tagsRect !== null &&
      Math.abs(tocDesktopInit.tocRect.left - tocDesktopInit.tagsRect.left) <= 1 &&
      Math.abs(tocDesktopInit.tocRect.right - tocDesktopInit.tagsRect.right) <= 1 &&
      tocDesktopInit.tocRect.top > tocDesktopInit.tagsRect.bottom &&
      tocDesktopInit.linkCount >= 16 &&
      tocDesktopInit.maxH2PaddingLeft >= 0 &&
      tocDesktopInit.minH3PaddingLeft > tocDesktopInit.maxH2PaddingLeft &&
      tocDesktopInit.firstHeadingId.length > 0 &&
      tocDesktopInit.activeCount === 1 &&
      tocDesktopInit.activeHref === `#${tocDesktopInit.firstHeadingId}`,
    JSON.stringify({ inlineTocVisibleDesktop, sidebarTocVisibleDesktop, ...tocDesktopInit }),
  );
  check(
    "长文详情（1280×720）：左侧栏 aside 未设置 viewTransitionName 以保障吸顶正常",
    (tocDesktopInit.asideInlineVtn === "" || tocDesktopInit.asideInlineVtn === "none") &&
      (tocDesktopInit.asideComputedVtn === "" || tocDesktopInit.asideComputedVtn === "none"),
    `inline=${JSON.stringify(tocDesktopInit.asideInlineVtn)}, computed=${JSON.stringify(tocDesktopInit.asideComputedVtn)}`,
  );

  await page.evaluate(() => {
    window.scrollTo({ top: 900, behavior: "instant" });
  });
  await page.waitForFunction(
    (firstId) => {
      const tocEl = document.querySelector("[data-article-toc]");
      const active = document.querySelector('[data-article-toc] a[aria-current="location"]');
      if (!tocEl || !active) return false;
      const top = tocEl.getBoundingClientRect().top;
      return Math.abs(top - 16) <= 2 && active.getAttribute("href") !== `#${firstId}`;
    },
    tocDesktopInit.firstHeadingId,
    { timeout: 4000 },
  );
  const tocMidScroll = await page.evaluate(() => {
    const tocEl = document.querySelector("[data-article-toc]");
    const navEl = tocEl?.querySelector('nav[aria-label="文章目录"]');
    const tagsCard = Array.from(document.querySelectorAll('aside [data-slot="card"]')).find(
      (el) => (el.querySelector("h2")?.textContent || "").trim() === "标签",
    );
    const backToTop = document.getElementById("back-to-top");
    const chatFab = document.getElementById("agent-chat-fab");
    const rectOf = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: Number(r.left.toFixed(1)),
        right: Number(r.right.toFixed(1)),
        top: Number(r.top.toFixed(1)),
        bottom: Number(r.bottom.toFixed(1)),
        width: Number(r.width.toFixed(1)),
        height: Number(r.height.toFixed(1)),
      };
    };
    const overlaps = (a, b) =>
      Boolean(
        a &&
        b &&
        a.width > 0 &&
        a.height > 0 &&
        b.width > 0 &&
        b.height > 0 &&
        !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom),
      );
    const tocRect = rectOf(tocEl);
    const tagsRect = rectOf(tagsCard);
    const backToTopRect =
      backToTop && getComputedStyle(backToTop).opacity !== "0" ? rectOf(backToTop) : null;
    const chatFabRect = rectOf(chatFab);
    const linkHeights = Array.from(navEl?.querySelectorAll("a") ?? []).map((link) =>
      Number(link.getBoundingClientRect().height.toFixed(1)),
    );
    const activeHref =
      document
        .querySelector('[data-article-toc] a[aria-current="location"]')
        ?.getAttribute("href") ?? "";
    return {
      tocRect,
      tagsRect,
      innerHeight: window.innerHeight,
      overlapsBackToTop: overlaps(tocRect, backToTopRect),
      overlapsChatFab: overlaps(tocRect, chatFabRect),
      activeHref,
      navScrollHeight: navEl?.scrollHeight ?? 0,
      navClientHeight: navEl?.clientHeight ?? 0,
      minLinkHeight: linkHeights.length > 0 ? Math.min(...linkHeights) : 0,
    };
  });
  check(
    "长文详情（滚至 900px）：目录卡片吸顶 16px、不遮挡标签与右下角浮标、高亮同步更新且内部可滚无压扁",
    tocMidScroll.tocRect !== null &&
      tocMidScroll.tagsRect !== null &&
      Math.abs(tocMidScroll.tocRect.top - 16) <= 2 &&
      tocMidScroll.tagsRect.bottom <= tocMidScroll.tocRect.top + 1 &&
      tocMidScroll.tocRect.bottom <= tocMidScroll.innerHeight + 1 &&
      !tocMidScroll.overlapsBackToTop &&
      !tocMidScroll.overlapsChatFab &&
      tocMidScroll.activeHref.length > 1 &&
      tocMidScroll.activeHref !== `#${tocDesktopInit.firstHeadingId}` &&
      tocMidScroll.navScrollHeight > tocMidScroll.navClientHeight &&
      tocMidScroll.minLinkHeight >= 24,
    JSON.stringify(tocMidScroll),
  );

  const sixthTocLink = page
    .locator('[data-article-toc] nav[aria-label="文章目录"] a[href^="#"]')
    .nth(5);
  const sixthHref = (await sixthTocLink.getAttribute("href")) ?? "";
  const sixthHeadingId = sixthHref.replace(/^#/, "");
  await sixthTocLink.click();
  await page.waitForFunction(
    (expectedId) => {
      const heading = document.getElementById(expectedId);
      const active = document.querySelector('[data-article-toc] a[aria-current="location"]');
      if (!heading || !active) return false;
      const top = heading.getBoundingClientRect().top;
      return active.getAttribute("href") === `#${expectedId}` && top >= 10 && top <= 120;
    },
    sixthHeadingId,
    { timeout: 5000 },
  );
  await page.waitForTimeout(300);
  const tocAfterClick = await page.evaluate((expectedId) => {
    const heading = document.getElementById(expectedId);
    const active = document.querySelector('[data-article-toc] a[aria-current="location"]');
    return {
      headingTop: heading ? Number(heading.getBoundingClientRect().top.toFixed(1)) : -999,
      activeHref: active?.getAttribute("href") ?? "",
    };
  }, sixthHeadingId);
  check(
    "长文详情（点击第 6 个目录项）：目标标题平滑落入顶部阅读带且高亮同步切换",
    sixthHeadingId.length > 0 &&
      tocAfterClick.headingTop >= 10 &&
      tocAfterClick.headingTop <= 120 &&
      tocAfterClick.activeHref === `#${sixthHeadingId}`,
    JSON.stringify({ sixthHeadingId, ...tocAfterClick }),
  );
  await page.screenshot({ path: "screenshots/site-文章目录侧栏桌面.png" });

  const tocLightTheme = await page.evaluate(() => {
    const tocEl = document.querySelector("[data-article-toc]");
    const activeLink = document.querySelector('[data-article-toc] a[aria-current="location"]');
    return {
      backgroundColor: tocEl ? getComputedStyle(tocEl).backgroundColor : "",
      activeLinkColor: activeLink ? getComputedStyle(activeLink).color : "",
    };
  });
  const tocLightBg = tocLightTheme.backgroundColor || tocDesktopInit.backgroundColor;
  const lightActiveLinkColor = tocLightTheme.activeLinkColor;

  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await page.waitForFunction(
    ({ lightBg, lightColor }) => {
      const tocEl = document.querySelector("[data-article-toc]");
      const heading = document.querySelector("[data-article-toc] h2");
      const activeLink = document.querySelector('[data-article-toc] a[aria-current="location"]');
      const links = Array.from(document.querySelectorAll("[data-article-toc] a"));
      if (!tocEl || !heading || !activeLink || links.length === 0) return false;
      const darkBg = getComputedStyle(tocEl).backgroundColor;
      const headingColor = getComputedStyle(heading).color;
      const activeColor = getComputedStyle(activeLink).color;
      const allTransitionsSettled = links.every((el) => el.getAnimations().length === 0);
      return (
        darkBg.length > 0 &&
        darkBg !== lightBg &&
        headingColor.length > 0 &&
        activeColor === headingColor &&
        activeColor !== lightColor &&
        allTransitionsSettled
      );
    },
    { lightBg: tocLightBg, lightColor: lightActiveLinkColor },
    { timeout: 3000 },
  );
  const tocDarkTheme = await page.evaluate(() => {
    const tocEl = document.querySelector("[data-article-toc]");
    const heading = document.querySelector("[data-article-toc] h2");
    const activeLink = document.querySelector('[data-article-toc] a[aria-current="location"]');
    return {
      darkBg: tocEl ? getComputedStyle(tocEl).backgroundColor : "",
      darkHeadingColor: heading ? getComputedStyle(heading).color : "",
      darkActiveLinkColor: activeLink ? getComputedStyle(activeLink).color : "",
    };
  });
  const tocDarkBg = tocDarkTheme.darkBg;
  const { darkHeadingColor, darkActiveLinkColor } = tocDarkTheme;
  check(
    "长文详情（1280×720 深色）：目录卡片底色与当前项文字颜色随深色令牌完成切换",
    tocDarkBg.length > 0 &&
      tocLightBg.length > 0 &&
      tocDarkBg !== tocLightBg &&
      darkActiveLinkColor.length > 0 &&
      darkActiveLinkColor === darkHeadingColor &&
      darkActiveLinkColor !== lightActiveLinkColor,
    JSON.stringify({
      tocLightBg,
      tocDarkBg,
      lightActiveLinkColor,
      darkActiveLinkColor,
      darkHeadingColor,
    }),
  );
  await page.screenshot({ path: "screenshots/site-文章目录侧栏深色.png" });
  await page.evaluate(() => document.documentElement.classList.remove("dark"));

  await page.setViewportSize({ width: 375, height: 812 });
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForFunction(
    () => {
      const backToTop = document.getElementById("back-to-top");
      if (!backToTop) return true;
      const style = getComputedStyle(backToTop);
      return (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number.parseFloat(style.opacity) === 0
      );
    },
    undefined,
    { timeout: 3000 },
  );
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())));
  const sidebarTocVisibleMobile = await page.locator("[data-article-toc]").isVisible();
  const inlineTocVisibleMobile = await page.locator('[data-slot="article-inline-toc"]').isVisible();
  const tocMobileMetrics = await page.evaluate(() => {
    const inlineEl = document.querySelector('[data-slot="article-inline-toc"]');
    const contentEl = document.getElementById("article-content");
    const inlineRect = inlineEl?.getBoundingClientRect() ?? null;
    const contentRect = contentEl?.getBoundingClientRect() ?? null;
    return {
      inlineBottom: inlineRect ? Number(inlineRect.bottom.toFixed(1)) : -1,
      contentTop: contentRect ? Number(contentRect.top.toFixed(1)) : -1,
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  check(
    "长文详情（375×812 移动端）：隐藏侧栏目录卡片、正文上方显示折叠目录且零横向溢出",
    !sidebarTocVisibleMobile &&
      inlineTocVisibleMobile &&
      tocMobileMetrics.inlineBottom >= 0 &&
      tocMobileMetrics.contentTop >= 0 &&
      tocMobileMetrics.inlineBottom <= tocMobileMetrics.contentTop + 1 &&
      tocMobileMetrics.docScrollWidth <= tocMobileMetrics.innerWidth,
    JSON.stringify({ sidebarTocVisibleMobile, inlineTocVisibleMobile, ...tocMobileMetrics }),
  );
  await page.screenshot({ path: "screenshots/site-文章目录移动端.png" });
  await page.setViewportSize({ width: 1280, height: 720 });

  await visit("/projects", "项目列表");
  await expectText("项目列表", "PI 终端助手");

  await visit(piHref, "项目详情");
  const projectDockCount = await page.locator('[data-slot="public-dock"]').count();
  check("项目详情：底部 Dock 已隐藏", projectDockCount === 0, `dock=${projectDockCount}`);
  const publicTableCheck = await page.evaluate(() => {
    const wrap = document.querySelector("article .markdown-table-wrap");
    const headers = Array.from(wrap?.querySelectorAll("thead th") ?? []).map((el) =>
      (el.textContent || "").trim(),
    );
    const rows = wrap?.querySelectorAll("tbody tr").length ?? 0;
    const inlineCodeInCell = wrap?.querySelector("tbody td code")?.textContent?.trim() ?? "";
    const rightAlign = wrap?.querySelector("thead th:last-child")?.getAttribute("style") ?? "";
    return {
      hasWrap: wrap !== null,
      overflowX: wrap ? getComputedStyle(wrap).overflowX : "",
      headers,
      rows,
      inlineCodeInCell,
      rightAlign,
    };
  });
  check(
    "项目详情：前台渲染 Markdown 表格且支持对齐、行内代码管道与横滑容器",
    publicTableCheck.hasWrap &&
      publicTableCheck.overflowX === "auto" &&
      JSON.stringify(publicTableCheck.headers) ===
        JSON.stringify(["模块", "技术选型", "运行环境", "观测指标"]) &&
      publicTableCheck.rows === 3 &&
      publicTableCheck.inlineCodeInCell === "SQLite | Drizzle ORM" &&
      publicTableCheck.rightAlign.includes("text-align:right"),
    JSON.stringify(publicTableCheck),
  );
  const projectDetailLinks = await page.evaluate(() => {
    const header = document.querySelector("main header");
    const githubEl = header?.querySelector('[data-project-link="github"]') ?? null;
    const webEl = header?.querySelector('[data-project-link="web"]') ?? null;
    const metaRow = githubEl?.parentElement ?? webEl?.parentElement ?? null;
    const badges = metaRow ? Array.from(metaRow.querySelectorAll('[data-slot="badge"]')) : [];
    const lastBadge = badges.at(-1) ?? null;
    const tagsEl =
      metaRow && lastBadge
        ? (Array.from(metaRow.children).find((child) => child.contains(lastBadge)) ?? lastBadge)
        : null;
    const tagsRect = tagsEl?.getBoundingClientRect() ?? null;
    const githubRect = githubEl?.getBoundingClientRect() ?? null;
    const webRect = webEl?.getBoundingClientRect() ?? null;
    const inspect = (el) => {
      if (!el) return null;
      const span = el.querySelector(".truncate");
      const rect = el.getBoundingClientRect();
      const spanRect = span?.getBoundingClientRect() ?? null;
      const textOverflow = span ? getComputedStyle(span).textOverflow : "";
      const scrollWidth = span ? span.scrollWidth : 0;
      const clientWidth = span ? span.clientWidth : 0;
      const rawSpanHeight = spanRect ? spanRect.height : 0;
      const truncated = Boolean(span && scrollWidth > clientWidth);
      return {
        tagName: el.tagName,
        href: el.getAttribute("href"),
        target: el.getAttribute("target"),
        hasSvg: Boolean(el.querySelector("svg")),
        text: (span?.textContent || el.textContent || "").trim(),
        textOverflow,
        scrollWidth,
        clientWidth,
        top: Number(rect.top.toFixed(1)),
        height: Number(rect.height.toFixed(1)),
        spanHeight: Number(rawSpanHeight.toFixed(1)),
        truncated,
        compactSingleLine: Boolean(
          span &&
          clientWidth > 0 &&
          clientWidth <= 90 &&
          rawSpanHeight > 0 &&
          rawSpanHeight <= 24 &&
          textOverflow === "ellipsis" &&
          truncated === true,
        ),
        withinViewport: rect.right <= window.innerWidth + 1,
      };
    };
    const github = inspect(githubEl);
    const web = inspect(webEl);
    const presentLinks = [github, web].filter(Boolean);
    return {
      sameMetaRow: Boolean(
        metaRow && githubEl?.parentElement === metaRow && webEl?.parentElement === metaRow,
      ),
      githubAfterTags: Boolean(
        lastBadge &&
        githubEl &&
        (lastBadge.compareDocumentPosition(githubEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
      webAfterGithub: Boolean(
        githubEl &&
        webEl &&
        (githubEl.compareDocumentPosition(webEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ),
      tags: tagsRect
        ? {
            top: Number(tagsRect.top.toFixed(1)),
            height: Number(tagsRect.height.toFixed(1)),
          }
        : null,
      githubSameRowAsTags: Boolean(
        githubRect && tagsRect && Math.abs(githubRect.top - tagsRect.top) <= 8,
      ),
      webSameRowAsGithub: Boolean(
        webRect && githubRect && Math.abs(webRect.top - githubRect.top) <= 6,
      ),
      compactSingleLine:
        presentLinks.length > 0 && presentLinks.every((link) => link.compactSingleLine),
      github,
      web,
    };
  });
  check(
    "项目详情：GitHub 与网站双链接与标签同行、紧凑单行且带图标与省略号截断",
    projectDetailLinks.sameMetaRow &&
      projectDetailLinks.githubAfterTags &&
      projectDetailLinks.webAfterGithub &&
      projectDetailLinks.githubSameRowAsTags &&
      projectDetailLinks.webSameRowAsGithub &&
      projectDetailLinks.compactSingleLine &&
      projectDetailLinks.github?.tagName === "A" &&
      projectDetailLinks.github?.href === SEEDED_PI_GITHUB_URL &&
      projectDetailLinks.github?.target === "_blank" &&
      projectDetailLinks.github?.hasSvg &&
      projectDetailLinks.github?.textOverflow === "ellipsis" &&
      projectDetailLinks.github?.truncated &&
      projectDetailLinks.github?.clientWidth <= 90 &&
      projectDetailLinks.github?.spanHeight <= 24 &&
      projectDetailLinks.github?.withinViewport &&
      projectDetailLinks.web?.tagName === "A" &&
      projectDetailLinks.web?.href === SEEDED_PI_WEB_HREF &&
      projectDetailLinks.web?.target === "_blank" &&
      projectDetailLinks.web?.hasSvg &&
      projectDetailLinks.web?.text === SEEDED_PI_WEB_LABEL &&
      projectDetailLinks.web?.textOverflow === "ellipsis" &&
      projectDetailLinks.web?.truncated &&
      projectDetailLinks.web?.clientWidth <= 90 &&
      projectDetailLinks.web?.spanHeight <= 24 &&
      projectDetailLinks.web?.withinViewport,
    JSON.stringify(projectDetailLinks),
  );
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileTableCheck = await page.evaluate(() => {
    const wrap = document.querySelector("article .markdown-table-wrap");
    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      wrapClientWidth: wrap ? wrap.clientWidth : 0,
      wrapScrollWidth: wrap ? wrap.scrollWidth : 0,
    };
  });
  check(
    "项目详情（375×812）：宽表格内部横滑不撑破页面",
    mobileTableCheck.docScrollWidth <= mobileTableCheck.innerWidth &&
      mobileTableCheck.wrapScrollWidth > mobileTableCheck.wrapClientWidth,
    JSON.stringify(mobileTableCheck),
  );
  await page.screenshot({ path: "screenshots/site-项目详情移动端宽表.png" });
  await page.setViewportSize({ width: 1280, height: 720 });

  await visit("/about", "关于页");
  await expectText("关于页", "全站巡检的关于页介绍");

  await visit("/archive", "归档页");
  await expectText("归档页", "葡萄种植指南");

  await visit("/gallery", "图库页");
  await expectText("图库页", "巡检截图");

  const readCaptionState = (targetPage, index = 0) =>
    targetPage.evaluate((cardIndex) => {
      const card = document.querySelectorAll(".gallery-card")[cardIndex];
      const overlay = card?.querySelector('[data-slot="gallery-card-caption"]');
      const text = card?.querySelector(".gallery-caption-text");
      if (!overlay || !text) return null;
      const t = getComputedStyle(text).transform;
      return {
        opacity: getComputedStyle(overlay).opacity,
        translateY: t === "none" ? 0 : new DOMMatrixReadOnly(t).m42,
      };
    }, index);
  const readGalleryCardRects = (targetPage) =>
    targetPage.evaluate(() =>
      Array.from(document.querySelectorAll(".gallery-card")).map((el) => {
        const r = el.getBoundingClientRect();
        return {
          width: Number(r.width.toFixed(1)),
          height: Number(r.height.toFixed(1)),
          left: Number(r.left.toFixed(1)),
          right: Number(r.right.toFixed(1)),
          top: Number(r.top.toFixed(1)),
          bottom: Number(r.bottom.toFixed(1)),
        };
      }),
    );
  const readGalleryMainRect = (targetPage) =>
    targetPage.evaluate(() => {
      const r = document.querySelector("main")?.getBoundingClientRect();
      return r
        ? {
            left: Number(r.left.toFixed(1)),
            right: Number(r.right.toFixed(1)),
            width: Number(r.width.toFixed(1)),
          }
        : null;
    });
  const isSquareCard = (card, minWidth) =>
    card.width >= minWidth && Math.abs(card.width - card.height) <= 2;

  const desktopGalleryCards = await readGalleryCardRects(page);
  const desktopGalleryMain = await readGalleryMainRect(page);
  check(
    "图库页（1280×720）：2 张卡片为 4 列 1:1 正方形网格",
    desktopGalleryCards.length === 2 &&
      desktopGalleryCards.every((card) => isSquareCard(card, 185) && card.width <= 230) &&
      Math.abs(desktopGalleryCards[0].top - desktopGalleryCards[1].top) <= 2 &&
      desktopGalleryCards[0].left < desktopGalleryCards[1].left &&
      desktopGalleryMain !== null &&
      Math.abs(desktopGalleryCards[0].left - desktopGalleryMain.left) <= 2,
    JSON.stringify({ desktopGalleryMain, desktopGalleryCards }),
  );

  await page.mouse.move(10, 10);
  await page.waitForTimeout(220);
  const idleCaption = await readCaptionState(page);
  await page.locator(".gallery-card").first().hover();
  await page.waitForTimeout(320);
  const hoverCaption = await readCaptionState(page);
  const captionFont = await page.evaluate(async () => {
    await document.fonts.ready;
    const text = document.querySelector(".gallery-card .gallery-caption-text");
    if (!text) return null;
    const loadedFonts = Array.from(
      new Set(
        Array.from(document.fonts)
          .filter((f) => f.status === "loaded")
          .map((f) => f.family),
      ),
    );
    return {
      fontFamily: getComputedStyle(text).fontFamily,
      loadedFonts,
    };
  });
  await page.screenshot({ path: "screenshots/site-图库悬停.png" });
  await page.mouse.move(10, 10);
  await page.waitForTimeout(220);
  const leaveCaption = await readCaptionState(page);
  await page.locator('[data-slot="segmented-control-item"]').last().focus();
  await page.keyboard.press("Tab");
  await page.waitForTimeout(320);
  const focusCaption = await readCaptionState(page);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
  await page.waitForTimeout(220);
  check(
    "图库页（桌面端）：默认隐藏、悬停与键盘聚焦自下而上浮现、移出收起且标题使用 OPPO Sans 4.0",
    Boolean(
      idleCaption &&
      idleCaption.opacity === "0" &&
      idleCaption.translateY > 5 &&
      hoverCaption &&
      hoverCaption.opacity === "1" &&
      Math.abs(hoverCaption.translateY) <= 0.5 &&
      captionFont &&
      captionFont.fontFamily.includes("OPPO Sans 4.0") &&
      captionFont.loadedFonts.some(
        (family) => family.replace(/^["']|["']$/g, "") === "OPPO Sans 4.0",
      ) &&
      leaveCaption &&
      leaveCaption.opacity === "0" &&
      leaveCaption.translateY > 5 &&
      focusCaption &&
      focusCaption.opacity === "1" &&
      Math.abs(focusCaption.translateY) <= 0.5,
    ),
    JSON.stringify({ idleCaption, hoverCaption, captionFont, leaveCaption, focusCaption }),
  );

  const thumbTransitionDuration = await page
    .locator(".gallery-card img")
    .first()
    .evaluate((el) => getComputedStyle(el).transitionDuration);
  await page.locator(".gallery-card").first().click();
  await page.locator("#lightbox-root[data-open]").waitFor({ state: "visible" });
  await page.locator("#lightbox-image").waitFor({ state: "visible" });
  const counterInitial = await page.locator("#lightbox-counter").innerText();
  const zoomBtn = page.locator('[data-slot="image-viewer-zoom"]');
  await zoomBtn.click();
  const zoomedIn = await zoomBtn.getAttribute("aria-pressed");
  await page.waitForTimeout(340);
  await zoomBtn.click();
  const clipDuringZoomOut = await page.evaluate(() => {
    const box = document.querySelector(
      '#lightbox-root [data-lightbox-content][style*="aspect-ratio"]',
    );
    return box?.firstElementChild ? getComputedStyle(box.firstElementChild).overflow : "";
  });
  await page.waitForTimeout(360);
  const clipAfterZoomOut = await page.evaluate(() => {
    const box = document.querySelector(
      '#lightbox-root [data-lightbox-content][style*="aspect-ratio"]',
    );
    return box?.firstElementChild ? getComputedStyle(box.firstElementChild).overflow : "";
  });
  await zoomBtn.click();
  await page.locator("#lightbox-next").click();
  await page.waitForFunction(
    () => document.getElementById("lightbox-counter")?.textContent?.trim() === "2 / 2",
    { timeout: 3000 },
  );
  const zoomAfterSwitch = await zoomBtn.getAttribute("aria-pressed");
  const lightboxOpenCaptionOpacity = await page.evaluate(() => {
    const caption = document.querySelector(
      '.gallery-card[aria-expanded="true"] [data-slot="gallery-card-caption"]',
    );
    return caption ? getComputedStyle(caption).opacity : null;
  });
  await page.screenshot({ path: "screenshots/site-图库灯箱.png" });
  await page.locator("#lightbox-close").click();
  await page.locator("#lightbox-root").waitFor({ state: "hidden" });
  const thumbTransformAfterClose = await page
    .locator(".gallery-card img")
    .first()
    .evaluate((el) => getComputedStyle(el).transform);
  check(
    "beUI ImageViewer：图库展开、无冲突过渡、2× 缩放平滑回退、切图重置与关闭无残留缩放",
    counterInitial.trim() === "1 / 2" &&
      zoomedIn === "true" &&
      zoomAfterSwitch === "false" &&
      thumbTransitionDuration === "0s" &&
      clipDuringZoomOut === "visible" &&
      clipAfterZoomOut === "hidden" &&
      lightboxOpenCaptionOpacity === "0" &&
      thumbTransformAfterClose === "none",
    `counter=${counterInitial.trim()}, zoomed=${zoomedIn}, afterSwitch=${zoomAfterSwitch}, thumbDur=${thumbTransitionDuration}, clipOut=${clipDuringZoomOut}->${clipAfterZoomOut}, openCaptionOpacity=${lightboxOpenCaptionOpacity}, closeTr=${thumbTransformAfterClose}`,
  );

  const seededGalleryRes = await (await api("/api/gallery")).json();
  if (
    !Array.isArray(seededGalleryRes?.gallery) ||
    seededGalleryRes.gallery.length !== 2 ||
    !seededGalleryRes.gallery[0]?.imageData
  ) {
    throw new Error(`unexpected seeded gallery payload: ${JSON.stringify(seededGalleryRes)}`);
  }
  let restoreGalleryRes = null;
  try {
    const singleGalleryRes = await api("/api/gallery", {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: token },
      body: JSON.stringify([
        {
          id: "shot-1",
          title: "蒙娜丽莎超长标题测试用于验证底部悬浮名称单行省略截断不会撑破正方形卡片",
          imageData: seededGalleryRes.gallery[0].imageData,
        },
      ]),
    });
    if (!singleGalleryRes.ok) {
      throw new Error(`single gallery seed failed: ${singleGalleryRes.status}`);
    }
    await page.goto(`${base}/gallery`, { waitUntil: "networkidle" });
    await page.locator(".gallery-card").first().waitFor({ state: "visible", timeout: 5000 });
    const singleGalleryCards = await readGalleryCardRects(page);
    await page.locator(".gallery-card").first().hover();
    await page.waitForTimeout(320);
    const singleCaptionMetrics = await page.evaluate(() => {
      const card = document.querySelector(".gallery-card");
      const text = card?.querySelector(".gallery-caption-text");
      if (!card || !text) return null;
      const cardRect = card.getBoundingClientRect();
      return {
        width: Number(cardRect.width.toFixed(1)),
        textOverflow: getComputedStyle(text).textOverflow,
        scrollWidth: text.scrollWidth,
        clientWidth: text.clientWidth,
      };
    });
    check(
      "图库页（单图与超长标题）：保持 1:1 正方形且底部名称单行省略截断不撑破卡片",
      singleGalleryCards.length === 1 &&
        isSquareCard(singleGalleryCards[0], 185) &&
        Boolean(
          singleCaptionMetrics &&
          singleCaptionMetrics.textOverflow === "ellipsis" &&
          singleCaptionMetrics.clientWidth > 0 &&
          singleCaptionMetrics.scrollWidth > singleCaptionMetrics.clientWidth &&
          singleCaptionMetrics.clientWidth <= singleCaptionMetrics.width,
        ),
      JSON.stringify({ singleGalleryCards, singleCaptionMetrics }),
    );
    await page.screenshot({ path: "screenshots/site-图库单图.png" });

    const gallery16Items = Array.from({ length: 16 }, (_, index) => {
      const num = String(index + 1).padStart(2, "0");
      return {
        id: `shot-${num}`,
        title: `巡检截图 ${num}`,
        imageData: seededGalleryRes.gallery[0].imageData,
      };
    });
    const gallery16Res = await api("/api/gallery", {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: token },
      body: JSON.stringify(gallery16Items),
    });
    if (!gallery16Res.ok) {
      throw new Error(`16-image gallery seed failed: ${gallery16Res.status}`);
    }
    await page.goto(`${base}/gallery`, { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => document.querySelectorAll(".gallery-card").length === 16,
      undefined,
      { timeout: 5000 },
    );
    await page.mouse.move(10, 10);
    const grid16Cards = await readGalleryCardRects(page);
    const grid16Main = await readGalleryMainRect(page);
    const grid16Cols = new Set(grid16Cards.map((c) => Math.round(c.left))).size;
    const grid16Rows = new Set(grid16Cards.map((c) => Math.round(c.top))).size;
    check(
      "图库页（16 图 4×4 桌面满宽）：4 列 4 行 1:1 正方形网格且与正文区左右齐平",
      grid16Cards.length === 16 &&
        grid16Cards.every((card) => isSquareCard(card, 185) && card.width <= 230) &&
        grid16Cols === 4 &&
        grid16Rows === 4 &&
        grid16Main !== null &&
        Math.abs(grid16Cards[0].left - grid16Main.left) <= 2 &&
        Math.abs(grid16Main.right - grid16Cards[3].right) <= 2,
      JSON.stringify({
        count: grid16Cards.length,
        cols: grid16Cols,
        rows: grid16Rows,
        firstCard: grid16Cards[0] ?? null,
        fourthCard: grid16Cards[3] ?? null,
        lastCard: grid16Cards[15] ?? null,
        main: grid16Main,
      }),
    );
    await page.screenshot({ path: "screenshots/site-图库4x4.png" });
  } finally {
    restoreGalleryRes = await api("/api/gallery", {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: token },
      body: JSON.stringify(seededGalleryRes.gallery),
    });
  }
  if (!restoreGalleryRes?.ok) {
    throw new Error(`restore seeded gallery failed: ${restoreGalleryRes?.status ?? "unknown"}`);
  }

  const mobileGalleryContext = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const mobilePage = await mobileGalleryContext.newPage();
    mobilePage.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(`${mobilePage.url()} :: ${message.text()}`);
      }
    });
    mobilePage.on("pageerror", (error) =>
      pageErrors.push(`${mobilePage.url()} :: ${String(error)}`),
    );
    await mobilePage.goto(`${base}/gallery`, { waitUntil: "networkidle" });
    await mobilePage.locator(".gallery-card").first().waitFor({ state: "visible", timeout: 5000 });
    const mobileDocScrollWidth = await mobilePage.evaluate(
      () => document.documentElement.scrollWidth,
    );
    const mobileGalleryCards = await readGalleryCardRects(mobilePage);
    const mobileCaption = await readCaptionState(mobilePage);
    check(
      "图库页（375×812 触屏移动端）：2 列 1:1 正方形网格、无横向溢出且默认显示底部标题",
      mobileDocScrollWidth <= 375 &&
        mobileGalleryCards.length === 2 &&
        mobileGalleryCards.every((card) => isSquareCard(card, 150)) &&
        Math.abs(mobileGalleryCards[0].top - mobileGalleryCards[1].top) <= 2 &&
        mobileGalleryCards[1].left > mobileGalleryCards[0].left &&
        Boolean(
          mobileCaption &&
          mobileCaption.opacity === "1" &&
          Math.abs(mobileCaption.translateY) <= 0.5,
        ),
      JSON.stringify({ mobileDocScrollWidth, mobileGalleryCards, mobileCaption }),
    );
    await mobilePage.screenshot({ path: "screenshots/site-图库移动端.png" });
  } finally {
    await mobileGalleryContext.close();
  }

  await visit("/search?q=%E8%91%A1%E8%90%84", "搜索页");
  await expectText("搜索页", "葡萄种植指南");
  await checkCossThemeAndSearch();

  const searchApi = await (await api("/api/search?q=%E8%91%A1%E8%90%84")).json();
  check(
    "/api/search 返回种子文章",
    searchApi.ok &&
      Array.isArray(searchApi.items) &&
      searchApi.items.some((item) => item.title.includes("葡萄种植指南")),
    `items: ${searchApi.items?.length ?? 0}`,
  );

  // Confirm deleted /api/home endpoint is no longer served.
  const deletedHomeApi = await api("/api/home");
  check(
    "已删除 API：/api/home 返回 404",
    deletedHomeApi.status === 404,
    `status=${deletedHomeApi.status}`,
  );

  await visit("/definitely-not-a-page", "404页", 404);

  const rssRes = await api("/rss.xml");
  check("已删除路由：/rss.xml 返回 404", rssRes.status === 404, `status=${rssRes.status}`);
  const sitemapIndex = await (await api("/sitemap-index.xml")).text();
  check("/sitemap-index.xml 指向 sitemap-0", sitemapIndex.includes("sitemap-0.xml"));
  const sitemap = await (await api("/sitemap-0.xml")).text();
  check(
    "/sitemap-0.xml 含编号文章/项目链接且不暴露后台路由",
    sitemap.includes(grapeHref) && sitemap.includes(piHref) && !sitemap.includes("/admin/"),
    `grape=${grapeHref}, pi=${piHref}`,
  );

  // Admin: login through the real form, then walk all active admin pages.
  await visit("/admin/login", "后台登录页");
  await expectText("后台登录页", "子衿的个人博客后台");
  const desktopViewport = page.viewportSize();
  const homepageLink = page.getByRole("link", { name: /访问前台|返回网站/ });
  check("后台登录页（桌面）：没有返回网站首页入口", (await homepageLink.count()) === 0);
  await page.setViewportSize({ width: 375, height: 812 });
  check("后台登录页（移动端）：没有返回网站首页入口", (await homepageLink.count()) === 0);
  await page.setViewportSize(desktopViewport);
  await page.fill("#username", "admin");
  await page.fill("#password", "site-check-password");
  await page.click("#login-form button");
  await page.waitForURL((url) => !url.pathname.endsWith("/admin/login"), { timeout: 10000 });
  check("后台登录跳转", !page.url().endsWith("/admin/login"), page.url());
  await visit("/admin", "后台总览");
  await expectText("后台总览", "站点仪表盘");
  await expectText("后台总览", "内容发布节奏");
  await expectText("后台总览", "内容资产构成");
  await expectText("后台总览", "运行状态与健康度");
  await expectText("后台总览", "长文导航与左侧固定目录交互设计实践");
  check("后台总览（桌面）：页头和侧栏没有前台首页入口", (await homepageLink.count()) === 0);
  await page.setViewportSize({ width: 375, height: 812 });
  const sidebarTrigger = page.getByRole("button", { name: "切换导航栏" });
  await page.locator('[data-slot="sidebar"]').waitFor({ state: "hidden" });
  check("后台总览（移动端）：页头没有前台首页入口", (await homepageLink.count()) === 0);
  await sidebarTrigger.click();
  await page.getByRole("dialog", { name: "管理后台侧边栏" }).waitFor({ state: "visible" });
  check("后台总览（移动端）：侧栏没有前台首页入口", (await homepageLink.count()) === 0);
  await page.keyboard.press("Escape");
  await page.getByRole("dialog", { name: "管理后台侧边栏" }).waitFor({ state: "hidden" });
  await page.setViewportSize(desktopViewport);
  const adminHomeLinkCount = await page
    .locator('[data-slot="sidebar"] a[href="/admin/home"]')
    .count();
  check("后台侧栏已移除首页管理入口", adminHomeLinkCount === 0, `count=${adminHomeLinkCount}`);
  await page.evaluate(() => {
    window.__siteCheckAdminToken = "admin-spa-alive";
  });
  const sidebarPillStartY = await page
    .locator('[data-slot="sidebar-active-pill"]')
    .evaluate((el) => Math.round(el.getBoundingClientRect().top));
  await page.locator('[data-slot="sidebar"] a[href="/admin/projects"]').click();
  await page.waitForURL((url) => url.pathname === "/admin/projects", { timeout: 5000 });
  await page.locator('[data-slot="sidebar"] a[href="/admin/gallery"]').click();
  await page.waitForURL((url) => url.pathname === "/admin/gallery", { timeout: 5000 });
  await page.waitForTimeout(320);
  const sidebarMultiHop = await page.evaluate(() => {
    const pill = document.querySelector('[data-slot="sidebar-active-pill"]');
    const hoverPills = document.querySelectorAll('[data-slot="sidebar-hover-pill"]').length;
    const pillRect = pill ? pill.getBoundingClientRect() : null;
    return {
      spaAlive: window.__siteCheckAdminToken === "admin-spa-alive",
      hydrationPending: window.__TSR_HYDRATION_PENDING__ === true,
      pillTop: pillRect ? Math.round(pillRect.top) : -1,
      pillWidth: pillRect ? Math.round(pillRect.width) : -1,
      hoverPills,
    };
  });
  await page.screenshot({ path: "screenshots/site-后台侧栏4A.png" });
  check(
    "后台 AnimatedSidebar：左侧竖线激活指示条平滑移动且无双灰胶囊冲突",
    sidebarMultiHop.spaAlive &&
      !sidebarMultiHop.hydrationPending &&
      sidebarMultiHop.pillTop > sidebarPillStartY &&
      sidebarMultiHop.pillWidth > 0 &&
      sidebarMultiHop.pillWidth <= 4 &&
      sidebarMultiHop.hoverPills === 0,
    `spa=${sidebarMultiHop.spaAlive}, y: ${sidebarPillStartY} -> ${sidebarMultiHop.pillTop}, w=${sidebarMultiHop.pillWidth}, hoverPills=${sidebarMultiHop.hoverPills}`,
  );
  await page.locator('[data-slot="sidebar"] a[href="/admin"]').first().click();
  await page.waitForURL((url) => url.pathname === "/admin", { timeout: 5000 });
  await page.waitForTimeout(260);
  const expandedIconX = await page
    .locator('[data-slot="sidebar"] [data-slot="sidebar-menu-icon"]')
    .first()
    .evaluate((el) => Math.round(el.getBoundingClientRect().left));
  await page.locator('[data-slot="sidebar-trigger"]').first().click();
  await page.waitForTimeout(340);
  const collapsedSidebar = await page.evaluate(() => {
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    const icon = document.querySelector('[data-slot="sidebar"] [data-slot="sidebar-menu-icon"]');
    const pill = document.querySelector('[data-slot="sidebar-active-pill"]');
    return {
      state: sidebar?.getAttribute("data-state") ?? "",
      width: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : 0,
      iconLeft: icon ? Math.round(icon.getBoundingClientRect().left) : -1,
      hasPill: pill !== null,
    };
  });
  await page.screenshot({ path: "screenshots/site-后台侧栏折叠.png" });
  await page.locator('[data-slot="sidebar-trigger"]').first().click();
  await page.waitForTimeout(340);
  const restoredState = await page
    .locator('[data-slot="sidebar"]')
    .first()
    .getAttribute("data-state");
  check(
    "后台 AnimatedSidebar：图标轨折叠保持激活胶囊且图标轴线零偏移",
    collapsedSidebar.state === "collapsed" &&
      collapsedSidebar.width <= 64 &&
      collapsedSidebar.hasPill &&
      Math.abs(collapsedSidebar.iconLeft - expandedIconX) <= 1 &&
      restoredState === "expanded",
    `state=${collapsedSidebar.state}->${restoredState}, w=${collapsedSidebar.width}px, iconX=${expandedIconX}->${collapsedSidebar.iconLeft}, pill=${collapsedSidebar.hasPill}`,
  );
  await page.locator('[role="tab"]', { hasText: "近 30 天" }).click();
  await page.locator('[role="tab"]', { hasText: "全部" }).first().click();
  await page.locator('[role="tab"]', { hasText: "近 12 个月" }).click();
  await page.locator("[data-donut-legend]").first().click();
  await page.locator("button", { hasText: "清除筛选" }).click();
  await page.click("#btn-refresh-dashboard");
  await page.getByText("site-check-model", { exact: false }).waitFor({ timeout: 5000 });
  await page.screenshot({ path: "screenshots/site-后台仪表盘.png", fullPage: true });
  check("后台仪表盘：时间范围/图表跨度/环图联动筛选与刷新交互通过", true);
  const visitorAiReadiness = page.getByRole("link", { name: /访客 AI 助手.*已就绪/ });
  await visitorAiReadiness.waitFor({ state: "visible", timeout: 5000 });
  check(
    "后台仪表盘：访客 AI 助手使用主站 LLM 配置，状态为已就绪",
    (await visitorAiReadiness.getAttribute("href")) === "/admin/api" &&
      (await visitorAiReadiness.innerText()).includes("已接入主站 LLM / Gateway 配置"),
  );

  await visit("/admin/home", "后台已删首页管理", 404);

  await visit("/admin/projects", "后台项目管理");
  await expectText("后台项目管理", "PI 终端助手");
  await checkPublicDetailLink("项目", piHref, "PI 终端助手");
  await page.click("#btn-add");
  await page.locator("#project-modal[data-open]").waitFor({ state: "visible" });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("project-modal")).opacity === "1",
    { timeout: 3000 },
  );
  check("coss ui：后台项目弹窗打开", true);
  await page.locator("#project-modal #btn-toggle-content-image").click();
  await page.locator("#project-modal #paste-area").waitFor({ state: "visible", timeout: 3000 });
  await page.locator("#project-modal #btn-toggle-content-image").click();
  await page.locator('#project-modal [data-action="table"]').click();
  await page.getByRole("button", { name: "插入 3 × 2 表格" }).click();
  const insertedTableMd = await page.locator("#p-desc").inputValue();
  await page.fill(
    "#p-desc",
    "| 模块 | 技术选型 |\n| --- | --- |\n| 前端 | TypeScript, React 19, TanStack Start |\n| 存储 | SQLite, Drizzle, Better Auth |",
  );
  await page.locator('#project-modal [data-editor-mode="split"]').click();
  await page
    .locator("#project-modal [data-markdown-preview] table")
    .waitFor({ state: "visible", timeout: 3000 });
  const splitMetrics = await page.evaluate(() => {
    const modal = document.getElementById("project-modal");
    const preview = modal?.querySelector("[data-markdown-preview]");
    const headers = Array.from(preview?.querySelectorAll("thead th") ?? []).map((el) =>
      (el.textContent || "").trim(),
    );
    const rows = preview?.querySelectorAll("tbody tr").length ?? 0;
    const modalRect = modal?.getBoundingClientRect();
    return {
      headers,
      rows,
      modalWidth: modalRect ? Math.round(modalRect.width) : 0,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  check(
    "后台项目编排：插图面板可用、表格选择器插入规范表格、分栏实时渲染表格且无溢出",
    insertedTableMd.includes("| 列 1 | 列 2 |") &&
      insertedTableMd.includes("| --- | --- |") &&
      JSON.stringify(splitMetrics.headers) === JSON.stringify(["模块", "技术选型"]) &&
      splitMetrics.rows === 2 &&
      splitMetrics.modalWidth > 768 &&
      !splitMetrics.docOverflow,
    `width=${splitMetrics.modalWidth}px, headers=${splitMetrics.headers.join("/")}, rows=${splitMetrics.rows}, overflow=${splitMetrics.docOverflow}`,
  );
  await page.screenshot({ path: "screenshots/site-后台项目分栏表格.png" });
  await page.locator('#project-modal [data-editor-mode="preview"]').click();
  await page.locator("#project-modal [data-markdown-preview] table").waitFor({ state: "visible" });
  const beforePreviewClick = await page.locator("#p-desc").inputValue();
  await page.locator('#project-modal [data-action="bold"]').click({ force: true });
  await page.locator('#project-modal [data-action="table"]').click({ force: true });
  const afterPreviewClick = await page.locator("#p-desc").inputValue();
  const previewTableGridVisible = await page
    .getByRole("button", { name: "插入 3 × 2 表格" })
    .isVisible()
    .catch(() => false);
  const previewDisabledCount = await page
    .locator('#project-modal [data-slot="toolbar"] [data-action][aria-disabled="true"]')
    .count();
  await page.setViewportSize({ width: 375, height: 812 });
  const mobileModalCheck = await page.evaluate(() => {
    const modal = document.getElementById("project-modal");
    return {
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      modalScrollWidth: modal ? modal.scrollWidth : 0,
      modalClientWidth: modal ? modal.clientWidth : 0,
    };
  });
  check(
    "后台项目编排：预览模式禁用格式按钮，且 375×812 预览不溢出",
    previewDisabledCount === 9 &&
      beforePreviewClick === afterPreviewClick &&
      !previewTableGridVisible &&
      mobileModalCheck.docScrollWidth <= mobileModalCheck.innerWidth &&
      mobileModalCheck.modalScrollWidth <= mobileModalCheck.modalClientWidth + 2,
    `disabled=${previewDisabledCount}, unchanged=${beforePreviewClick === afterPreviewClick}, popoverOpen=${previewTableGridVisible}, mobile=${JSON.stringify(mobileModalCheck)}`,
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('#project-modal [data-editor-mode="edit"]').click();
  await page.locator("#p-desc").focus();
  await page.evaluate(() => {
    const el = document.getElementById("p-desc");
    if (!el) return;
    el.value = "";
    const dt = new DataTransfer();
    dt.setData("text/plain", "模块\t选型\t说明\n前端\tReact 19\tUI 渲染\n后端\tNode.js\t服务编排");
    el.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }),
    );
  });
  const tsvValue = await page.locator("#p-desc").inputValue();
  check(
    "后台项目编排：粘贴 TSV 表格自动转换为 Markdown 表格",
    tsvValue.includes("| 模块 | 选型 | 说明 |") &&
      tsvValue.includes("| 前端 | React 19 | UI 渲染 |"),
    tsvValue.replace(/\n/g, " / "),
  );
  await page.screenshot({ path: "screenshots/site-后台项目弹窗.png" });
  await page.fill("#p-title", "预览项目草稿");
  await page.fill(
    "#p-desc",
    "项目草稿说明\n\n| 模块 | 技术选型 | 运行环境 |\n| --- | --- | --- |\n| 前端 | TypeScript, React 19, TanStack Start | Browser |\n| 存储 | SQLite, Drizzle ORM, Better Auth | Server |",
  );
  await page
    .locator("#btn-preview-project")
    .and(page.getByRole("button", { name: "预览", exact: true }))
    .click();
  await page
    .locator("#content-preview-modal[data-open]")
    .waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => {
      const el = document.getElementById("content-preview-modal");
      return Boolean(el && getComputedStyle(el).opacity === "1");
    },
    { timeout: 3000 },
  );
  const projectPreviewDesktop = await page.evaluate(() => {
    const surface = document.querySelector("#content-preview-modal [data-preview-surface]");
    const headings = Array.from(surface?.querySelectorAll("h1, h2, h3, h4, h5, h6") ?? []).map(
      (el) => (el.textContent || "").trim(),
    );
    const tableHeaders = Array.from(surface?.querySelectorAll("table thead th") ?? []).map((el) =>
      (el.textContent || "").trim(),
    );
    const tableRows = surface?.querySelectorAll("table tbody tr").length ?? 0;
    return {
      hasSurface: surface !== null,
      hasHeading: headings.some((text) => text.includes("预览项目草稿")),
      tableHeaders,
      tableRows,
    };
  });
  check(
    "后台项目管理：前台效果预览渲染项目标题与 Markdown 表格",
    projectPreviewDesktop.hasSurface &&
      projectPreviewDesktop.hasHeading &&
      projectPreviewDesktop.tableHeaders.length === 3 &&
      projectPreviewDesktop.tableRows === 2,
    JSON.stringify(projectPreviewDesktop),
  );
  await page.screenshot({ path: "screenshots/site-后台项目前台预览.png" });
  await page.locator('#content-preview-modal [data-preview-viewport="mobile"]').click();
  await page
    .locator('#content-preview-modal [data-preview-frame="mobile"]')
    .waitFor({ state: "visible", timeout: 3000 });
  await page.waitForFunction(
    () => {
      const frame = document.querySelector('#content-preview-modal [data-preview-frame="mobile"]');
      if (!frame) return false;
      const width = frame.getBoundingClientRect().width;
      return width > 0 && width <= 376;
    },
    { timeout: 3000 },
  );
  const projectPreviewMobile = await page.evaluate(() => {
    const frame = document.querySelector('#content-preview-modal [data-preview-frame="mobile"]');
    return {
      frameWidth: frame ? frame.getBoundingClientRect().width : 0,
      docScrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  check(
    "后台项目管理：前台预览支持切换 375px 手机视口且无页面横向溢出",
    projectPreviewMobile.frameWidth > 0 &&
      projectPreviewMobile.frameWidth <= 376 &&
      projectPreviewMobile.docScrollWidth <= projectPreviewMobile.innerWidth,
    JSON.stringify({
      ...projectPreviewMobile,
      frameWidth: Number(projectPreviewMobile.frameWidth.toFixed(1)),
    }),
  );
  const beforePreviewTheme = await page.evaluate(() => {
    const surface = document.querySelector("#content-preview-modal [data-preview-surface]");
    return {
      theme: surface?.getAttribute("data-preview-theme") ?? "",
      bg: surface ? getComputedStyle(surface).backgroundColor : "",
    };
  });
  await page.locator("#content-preview-modal [data-preview-theme-toggle]").click();
  await page.waitForFunction(
    ({ theme, bg }) => {
      const surface = document.querySelector("#content-preview-modal [data-preview-surface]");
      if (!surface) return false;
      const nextTheme = surface.getAttribute("data-preview-theme") ?? "";
      const nextBg = getComputedStyle(surface).backgroundColor;
      const running = surface.getAnimations().some((anim) => anim.playState === "running");
      return Boolean(nextTheme && nextTheme !== theme && nextBg !== bg && !running);
    },
    beforePreviewTheme,
    { timeout: 3000 },
  );
  const afterPreviewTheme = await page.evaluate(() => {
    const surface = document.querySelector("#content-preview-modal [data-preview-surface]");
    return {
      theme: surface?.getAttribute("data-preview-theme") ?? "",
      bg: surface ? getComputedStyle(surface).backgroundColor : "",
    };
  });
  check(
    "后台项目管理：前台预览独立切换浅色/深色主题且表面背景色变化",
    Boolean(
      beforePreviewTheme.theme &&
      afterPreviewTheme.theme &&
      afterPreviewTheme.theme !== beforePreviewTheme.theme &&
      afterPreviewTheme.bg !== beforePreviewTheme.bg,
    ),
    `theme=${beforePreviewTheme.theme}->${afterPreviewTheme.theme}, bg=${beforePreviewTheme.bg}->${afterPreviewTheme.bg}`,
  );
  await page.screenshot({ path: "screenshots/site-后台项目前台预览深色手机.png" });
  await page.keyboard.press("Escape");
  await page.locator("#content-preview-modal").waitFor({ state: "hidden", timeout: 3000 });
  const projectAfterPreviewEsc = await page.evaluate(() => {
    const projectModal = document.querySelector("#project-modal[data-open]");
    const previewModal = document.querySelector("#content-preview-modal[data-open]");
    const titleEl = document.getElementById("p-title");
    return {
      previewClosed: previewModal === null,
      projectModalOpen: projectModal !== null,
      titleValue: titleEl && "value" in titleEl ? titleEl.value : "",
    };
  });
  const projectModalStillVisible = await page.locator("#project-modal[data-open]").isVisible();
  check(
    "后台项目管理：按 Esc 仅关闭前台预览弹窗，保留项目弹窗与未保存草稿",
    projectAfterPreviewEsc.previewClosed &&
      projectAfterPreviewEsc.projectModalOpen &&
      projectModalStillVisible &&
      projectAfterPreviewEsc.titleValue === "预览项目草稿",
    JSON.stringify({ ...projectAfterPreviewEsc, projectModalStillVisible }),
  );
  await page.click("#btn-cancel");
  await page.locator("#project-modal").waitFor({ state: "hidden", timeout: 3000 });

  const arbitraryGithubInput = "github.com/zijin-studio/arbitrary-link-showcase-repository-demo";
  const arbitraryGithubHref = `https://${arbitraryGithubInput}`;
  const arbitraryUrlInput =
    "内部演示站点 / demo.internal.local/showcase/very-long-segment-for-ellipsis";

  await page.click("#btn-add");
  await page.locator("#project-modal[data-open]").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("project-modal")).opacity === "1",
    { timeout: 3000 },
  );
  await page.fill("#p-title", "任意链接测试项目");
  await page.click("#p-category");
  await page.locator('[data-slot="select-item"]', { hasText: "Web" }).click();
  await page.fill("#project-tag-input", "#TypeScript");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "移除 TypeScript" }).waitFor({ state: "visible" });
  await page.fill("#p-github", arbitraryGithubInput);
  await page.fill("#p-url", arbitraryUrlInput);
  await page.fill("#p-desc", "用于验证后台取消链接格式限制并展示任意链接内容。");
  await page.click('#project-form button[type="submit"]');
  await page.locator("#project-modal").waitFor({ state: "hidden", timeout: 5000 });
  await page
    .locator("#project-list")
    .getByText("任意链接测试项目", { exact: true })
    .waitFor({ state: "visible", timeout: 5000 });
  const adminPageTextAfterSave = await page.locator("body").innerText();
  check(
    "后台项目管理：支持保存裸域名 GitHub 与任意非 URL 项目链接且无旧格式拦截",
    !adminPageTextAfterSave.includes("请输入有效的项目地址"),
    "saved without URL validation error",
  );

  await page.reload({ waitUntil: "networkidle" });
  await page.getByRole("button", { name: "编辑 任意链接测试项目", exact: true }).click();
  await page.locator("#project-modal[data-open]").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("project-modal")).opacity === "1",
    { timeout: 3000 },
  );
  const hydratedGithub = await page.inputValue("#p-github");
  const hydratedUrl = await page.inputValue("#p-url");
  check(
    "后台项目管理：刷新重载后编辑弹窗精确回填已保存的 GitHub 与任意项目链接",
    hydratedGithub === arbitraryGithubInput && hydratedUrl === arbitraryUrlInput,
    JSON.stringify({ hydratedGithub, hydratedUrl }),
  );
  await page.click("#btn-cancel");
  await page.locator("#project-modal").waitFor({ state: "hidden", timeout: 3000 });

  await page.click("#btn-add");
  await page.locator("#project-modal[data-open]").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("project-modal")).opacity === "1",
    { timeout: 3000 },
  );
  await page.fill("#p-title", "无链接测试项目");
  await page.click("#p-category");
  await page.locator('[data-slot="select-item"]', { hasText: "工具" }).click();
  await page.fill("#project-tag-input", "#Node");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "移除 Node" }).waitFor({ state: "visible" });
  const emptyGithubVal = await page.inputValue("#p-github");
  const emptyUrlVal = await page.inputValue("#p-url");
  await page.fill("#p-desc", "用于验证项目 GitHub 与网站链接均留空时仍可正常保存。");
  await page.click('#project-form button[type="submit"]');
  await page.locator("#project-modal").waitFor({ state: "hidden", timeout: 5000 });
  await page
    .locator("#project-list")
    .getByText("无链接测试项目", { exact: true })
    .waitFor({ state: "visible", timeout: 5000 });
  check(
    "后台项目管理：GitHub 与网站链接均留空时可正常保存",
    emptyGithubVal === "" && emptyUrlVal === "",
    JSON.stringify({ emptyGithubVal, emptyUrlVal }),
  );

  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const arbitraryProjectMetrics = await inspectHomeProjectCard(page, "任意链接测试项目");
  check(
    "首页：任意链接项目渲染同行紧凑单行可点击 GitHub 链接与非链接 span 省略截断文本",
    arbitraryProjectMetrics.found &&
      !arbitraryProjectMetrics.hasDangerousHref &&
      !arbitraryProjectMetrics.docOverflow &&
      arbitraryProjectMetrics.bothInSameMetaRow &&
      arbitraryProjectMetrics.githubAfterTags &&
      arbitraryProjectMetrics.webAfterGithub &&
      arbitraryProjectMetrics.githubSameRowAsTags &&
      arbitraryProjectMetrics.webSameRowAsGithub &&
      arbitraryProjectMetrics.compactSingleLine &&
      arbitraryProjectMetrics.github?.tagName === "A" &&
      arbitraryProjectMetrics.github?.href === arbitraryGithubHref &&
      arbitraryProjectMetrics.github?.target === "_blank" &&
      arbitraryProjectMetrics.github?.hasSvg &&
      arbitraryProjectMetrics.github?.text === arbitraryGithubInput &&
      arbitraryProjectMetrics.github?.textOverflow === "ellipsis" &&
      arbitraryProjectMetrics.github?.truncated &&
      arbitraryProjectMetrics.github?.withinCard &&
      arbitraryProjectMetrics.web?.tagName === "SPAN" &&
      arbitraryProjectMetrics.web?.href === null &&
      arbitraryProjectMetrics.web?.hasSvg &&
      arbitraryProjectMetrics.web?.text === arbitraryUrlInput &&
      arbitraryProjectMetrics.web?.textOverflow === "ellipsis" &&
      arbitraryProjectMetrics.web?.truncated &&
      arbitraryProjectMetrics.web?.withinCard,
    JSON.stringify(arbitraryProjectMetrics),
  );
  const noLinkProjectMetrics = await inspectHomeProjectCard(page, "无链接测试项目");
  check(
    "首页：无链接项目不渲染任何项目链接元素",
    noLinkProjectMetrics.found && noLinkProjectMetrics.linkCount === 0,
    JSON.stringify(noLinkProjectMetrics),
  );
  const multiStatePiMetrics = await inspectHomeProjectCard(page, "PI 终端助手");
  check(
    "首页（多态列表 1280×720）：种子项目双链接与标签同行且保持紧凑单行省略截断",
    isSeededPiProjectCardValid(multiStatePiMetrics),
    JSON.stringify(multiStatePiMetrics),
  );
  await page.screenshot({ path: "screenshots/site-首页多态项目链接.png", fullPage: true });

  const xssSeedRes = await api("/api/projects", {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: token },
    body: JSON.stringify([
      ...SEEDED_PROJECTS,
      {
        id: "xss-link-guard",
        title: "危险协议链接测试",
        category: "Web",
        tech: "Security",
        githubUrl: "javascript:alert(1)",
        url: "data:text/html,<script>alert(1)</script>",
        description: "用于验证 javascript: 与 data: 协议链接被安全屏蔽。",
      },
    ]),
  });
  if (!xssSeedRes.ok) throw new Error(`xss project seed failed: ${xssSeedRes.status}`);
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const xssProjectMetrics = await inspectHomeProjectCard(page, "危险协议链接测试");
  check(
    "首页：javascript:/data: 危险协议项目链接被屏蔽且无危险 href",
    xssProjectMetrics.found &&
      xssProjectMetrics.linkCount === 0 &&
      !xssProjectMetrics.hasDangerousHref,
    JSON.stringify(xssProjectMetrics),
  );

  const restoreProjectsRes = await api("/api/projects", {
    method: "PUT",
    headers: { "content-type": "application/json", cookie: token },
    body: JSON.stringify(SEEDED_PROJECTS),
  });
  if (!restoreProjectsRes.ok) {
    throw new Error(`restore seeded projects failed: ${restoreProjectsRes.status}`);
  }

  await visit("/admin/articles", "后台文章管理");
  await expectText("后台文章管理", "葡萄种植指南");
  await checkPublicDetailLink("文章", grapeHref, "葡萄种植指南");
  await page.click("#btn-add");
  await page.locator("#article-modal[data-open]").waitFor({ state: "visible" });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("article-modal")).opacity === "1",
    { timeout: 3000 },
  );
  check("coss ui：后台文章弹窗打开", true);
  await page.locator('#article-modal [data-action="table"]').click();
  await page.getByRole("button", { name: "插入 2 × 3 表格" }).click();
  await page.locator('#article-modal [data-editor-mode="split"]').click();
  await page.locator("#article-modal [data-markdown-preview] table").waitFor({ state: "visible" });
  const articleSplitCols = await page
    .locator("#article-modal [data-markdown-preview] thead th")
    .count();
  check(
    "后台文章编排：表格选择器插入 3 列并在分栏实时渲染",
    articleSplitCols === 3,
    `cols=${articleSplitCols}`,
  );
  await page.locator('#article-modal [data-editor-mode="edit"]').click();
  await page.fill("#a-title", "前台预览测试文章");
  await page.fill("#a-content", "## 章节一\n\n| 列A | 列B |\n| --- | --- |\n| 值1 | 值2 |");
  await page
    .locator("#btn-preview-article")
    .and(page.getByRole("button", { name: "预览", exact: true }))
    .click();
  await page
    .locator("#content-preview-modal[data-open]")
    .waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => {
      const el = document.getElementById("content-preview-modal");
      return Boolean(el && getComputedStyle(el).opacity === "1");
    },
    { timeout: 3000 },
  );
  const articlePreviewCheck = await page.evaluate(() => {
    const surface = document.querySelector("#content-preview-modal [data-preview-surface]");
    const headings = Array.from(surface?.querySelectorAll("h1, h2, h3, h4, h5, h6") ?? []).map(
      (el) => (el.textContent || "").trim(),
    );
    const details = surface?.querySelector("details");
    const tableHeaders = Array.from(surface?.querySelectorAll("table thead th") ?? []).map((el) =>
      (el.textContent || "").trim(),
    );
    const tableRows = surface?.querySelectorAll("table tbody tr").length ?? 0;
    return {
      hasSurface: surface !== null,
      hasTitle: headings.some((text) => text.includes("前台预览测试文章")),
      hasTocDetails: details !== null,
      tocHasSection: (details?.textContent ?? "").includes("章节一"),
      tableHeaders,
      tableRows,
    };
  });
  check(
    "后台文章管理：前台效果预览渲染标题、折叠目录与 Markdown 表格",
    articlePreviewCheck.hasSurface &&
      articlePreviewCheck.hasTitle &&
      articlePreviewCheck.hasTocDetails &&
      articlePreviewCheck.tocHasSection &&
      articlePreviewCheck.tableHeaders.length === 2 &&
      articlePreviewCheck.tableRows === 1,
    JSON.stringify(articlePreviewCheck),
  );
  await page.screenshot({ path: "screenshots/site-后台文章前台预览.png" });
  await page.keyboard.press("Escape");
  await page.locator("#content-preview-modal").waitFor({ state: "hidden", timeout: 3000 });
  const articleAfterPreviewEsc = await page.evaluate(() => {
    const articleModal = document.querySelector("#article-modal[data-open]");
    const previewModal = document.querySelector("#content-preview-modal[data-open]");
    const titleEl = document.getElementById("a-title");
    return {
      previewClosed: previewModal === null,
      articleModalOpen: articleModal !== null,
      titleValue: titleEl && "value" in titleEl ? titleEl.value : "",
    };
  });
  const articleModalStillVisible = await page.locator("#article-modal[data-open]").isVisible();
  check(
    "后台文章管理：按 Esc 仅关闭前台预览弹窗，保留文章弹窗与未保存草稿",
    articleAfterPreviewEsc.previewClosed &&
      articleAfterPreviewEsc.articleModalOpen &&
      articleModalStillVisible &&
      articleAfterPreviewEsc.titleValue === "前台预览测试文章",
    JSON.stringify({ ...articleAfterPreviewEsc, articleModalStillVisible }),
  );
  await page.click("#a-title");
  await page.keyboard.press("End");
  await page.keyboard.type("ABC");
  await page.waitForFunction(
    () => (document.getElementById("a-title")?.value ?? "") === "前台预览测试文章ABC",
    undefined,
    { timeout: 3000 },
  );
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    () => (document.getElementById("a-title")?.value ?? "") === "前台预览测试文章",
    undefined,
    { timeout: 3000 },
  );
  const titleAfterUndo = await page.inputValue("#a-title");
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(
    () => (document.getElementById("a-title")?.value ?? "") === "前台预览测试文章ABC",
    undefined,
    { timeout: 3000 },
  );
  const titleAfterRedo = await page.inputValue("#a-title");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    () => (document.getElementById("a-title")?.value ?? "") === "前台预览测试文章",
    undefined,
    { timeout: 3000 },
  );
  const titleRestored = await page.inputValue("#a-title");
  check(
    "后台文章管理：普通输入框支持逐字合并输入、Ctrl+Z 撤回与 Ctrl+Shift+Z 重做",
    titleAfterUndo === "前台预览测试文章" &&
      titleAfterRedo === "前台预览测试文章ABC" &&
      titleRestored === "前台预览测试文章",
    JSON.stringify({ titleAfterUndo, titleAfterRedo, titleRestored }),
  );

  const contentBeforeBold = await page.inputValue("#a-content");
  await page.click("#a-content");
  await page.locator('#article-modal [data-action="bold"]').click();
  await page.waitForFunction(
    (prev) => (document.getElementById("a-content")?.value ?? "") !== prev,
    contentBeforeBold,
    { timeout: 3000 },
  );
  const contentAfterBold = await page.inputValue("#a-content");
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    (expected) => (document.getElementById("a-content")?.value ?? "") === expected,
    contentBeforeBold,
    { timeout: 3000 },
  );
  const contentAfterUndo = await page.inputValue("#a-content");
  await page.keyboard.press("Control+y");
  await page.waitForFunction(
    (expected) => (document.getElementById("a-content")?.value ?? "") === expected,
    contentAfterBold,
    { timeout: 3000 },
  );
  const contentAfterRedo = await page.inputValue("#a-content");
  check(
    "后台文章管理：Markdown 工具栏编辑支持 Ctrl+Z 撤回与 Ctrl+Y 重做",
    contentAfterBold !== contentBeforeBold &&
      contentAfterUndo === contentBeforeBold &&
      contentAfterRedo === contentAfterBold,
    JSON.stringify({
      changed: contentAfterBold !== contentBeforeBold,
      undone: contentAfterUndo === contentBeforeBold,
      redone: contentAfterRedo === contentAfterBold,
    }),
  );

  await page.click("#tag-input");
  await page.fill("#tag-input", "#撤回标签");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "移除 撤回标签" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "移除 撤回标签" }).click();
  await page.getByRole("button", { name: "移除 撤回标签" }).waitFor({ state: "hidden" });
  const activeAfterRemove = await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            resolve({
              tag: document.activeElement?.tagName ?? "",
              id: document.activeElement?.id ?? "",
              role: document.activeElement?.getAttribute("role") ?? "",
              slot: document.activeElement?.getAttribute("data-slot") ?? "",
            }),
          ),
        ),
      ),
  );
  if (activeAfterRemove.id !== "tag-input") {
    throw new Error(`tag remove did not focus #tag-input: ${JSON.stringify(activeAfterRemove)}`);
  }
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "移除 撤回标签" }).waitFor({ state: "visible" });
  await page.keyboard.press("Control+z");
  await page.getByRole("button", { name: "移除 撤回标签" }).waitFor({ state: "hidden" });
  const tagDraftAfterUndo = await page.inputValue("#tag-input");
  await page.keyboard.press("Control+y");
  await page.getByRole("button", { name: "移除 撤回标签" }).waitFor({ state: "visible" });
  await page.getByRole("button", { name: "移除 撤回标签" }).click();
  check(
    "后台文章管理：标签输入框移除后自动回焦，且 Ctrl+Z / Ctrl+Y 恢复标签与草稿",
    tagDraftAfterUndo === "#撤回标签",
    `draft=${tagDraftAfterUndo}`,
  );

  await page.fill("#a-title", "");
  await page.fill("#a-content", "");
  await page.screenshot({ path: "screenshots/site-后台文章弹窗.png" });
  await page.click("#article-form button[type=submit]");
  await page
    .locator('[data-slot="toast-popup"]')
    .first()
    .waitFor({ state: "visible", timeout: 3000 });
  check("coss ui：后台 Toast 提示弹出", true);
  await page.click("#btn-cancel");
  await page.locator("#article-modal").waitFor({ state: "hidden", timeout: 3000 });
  await page.locator('#article-list [data-action="edit"]').first().click();
  await page.locator("#article-modal[data-open]").waitFor({ state: "visible", timeout: 3000 });
  const existingArticleTitle = await page.inputValue("#a-title");
  await page.click("#a-title");
  await page.keyboard.press("Control+z");
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  const titleAfterIsolatedUndo = await page.inputValue("#a-title");
  check(
    "后台文章管理：切换打开新弹窗时重置撤回栈，不串回上一篇草稿",
    Boolean(existingArticleTitle) && titleAfterIsolatedUndo === existingArticleTitle,
    `${existingArticleTitle} -> ${titleAfterIsolatedUndo}`,
  );
  await page.click("#btn-cancel");
  await page.locator("#article-modal").waitFor({ state: "hidden", timeout: 3000 });
  await page.locator('#article-list [data-action="delete"]').first().click();
  await page.locator("#admin-confirm-dialog[data-open]").waitFor({ state: "visible" });
  check("coss ui：全局确认框弹出", true);
  await page.screenshot({ path: "screenshots/site-后台确认框.png" });
  await page.click("#admin-dialog-cancel");
  await page.locator("#admin-confirm-dialog").waitFor({ state: "hidden" });

  await visit("/admin/gallery", "后台图库管理");
  await expectText("后台图库管理", "巡检截图");
  const adminGalleryCardImg = await page.evaluate(() => {
    const img = document.querySelector("#gallery-grid img");
    return img
      ? {
          src: img.getAttribute("src") ?? "",
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        }
      : null;
  });
  await page.locator('#gallery-grid button[title="预览"]').first().click();
  await page.locator("#preview-modal[data-open]").waitFor({ state: "visible" });
  await page.waitForFunction(
    () => {
      const img = document.getElementById("preview-img");
      return Boolean(img && img.complete && img.naturalWidth > 0);
    },
    { timeout: 5000 },
  );
  const adminGalleryPreviewImg = await page.evaluate(() => {
    const img = document.getElementById("preview-img");
    return img
      ? {
          src: img.getAttribute("src") ?? "",
          complete: img.complete,
          naturalWidth: img.naturalWidth,
        }
      : null;
  });
  await page.keyboard.press("Escape");
  await page.locator("#preview-modal").waitFor({ state: "hidden" });
  check(
    "后台图库管理：卡片与预览弹窗均可加载已上传图片",
    Boolean(
      adminGalleryCardImg &&
      adminGalleryCardImg.src.startsWith("/uploads/") &&
      adminGalleryCardImg.complete &&
      adminGalleryCardImg.naturalWidth > 0 &&
      adminGalleryPreviewImg &&
      adminGalleryPreviewImg.src.startsWith("/uploads/") &&
      adminGalleryPreviewImg.complete &&
      adminGalleryPreviewImg.naturalWidth > 0,
    ),
    `card=${adminGalleryCardImg?.src}(${adminGalleryCardImg?.naturalWidth}px), preview=${adminGalleryPreviewImg?.src}(${adminGalleryPreviewImg?.naturalWidth}px)`,
  );
  const adminGalleryMetaText = await page.locator("#gallery-grid").first().innerText();
  await page.screenshot({ path: "screenshots/site-后台图库日期.png" });
  check(
    "后台图库管理：卡片展示上传日期且不显示 0 B 占位大小",
    /\d{4}-\d{2}-\d{2}/.test(adminGalleryMetaText) && !adminGalleryMetaText.includes("0 B"),
    adminGalleryMetaText.replace(/\s+/g, " ").slice(0, 120),
  );
  await visit("/admin/about", "后台关于管理");
  try {
    await page.waitForFunction(() => document.getElementById("about-name")?.value === "巡检站长", {
      timeout: 8000,
    });
    check("后台关于管理：名字字段回填「巡检站长」", true);
  } catch {
    check("后台关于管理：名字字段回填「巡检站长」", false, "超时未出现");
  }
  await page.locator('#about-form [data-editor-mode="preview"]').click();
  await page.locator("#about-form [data-markdown-preview]").waitFor({ state: "visible" });
  await page.locator('#about-form [data-editor-mode="preview"]').click();
  await page.locator("#about-form [data-markdown-preview]").waitFor({ state: "hidden" });
  await page.locator('#about-form [data-editor-mode="split"]').click();
  await page.locator("#about-form [data-markdown-preview]").waitFor({ state: "visible" });
  await page.locator('#about-form [data-editor-mode="split"]').click();
  await page.locator("#about-form [data-markdown-preview]").waitFor({ state: "hidden" });
  check("后台关于管理：理念支持预览与分栏再次点击取消回退到编辑态", true);
  await page.click("#about-name");
  await page.fill("#about-name", "临时改名测试");
  await page.waitForFunction(
    () => (document.getElementById("about-name")?.value ?? "") === "临时改名测试",
    undefined,
    { timeout: 3000 },
  );
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    () => (document.getElementById("about-name")?.value ?? "") === "巡检站长",
    undefined,
    { timeout: 3000 },
  );
  const aboutNameUndone = await page.inputValue("#about-name");
  const aboutBioBefore = await page.inputValue("#about-bio");
  await page.click("#about-bio");
  await page.fill("#about-bio", "临时简介测试");
  await page.waitForFunction(
    () => (document.getElementById("about-bio")?.value ?? "") === "临时简介测试",
    undefined,
    { timeout: 3000 },
  );
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    (expected) => (document.getElementById("about-bio")?.value ?? "") === expected,
    aboutBioBefore,
    { timeout: 3000 },
  );
  const aboutBioUndone = await page.inputValue("#about-bio");
  check(
    "后台关于管理：文本框与多行简介支持 Ctrl+Z 撤回至初始数据",
    aboutNameUndone === "巡检站长" && aboutBioUndone === aboutBioBefore,
    JSON.stringify({ aboutNameUndone, bioRestored: aboutBioUndone === aboutBioBefore }),
  );
  await page.screenshot({ path: "screenshots/site-后台关于管理.png" });

  await visit("/admin/api", "后台AI设置页");
  await expectText("后台AI设置页", "LLM API 设置");
  await page.waitForFunction(
    () => {
      const badgeText = document.getElementById("badge-llm")?.textContent?.trim() ?? "";
      return badgeText.length > 0 && badgeText !== "检测中";
    },
    undefined,
    { timeout: 8000 },
  );
  const llmModelBefore = await page.inputValue("#llm-model");
  await page.click("#llm-model");
  await page.fill("#llm-model", "temp-undo-model");
  await page.waitForFunction(
    () => (document.getElementById("llm-model")?.value ?? "") === "temp-undo-model",
    undefined,
    { timeout: 3000 },
  );
  await page.keyboard.press("Control+z");
  await page.waitForFunction(
    (expected) => (document.getElementById("llm-model")?.value ?? "") === expected,
    llmModelBefore,
    { timeout: 3000 },
  );
  const llmModelUndone = await page.inputValue("#llm-model");
  check(
    "后台AI设置页：模型名称自动补全输入框支持 Ctrl+Z 撤回",
    llmModelBefore !== "temp-undo-model" && llmModelUndone === llmModelBefore,
    `${llmModelBefore} -> ${llmModelUndone}`,
  );
  const adminLlmResult = await page.evaluate(async (question) => {
    const response = await fetch("/api/llm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: question }] }),
      signal: AbortSignal.timeout(5000),
    });
    return { status: response.status, ...(await response.json()) };
  }, adminLlmQuestion);
  check(
    "后台 LLM API：不传配置覆盖也能使用和访客聊天相同的模拟模型",
    adminLlmResult.status === 200 && adminLlmResult.ok && adminLlmResult.content === adminLlmReply,
    "HTTP " + adminLlmResult.status,
  );

  // Logout through the real UI: confirm dialog -> sign-out -> back to login.
  // The browser's own session cookie must stop resolving afterwards (the seed
  // cookie above belongs to a different session row and stays untouched).
  await page.click("#admin-logout");
  await page.locator("#admin-confirm-dialog[data-open]").waitFor({ state: "visible" });
  await page.click("#admin-dialog-confirm");
  await page.waitForURL((url) => url.pathname.endsWith("/admin/login"), { timeout: 10000 });
  check("后台登出跳转", page.url().endsWith("/admin/login"), page.url());
  const loggedOut = await page.evaluate(async () => {
    const response = await fetch("/api/auth/get-session");
    return response.json();
  });
  check("后台登出后会话失效", loggedOut === null, JSON.stringify(loggedOut));

  // Visitor chat through the mock provider and the real visitor SSE endpoint.
  await visit("/", "聊天前首页");
  await page.click("#agent-chat-fab");
  await page.locator("#agent-chat-panel[data-open]").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("agent-chat-panel")).opacity === "1",
    { timeout: 3000 },
  );
  await page.screenshot({ path: "screenshots/site-聊天欢迎态.png" });
  const starterCount = await page.locator("[data-agent-starter]").count();
  check("AI 助手：极简空态无推荐问题提示词", starterCount === 0, `starter count=${starterCount}`);
  const desktopPanelDock = await measurePanelVsDock(page);
  check(
    `AI 助手：展开面板不遮挡底部 Dock（${desktopPanelDock.viewport}）`,
    !panelOverlapsDock(desktopPanelDock),
    `panel=[${desktopPanelDock.panel?.left},${desktopPanelDock.panel?.bottom}] dock.right=${desktopPanelDock.dock?.right}`,
  );
  const openChat = page.locator("#agent-chat-panel[data-open]");
  const reply = openChat.locator('[data-slot="agent-streaming-response"]');
  await page.emulateMedia({ reducedMotion: "no-preference" });
  // OpenAI cannot express late visitor events. Inject those only after the real terminal frame,
  // and pass through complete live frames so the mid-stream checks still run against the route.
  const lateEvents = await page.evaluateHandle(
    (events) => {
      const result = { injected: false };
      const originalFetch = window.fetch;
      window.fetch = async (...args) => {
        if (args[0] !== "/api/ai/chat" || args[1]?.method !== "POST") return originalFetch(...args);
        window.fetch = originalFetch;
        const response = await originalFetch(...args);
        if (!response.ok || !response.body) return response;
        let pending = "";
        const stream = response.body
          .pipeThrough(new TextDecoderStream())
          .pipeThrough(
            new TransformStream({
              transform(chunk, controller) {
                pending += chunk;
                const boundary = pending.lastIndexOf("\n\n") + 2;
                if (boundary < 2) return;
                const frames = pending.slice(0, boundary);
                pending = pending.slice(boundary);
                if (!result.injected && frames.includes('"type":"run.completed"')) {
                  result.injected = true;
                  controller.enqueue(frames + events);
                } else {
                  controller.enqueue(frames);
                }
              },
            }),
          )
          .pipeThrough(new TextEncoderStream());
        return new Response(stream, { status: response.status, headers: response.headers });
      };
      return result;
    },
    [
      { type: "text.delta", delta: "多余片段" },
      { type: "run.completed", content: "重复完成事件" },
      { type: "run.failed", message: "迟到的失败事件" },
    ]
      .map((event) => "data: " + JSON.stringify(event) + "\n\n")
      .join(""),
  );
  await page.fill("#agent-chat-input", "葡萄种植指南");
  const [chatResponse] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url() === base + "/api/ai/chat" && response.request().method() === "POST",
      { timeout: 5000 },
    ),
    page.click("#agent-chat-send"),
  ]);
  const indicator = openChat.locator('[data-slot="thinking-indicator"]');
  await indicator.waitFor({ state: "visible", timeout: 5000 });
  const dots = await indicator.locator(".agent-chat-thinking-dot").evaluateAll((elements) =>
    elements.map((dot) => ({
      width: dot.getBoundingClientRect().width,
      height: dot.getBoundingClientRect().height,
      animation: getComputedStyle(dot).animationName,
    })),
  );
  check(
    "AI 助手：思考时显示三枚 CSS 动画圆点，不画 Canvas",
    dots.length === 3 &&
      dots.every(
        ({ width, height, animation }) => width > 0 && height > 0 && animation !== "none",
      ) &&
      (await openChat.locator("canvas").count()) === 0,
    JSON.stringify(dots),
  );
  await page.screenshot({ path: "screenshots/site-聊天思考态.png" });
  markdownStream.write({ content: markdownDeltas[0] });
  await reply.getByText("种植要点", { exact: true }).waitFor({ state: "visible", timeout: 5000 });
  await reply.getByText("**阳光", { exact: true }).waitFor({ state: "visible", timeout: 5000 });

  await page.click("#agent-chat-history");
  const historyMenu = page.locator("#agent-chat-history-menu");
  await historyMenu.getByRole("button", { name: /^葡萄种植指南/ }).click({ timeout: 5000 });
  await historyMenu.waitFor({ state: "hidden", timeout: 5000 });
  await openChat
    .getByRole("button", { name: "停止生成" })
    .waitFor({ state: "visible", timeout: 5000 });
  markdownStream.write({ content: markdownDeltas[1] });
  const blockCode = reply.locator("pre code").filter({ hasText: /^编号 \[1\]\s*$/ });
  await blockCode.waitFor({ state: "visible", timeout: 5000 });
  await reply
    .locator("strong")
    .filter({ hasText: /^阳光充足$/ })
    .waitFor({
      state: "visible",
      timeout: 5000,
    });
  check("AI 助手：重新选择当前会话后仍接收增量，渲染跨帧粗体和未闭合围栏", true);

  markdownStream.write({ content: markdownDeltas[2] });
  markdownStream.end();
  check("AI 助手：流式请求 HTTP 200", chatResponse.status() === 200);
  await openChat.getByRole("button", { name: "发送", exact: true }).waitFor({
    state: "visible",
    timeout: 5000,
  });
  await reply.getByText("记录完成。", { exact: true }).waitFor({ state: "visible", timeout: 5000 });
  check(
    "AI 助手：Markdown 保留强调、换行、列表、引用块和代码语义",
    (await reply.locator("em").textContent({ timeout: 5000 })) === "通风" &&
      (await reply.locator("p br").count()) === 1 &&
      (await reply.locator("ul > li").allTextContents()).join("/") === "浇水/修剪" &&
      (await reply.locator("ol > li").allTextContents()).join("/") === "选苗/定植" &&
      (await reply.locator("blockquote").textContent({ timeout: 5000 }))?.trim() === "注意排水" &&
      (await reply.locator("p code").textContent({ timeout: 5000 })) === "[1]" &&
      (await blockCode.count()) === 1,
  );
  const lateEventText = await openChat.innerText();
  check(
    "AI 助手：完成后只保留一条回复，忽略迟到的增量与终止事件",
    (await lateEvents.evaluate(({ injected }) => injected)) &&
      (await reply.count()) === 1 &&
      !/多余片段|重复完成事件|迟到的失败事件/.test(lateEventText),
  );

  const streamingDecorations = reply.locator(
    '[data-slot="thinking-shimmer"], [data-slot="thinking-indicator"], .agent-chat-thinking-dot, [class~="motion-safe:animate-caret-blink"]',
  );
  check(
    "AI 助手：完成后不再渲染闪光文字、思考圆点和流式光标",
    (await streamingDecorations.count()) === 0,
  );

  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
  await reply.getByRole("button", { name: "复制回复" }).click({ timeout: 5000 });
  await reply
    .getByRole("button", { name: "已复制回复" })
    .waitFor({ state: "visible", timeout: 5000 });
  const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
  check(
    "AI 助手：复制回复保留原始 Markdown",
    clipboardText.replaceAll("\r\n", "\n") === markdownReply,
  );

  // Verify AgentActivity renders, expands on click, and shows the retrieval query.
  const agentActivity = page.locator('#agent-chat-panel [data-slot="agent-activity"]').first();
  await agentActivity.waitFor({ state: "visible", timeout: 5000 });
  const activityToggle = agentActivity.locator("button").first();
  if ((await activityToggle.getAttribute("aria-expanded")) !== "true") {
    await activityToggle.click();
  }
  await page.waitForFunction(
    () => {
      const root = document.querySelector('#agent-chat-panel [data-slot="agent-activity"]');
      if (!root) return false;
      const disclosure = root.querySelector('[data-slot="agent-disclosure"]');
      if (!disclosure) return false;
      return (
        disclosure.getAttribute("data-state") === "open" &&
        !disclosure.hasAttribute("inert") &&
        disclosure.getBoundingClientRect().height > 0 &&
        (disclosure.textContent || "").includes("葡萄种植指南")
      );
    },
    { timeout: 5000 },
  );
  check("AI 助手：活动过程面板展开并显示站内检索词", true);
  await activityToggle.click();
  await page.waitForFunction(
    () => {
      const disclosure = document.querySelector(
        '#agent-chat-panel [data-slot="agent-activity"] [data-slot="agent-disclosure"]',
      );
      return disclosure?.getAttribute("data-state") === "closed" && disclosure.clientHeight === 0;
    },
    undefined,
    { timeout: 5000 },
  );
  const runningLoops = await agentActivity
    .locator('[data-slot="agent-disclosure"]')
    .evaluate(
      (disclosure) =>
        disclosure
          .getAnimations({ subtree: true })
          .filter(
            (animation) =>
              animation.playState === "running" &&
              animation.effect?.getTiming().iterations === Infinity,
          ).length,
    );
  check("AI 助手：活动面板收起后内容高度归零，内部没有运行中的无限动画", runningLoops === 0);

  // Verify inline [1] citation marker renders and expands [data-slot="citations"] to the article link.
  const citationMarkers = reply.locator('[data-slot="citation-marker"]');
  const citationMarker = reply
    .locator("p")
    .filter({ hasText: "根据站内文章" })
    .locator('[data-slot="citation-marker"]');
  await citationMarker.waitFor({ state: "visible", timeout: 5000 });
  const citationMarkerText = ((await citationMarker.textContent()) || "").trim();
  check(
    "AI 助手：只有正文 [1] 渲染为引用角标，代码里的 [1] 保留原文",
    citationMarkerText === "1" && (await citationMarkers.count()) === 1,
    `text=${citationMarkerText}`,
  );
  await citationMarker.click();
  const citations = page.locator('#agent-chat-panel [data-slot="citations"]').first();
  await citations.waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    (href) => {
      const root = document.querySelector('#agent-chat-panel [data-slot="citations"]');
      if (!root) return false;
      const disclosure = root.querySelector('[data-slot="agent-disclosure"]');
      const link = root.querySelector(`a[href="${href}"]`);
      if (!disclosure || !link) return false;
      const rect = link.getBoundingClientRect();
      return (
        disclosure.getAttribute("data-state") === "open" &&
        !disclosure.hasAttribute("inert") &&
        getComputedStyle(disclosure).opacity === "1" &&
        rect.width > 0 &&
        rect.height >= 24
      );
    },
    grapeHref,
    { timeout: 5000 },
  );
  await page.screenshot({ path: "screenshots/site-聊天流式回复.png" });
  check(`AI 助手：点击引用角标展开参考来源并指向 ${grapeHref}`, true);

  // Start new chat -> open history dropdown -> verify saved session & switch back
  await page.click("#agent-chat-new");
  await page.waitForFunction(
    () => (document.getElementById("agent-chat-messages")?.children.length ?? 0) <= 1,
    { timeout: 3000 },
  );
  await page.click("#agent-chat-history");
  await page.locator("#agent-chat-history-menu").waitFor({ state: "visible", timeout: 3000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("agent-chat-history-menu")).opacity === "1",
    { timeout: 3000 },
  );
  await page.screenshot({ path: "screenshots/site-聊天消息记录.png" });
  const savedHistoryItem = page.locator("[data-chat-session-item]").first();
  await savedHistoryItem.waitFor({ state: "visible", timeout: 3000 });
  await savedHistoryItem.locator("button").first().click();
  await page
    .getByText("这是巡检流式回复。", { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 5000 });
  await page
    .locator('#agent-chat-panel [data-slot="citations"]')
    .first()
    .waitFor({ state: "visible", timeout: 5000 });
  await reply.locator("strong", { hasText: "阳光充足" }).waitFor({ timeout: 5000 });
  const restoredActivity = openChat.locator('[data-slot="agent-activity"]').first();
  const restoredToggle = restoredActivity.locator("button").first();
  if ((await restoredToggle.getAttribute("aria-expanded", { timeout: 5000 })) !== "true") {
    await restoredToggle.click({ timeout: 5000 });
  }
  await restoredActivity
    .locator('[data-slot="agent-disclosure"][data-state="open"]')
    .getByText("葡萄种植指南", { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: 5000 });
  await restoredActivity.scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.screenshot({ path: "screenshots/site-聊天恢复历史.png" });
  check("AI 助手：从消息记录恢复 Markdown、引用和站内检索活动", true);

  await reply.getByRole("link", { name: "阅读种植全文", exact: true }).click({ timeout: 5000 });
  await page.waitForURL(base + markdownArticleHref, { timeout: 5000 });
  await page.locator("main article#article-content").getByText("阳光充足").waitFor({
    state: "visible",
    timeout: 5000,
  });
  await openChat.waitFor({ state: "visible", timeout: 5000 });
  check("AI 助手：Markdown 链接打开文章并保留查询参数、锚点和聊天面板", true, page.url());
  await page.locator("#agent-chat-context").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-page-transition"),
    undefined,
    { timeout: 3000 },
  );
  const contextMeta = await page.evaluate(() => {
    const title = document.querySelector("#agent-chat-panel h2")?.getBoundingClientRect();
    const chip = document.getElementById("agent-chat-context");
    const chipRect = chip?.getBoundingClientRect();
    const history = document.getElementById("agent-chat-history")?.getBoundingClientRect();
    const sameRow = Boolean(
      title &&
      chipRect &&
      history &&
      Math.abs((title.top + title.bottom) / 2 - (chipRect.top + chipRect.bottom) / 2) <= 4,
    );
    const nonOverlapping = Boolean(
      title &&
      chipRect &&
      history &&
      chipRect.left >= title.right - 0.5 &&
      chipRect.right <= history.left + 0.5,
    );
    return {
      text: chip?.innerText.trim() ?? "",
      sameRow,
      nonOverlapping,
    };
  });
  await page.screenshot({ path: "screenshots/site-AI上下文关联.png" });
  check(
    "AI 助手：文章详情页标题栏内显示纯文章标题关联标签",
    contextMeta.text === "葡萄种植指南" && contextMeta.sameRow && contextMeta.nonOverlapping,
    JSON.stringify(contextMeta),
  );
  await page.click("#agent-chat-new");
  await page.fill("#agent-chat-input", pageContextQuestion);
  const [pageContextRequest] = await Promise.all([
    page.waitForRequest(
      (request) => request.url() === `${base}/api/ai/chat` && request.method() === "POST",
      { timeout: 5000 },
    ),
    page.click("#agent-chat-send"),
  ]);
  const { currentPath } = pageContextRequest.postDataJSON();
  check("AI 助手：请求携带当前文章路径", currentPath === grapeHref, currentPath);

  await openChat
    .getByRole("button", { name: "复制回复" })
    .waitFor({ state: "visible", timeout: 5000 });
  check(
    "AI 助手：mock 收到优先引用的当前文章与正文摘录",
    pageContextPrompt.includes(`- [1] 葡萄种植指南 — ${grapeHref}`) &&
      pageContextPrompt.includes("当前正在浏览") &&
      pageContextPrompt.includes("阳光充足"),
  );
  await page.click("#agent-chat-context-dismiss");
  await page.locator("#agent-chat-context").waitFor({ state: "hidden", timeout: 3000 });
  await page.fill("#agent-chat-input", "取消关联测试");
  const [dismissedRequest] = await Promise.all([
    page.waitForRequest(
      (request) => request.url() === `${base}/api/ai/chat` && request.method() === "POST",
      { timeout: 5000 },
    ),
    page.click("#agent-chat-send"),
  ]);
  const dismissedBody = dismissedRequest.postDataJSON();
  check(
    "AI 助手：点击 × 取消关联后不再携带 currentPath",
    dismissedBody.currentPath === undefined,
    JSON.stringify(dismissedBody),
  );
  await openChat
    .getByRole("button", { name: "复制回复" })
    .waitFor({ state: "visible", timeout: 5000 });
  check(
    "AI 助手：mock 收到关于页引用与简介",
    pageContextPrompt.includes("- [2] 关于博主 — /about") &&
      pageContextPrompt.includes("全站巡检的关于页介绍"),
  );
  await openChat.getByRole("button", { name: "查看引用 2", exact: true }).click();
  const aboutCitation = openChat.locator('[data-slot="citations"] a[href="/about"]');
  await aboutCitation
    .getByText("关于", { exact: true })
    .waitFor({ state: "visible", timeout: 5000 });
  await aboutCitation.click();
  await page.waitForURL((url) => url.pathname === "/about", { timeout: 5000 });
  await page
    .locator("main")
    .getByRole("heading", { name: "巡检站长", exact: true })
    .waitFor({ state: "visible", timeout: 5000 });
  await aboutCitation.waitFor({ state: "visible", timeout: 5000 });
  await page.screenshot({ path: "screenshots/site-聊天关于页引用.png" });
  check("AI 助手：关于引用可展开并导航到关于页，聊天保持打开", true);

  // Mobile viewport (375x812) check: zero horizontal overflow and non-overlapping Dock + FAB.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${base}/`, { waitUntil: "networkidle" });
  const mobileDock = page.locator('[data-slot="public-dock"]');
  const mobileFab = page.locator("#agent-chat-fab");
  await mobileDock.waitFor({ state: "visible", timeout: 5000 });
  await mobileFab.waitFor({ state: "visible", timeout: 5000 });
  const mobileMetrics = await page.evaluate(() => {
    const dockEl = document.querySelector('[data-slot="public-dock"]');
    const fabEl = document.getElementById("agent-chat-fab");
    const dockRect = dockEl?.getBoundingClientRect();
    const fabRect = fabEl?.getBoundingClientRect();
    return {
      scrollWidth: document.documentElement.scrollWidth,
      dockRect: dockRect
        ? {
            top: dockRect.top,
            bottom: dockRect.bottom,
            width: dockRect.width,
            height: dockRect.height,
          }
        : null,
      fabRect: fabRect
        ? {
            top: fabRect.top,
            bottom: fabRect.bottom,
            width: fabRect.width,
            height: fabRect.height,
          }
        : null,
    };
  });
  check(
    "移动端（375×812）：无横向溢出",
    mobileMetrics.scrollWidth <= 375,
    `scrollWidth=${mobileMetrics.scrollWidth}`,
  );
  const mobileNoOverlap = Boolean(
    mobileMetrics.dockRect &&
    mobileMetrics.fabRect &&
    mobileMetrics.dockRect.width > 0 &&
    mobileMetrics.dockRect.height > 0 &&
    mobileMetrics.fabRect.width > 0 &&
    mobileMetrics.fabRect.height > 0 &&
    mobileMetrics.fabRect.bottom <= mobileMetrics.dockRect.top + 1,
  );
  check(
    "移动端（375×812）：底部 Dock 与 AI 助手按钮同时可见且不重叠",
    mobileNoOverlap,
    mobileMetrics.dockRect && mobileMetrics.fabRect
      ? `fab.bottom=${Math.round(mobileMetrics.fabRect.bottom)}, dock.top=${Math.round(mobileMetrics.dockRect.top)}`
      : `dock=${Boolean(mobileMetrics.dockRect)}, fab=${Boolean(mobileMetrics.fabRect)}`,
  );
  await page.screenshot({ path: "screenshots/site-移动端Dock.png" });
  await mobileFab.click();
  await page.locator("#agent-chat-panel[data-open]").waitFor({ state: "visible", timeout: 5000 });
  // The open animation scales the panel from 0.94, so measure only after it settles.
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("agent-chat-panel")).opacity === "1",
    { timeout: 3000 },
  );
  const mobilePanelDock = await measurePanelVsDock(page);
  check(
    "移动端（375×812）：展开的 AI 助手面板不遮挡底部 Dock",
    !panelOverlapsDock(mobilePanelDock),
    `panel=[${mobilePanelDock.panel?.left},${mobilePanelDock.panel?.bottom}] dock.right=${mobilePanelDock.dock?.right}`,
  );
  await page.screenshot({ path: "screenshots/site-移动端聊天面板.png" });
  await page.setViewportSize({ width: 1280, height: 720 });

  check("无页面未捕获异常", pageErrors.length === 0, pageErrors.join(" | "));
  const blocking = consoleErrors.filter((error) => !consoleErrorTolerated(error));
  check("无控制台错误", blocking.length === 0, blocking.slice(0, 5).join(" | "));
  if (consoleErrors.length > blocking.length) {
    console.log(
      `  （豁免 ${consoleErrors.length - blocking.length} 条已知环境噪音：404 页文档状态）`,
    );
  }

  // Evidence line payload: the seeded session must still resolve server-side.
  adminSession = await (await api("/api/auth/get-session", { headers: { cookie: token } })).json();
} catch (error) {
  failures.push(`流程中断: ${error.message}`);
  await page.screenshot({ path: "screenshots/site-99-failure.png" }).catch(() => {});
} finally {
  await browser.close();
  server.kill();
  mockLlm.close();
}

if (failures.length > 0) {
  console.error(`\n全站巡检失败（${failures.length} 项）:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `\n全站巡检全部通过（后台会话已建立：better-auth ${adminSession?.user?.username ?? "anonymous"}）。`,
);
