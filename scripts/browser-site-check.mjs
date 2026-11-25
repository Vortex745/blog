/**
 * Full-site browser check (prove-it gate).
 *
 * Boots the built Astro server against an in-memory SQLite and a mock agent
 * bridge (SSE), seeds every content module through the real admin APIs, then
 * walks the site in headless Chrome: public pages, article detail,
 * RSS/sitemap, 404, admin login, the admin article list, and the visitor AI
 * chat panel. Any page error or console error fails the run. Screenshots
 * land in screenshots/.
 *
 * Usage: node scripts/browser-site-check.mjs   (requires `bun run build` first)
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

// 4601 fell into this machine's Hyper-V excluded range (4511-4610); 4620 sits in the open 4611-4710 band.
const PORT = 4620;
const BRIDGE_TOKEN = "site-check-bridge-token";

function sseEvent(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

const bridge = createServer((req, res) => {
  if (req.url !== "/chat") {
    res.writeHead(404).end();
    return;
  }
  if (req.headers["x-agent-token"] !== BRIDGE_TOKEN) {
    res.writeHead(401).end();
    return;
  }
  req.resume();
  req.on("end", () => {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    for (const part of ["这是", "巡检", "流式回复。"]) {
      res.write(sseEvent({ type: "text.delta", delta: part }));
    }
    res.write(sseEvent({ type: "run.completed", content: "这是巡检流式回复。" }));
    res.end();
  });
});
await new Promise((resolve) => bridge.listen(0, "127.0.0.1", resolve));
const bridgePort = bridge.address().port;

const server = spawn(process.execPath, ["server.mjs"], {
  // The built Start bundle (dist/server/server.js) is wrapped by server.mjs,
  // which also serves dist/client statics and the uploads dir from cwd.
  // No UPLOAD_DIR override: files must be served right after being written to
  // apps/web/public/uploads — the runtime-uploads guarantee under Docker too.
  cwd: resolve("apps/web"),
  env: {
    ...process.env,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(PORT),
    SQLITE_DB_PATH: ":memory:",
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD: "site-check-password",
    ADMIN_SECRET: "site-check-secret",
    AGENT_BRIDGE_URL: `http://127.0.0.1:${bridgePort}`,
    AGENT_BRIDGE_TOKEN: BRIDGE_TOKEN,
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

  await put("/api/articles", [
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
  ]);
  await put("/api/projects", [
    {
      id: "pi-cli",
      title: "PI 终端助手",
      description: "命令行里的 AI 助手",
      category: "工具",
      tech: "Node",
    },
  ]);
  await put("/api/about", {
    about: { name: "巡检站长", bio: "这是一段用于全站巡检的关于页介绍。" },
  });
  await put("/api/home", {
    home: {
      heroTitle: "全站巡检种子标题 XYZ42",
      quoteText: "巡检引言 ABC99",
      quoteAuthor: "Prove It",
    },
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
  await put("/api/gallery", [{ id: "shot-1", title: "巡检截图", imageData: image.url }]);
  return cookie;
}

const failures = [];
let adminSession = null;
function check(name, ok, detail = "") {
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(name);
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
const CONSOLE_TOLERATED_PREFIXES = [`${base}/definitely-not-a-page`];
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

async function checkCossThemeAndSearch() {
  await page
    .locator('.search-result-card[data-slot="card"]')
    .first()
    .waitFor({ state: "visible", timeout: 8000 });
  check("coss ui：动态搜索结果 Card 渲染", true);

  const lightBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.click("#theme-toggle");
  await page.waitForFunction(() => document.documentElement.classList.contains("dark"));
  const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(
    "coss ui：主题切换按钮切换深色模式",
    darkBg !== lightBg,
    `light=${lightBg} -> dark=${darkBg}`,
  );
  await page.screenshot({ path: "screenshots/site-搜索页深色模式.png" });
  await page.click("#theme-toggle");
  await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
}

async function checkQuoteLayout(label, authorId) {
  const layout = await page.evaluate((id) => {
    const author = document.getElementById(id);
    const panel = author?.closest('[data-slot="frame-panel"]');
    const sep = author?.previousElementSibling;
    if (!author || !panel || !sep) return null;
    const aRect = author.getBoundingClientRect();
    const pRect = panel.getBoundingClientRect();
    const sRect = sep.getBoundingClientRect();
    return {
      sepWidth: sRect.width,
      authorRight: aRect.right,
      panelRight: pRect.right,
      authorLeft: aRect.left,
      panelLeft: pRect.left,
    };
  }, authorId);
  const ok =
    layout !== null &&
    layout.sepWidth <= 32 &&
    layout.authorRight <= layout.panelRight + 1 &&
    layout.authorLeft >= layout.panelLeft - 1;
  check(
    `${label}：引言分隔线与署名在卡片边界内`,
    ok,
    layout
      ? `sep=${layout.sepWidth.toFixed(1)}px author=[${layout.authorLeft.toFixed(1)},${layout.authorRight.toFixed(1)}] panel=[${layout.panelLeft.toFixed(1)},${layout.panelRight.toFixed(1)}]`
      : "缺少元素",
  );
}

try {
  await visit("/", "首页");
  await expectText("首页", "全站巡检种子标题 XYZ42");
  await expectText("首页", "葡萄种植指南");
  await checkQuoteLayout("首页", "quote-author");
  const primaryHeroCtaCount = await page.locator('[data-slot="primary-hero-cta"]').count();
  check(
    "首页：「浏览项目」按钮已移除扩展动效（使用标准 Button）",
    primaryHeroCtaCount === 0,
    `primary-hero-cta count=${primaryHeroCtaCount}`,
  );
  const footerCount = await page.locator("footer").count();
  check("首页：无底部 footer 横条", footerCount === 0, `footer count=${footerCount}`);

  await visit("/articles", "文章列表");
  await expectText("文章列表", "葡萄种植指南");

  await visit("/articles/local-grape", "文章详情");
  await expectText("文章详情", "阳光充足");

  await visit("/projects", "项目列表");
  await expectText("项目列表", "PI 终端助手");

  await visit("/projects/local-pi-cli", "项目详情");

  await visit("/about", "关于页");
  await expectText("关于页", "全站巡检的关于页介绍");

  await visit("/archive", "归档页");
  await expectText("归档页", "葡萄种植指南");

  await visit("/gallery", "图库页");
  await expectText("图库页", "巡检截图");
  await page.locator(".gallery-card").first().click();
  await page.locator("#lightbox-root[data-open]").waitFor({ state: "visible" });
  await page.locator("#lightbox-image").waitFor({ state: "visible" });
  check("coss ui：图库灯箱 Dialog 打开并展示图片", true);
  await page.screenshot({ path: "screenshots/site-图库灯箱.png" });
  await page.locator("#lightbox-close").click();
  await page.locator("#lightbox-root").waitFor({ state: "hidden" });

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

  await visit("/definitely-not-a-page", "404页", 404);

  const rss = await (await api("/rss.xml")).text();
  check("/rss.xml 包含种子文章", rss.includes("葡萄种植指南"));
  const sitemapIndex = await (await api("/sitemap-index.xml")).text();
  check("/sitemap-index.xml 指向 sitemap-0", sitemapIndex.includes("sitemap-0.xml"));
  const sitemap = await (await api("/sitemap-0.xml")).text();
  check(
    "/sitemap-0.xml 含后台文章且不暴露后台路由",
    sitemap.includes("/articles/local-grape") &&
      sitemap.includes("/projects/local-pi-cli") &&
      !sitemap.includes("/admin/"),
  );

  // Admin: login through the real form, then walk ALL eight admin pages.
  await visit("/admin/login", "后台登录页");
  await expectText("后台登录页", "管理后台登录");
  await page.fill("#username", "admin");
  await page.fill("#password", "site-check-password");
  await page.click("#login-form button");
  await page.waitForURL((url) => !url.pathname.endsWith("/admin/login"), { timeout: 10000 });
  check("后台登录跳转", !page.url().endsWith("/admin/login"), page.url());
  await visit("/admin", "后台总览");
  await expectText("后台总览", "选择左侧菜单开始管理您的网站内容。");
  await expectText("后台总览", "站点仪表盘");
  await expectText("后台总览", "内容发布节奏");
  await expectText("后台总览", "内容资产构成");
  await expectText("后台总览", "运行状态与健康度");
  await expectText("后台总览", "葡萄种植指南");
  await page.locator('[role="tab"]', { hasText: "近 30 天" }).click();
  await page.locator('[role="tab"]', { hasText: "全部" }).first().click();
  await page.locator('[role="tab"]', { hasText: "近 12 个月" }).click();
  await page.locator("[data-donut-legend]").first().click();
  await page.locator("button", { hasText: "清除筛选" }).click();
  await page.click("#btn-refresh-dashboard");
  await page.screenshot({ path: "screenshots/site-后台仪表盘.png", fullPage: true });
  check("后台仪表盘：时间范围/图表跨度/环图联动筛选与刷新交互通过", true);
  await visit("/admin/home", "后台首页管理");
  await expectText("后台首页管理", "引导 AI 为首页自动生成每日前言和引言。");
  await checkQuoteLayout("后台首页管理", "preview-quote-author");
  await visit("/admin/projects", "后台项目管理");
  await expectText("后台项目管理", "PI 终端助手");
  await visit("/admin/articles", "后台文章管理");
  await expectText("后台文章管理", "葡萄种植指南");
  await page.click("#btn-add");
  await page.locator("#article-modal[data-open]").waitFor({ state: "visible" });
  check("coss ui：后台文章弹窗打开", true);
  await page.screenshot({ path: "screenshots/site-后台文章弹窗.png" });
  await page.click("#article-form button[type=submit]");
  await page
    .locator('[data-slot="toast-popup"]')
    .first()
    .waitFor({ state: "visible", timeout: 3000 });
  check("coss ui：后台 Toast 提示弹出", true);
  await page.click("#btn-cancel");
  await page.locator('#article-list [data-action="delete"]').first().click();
  await page.locator("#admin-confirm-dialog[data-open]").waitFor({ state: "visible" });
  check("coss ui：全局确认框弹出", true);
  await page.screenshot({ path: "screenshots/site-后台确认框.png" });
  await page.click("#admin-dialog-cancel");
  await page.locator("#admin-confirm-dialog").waitFor({ state: "hidden" });
  await visit("/admin/gallery", "后台图库管理");
  await expectText("后台图库管理", "巡检截图");
  await visit("/admin/about", "后台关于管理");
  try {
    await page.waitForFunction(() => document.getElementById("about-name")?.value === "巡检站长", {
      timeout: 8000,
    });
    check("后台关于管理：名字字段回填「巡检站长」", true);
  } catch {
    check("后台关于管理：名字字段回填「巡检站长」", false, "超时未出现");
  }
  await visit("/admin/api", "后台AI设置页");
  await expectText("后台AI设置页", "LLM API 设置");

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

  // Visitor chat against the mock agent bridge.
  await visit("/", "聊天前首页");
  await page.click("#agent-chat-fab");
  await page.locator("#agent-chat-panel[data-open]").waitFor({ state: "visible", timeout: 5000 });
  await page.waitForFunction(
    () => getComputedStyle(document.getElementById("agent-chat-panel")).opacity === "1",
    { timeout: 3000 },
  );
  await page.screenshot({ path: "screenshots/site-聊天欢迎态.png" });
  await page.locator("[data-agent-starter]").first().click();
  const filledPrompt = await page.locator("#agent-chat-input").inputValue();
  check("AI 助手：点击推荐问题自动填充输入框", filledPrompt.length > 0, filledPrompt);
  await page.fill("#agent-chat-input", "这个博客讲什么？");
  await page.click("#agent-chat-send");
  await page
    .getByText("这是巡检流式回复。", { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 15000 });
  await page.locator('#agent-chat-panel button[aria-label="复制回复"]').first().waitFor({
    state: "visible",
    timeout: 5000,
  });
  await page.screenshot({ path: "screenshots/site-聊天流式回复.png" });
  check("AI 助手流式回复与复制操作渲染", true);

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
  bridge.close();
}

if (failures.length > 0) {
  console.error(`\n全站巡检失败（${failures.length} 项）:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `\n全站巡检全部通过（后台会话已建立：better-auth ${adminSession?.user?.username ?? "anonymous"}）。`,
);
