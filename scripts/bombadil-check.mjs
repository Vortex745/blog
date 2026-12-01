/**
 * Property-based UI test runner powered by @antithesishq/bombadil (v0.8.0).
 *
 * Boots the built `apps/web/server.mjs` with an in-memory SQLite database and
 * loopback OpenAI-compatible SSE mock, seeds sample content, launches standalone headless Chrome
 * on Windows with CDP, bridges CDP into WSL Ubuntu, and runs both the public
 * and authenticated admin Bombadil property campaigns.
 *
 * Usage: node scripts/bombadil-check.mjs   (requires `vite build` first)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createBrowserFixtureDirectory, startMockOpenAi } from "./mock-openai-sse.mjs";

const ADMIN_PASSWORD = "bombadil-check-password";
const WSL_DISTRO = process.env.WSL_DISTRO;

function wslArgsPrefix() {
  return WSL_DISTRO ? ["-d", WSL_DISTRO, "--"] : ["--"];
}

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

function resolveWslRepoPath() {
  const winCwd = process.cwd();
  try {
    return execFileSync(
      "wsl",
      [...wslArgsPrefix(), "wslpath", "-u", winCwd.replaceAll("\\", "/")],
      { encoding: "utf8" },
    ).trim();
  } catch {
    return winCwd
      .replace(/^([A-Za-z]):/, (_, drive) => `/mnt/${drive.toLowerCase()}`)
      .replaceAll("\\", "/");
  }
}

const PORT = await getFreePort();
const CDP_PORT = await getFreePort();
const REPO_WSL_PATH = resolveWslRepoPath();
const fixtureDirectory = createBrowserFixtureDirectory();

function findChromeExecutable() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const localAppData = process.env.LOCALAPPDATA || "";
  const pwDir = join(localAppData, "ms-playwright");
  if (existsSync(pwDir)) {
    const dirs = readdirSync(pwDir)
      .filter((d) => d.startsWith("chromium-"))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidate = join(pwDir, dir, "chrome-win64", "chrome.exe");
      if (existsSync(candidate)) return candidate;
    }
  }
  const sysChrome = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
  if (existsSync(sysChrome)) return sysChrome;
  throw new Error("未找到可用的 Chrome / Chromium 可执行文件");
}

const mockLlm = await startMockOpenAi({
  apiKey: "bombadil-check-llm-key",
  model: "bombadil-check-model",
  onChat(_messages, stream) {
    for (const part of ["Bombadil ", "属性测试 ", "流式回复。"]) {
      stream.write({ content: part });
    }
    stream.end();
  },
});

const server = spawn(process.execPath, [resolve("apps/web/server.mjs")], {
  cwd: fixtureDirectory,
  env: {
    ...process.env,
    NODE_ENV: "production",
    HOST: "127.0.0.1",
    PORT: String(PORT),
    SQLITE_DB_PATH: ":memory:",
    UPLOAD_DIR: join(fixtureDirectory, "uploads"),
    ADMIN_USERNAME: "admin",
    ADMIN_PASSWORD,
    ADMIN_SECRET: "bombadil-check-secret-key-32-chars",
    ...mockLlm.env,
  },
  stdio: ["ignore", "ignore", "pipe"],
});
let serverExitCode = null;
server.on("exit", (code) => {
  serverExitCode = code ?? 1;
});
server.stderr.on("data", (data) => process.stderr.write(`[server] ${data}`));

const base = `http://127.0.0.1:${PORT}`;

async function waitForUrl(url, { timeoutMs = 30000, checkServer = false } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (checkServer && serverExitCode !== null) {
      throw new Error(`服务端提前退出（退出码 ${serverExitCode}）`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((done) => setTimeout(done, 250));
  }
  throw new Error(`服务未在规定时间内就绪: ${url}`);
}

async function seedContent() {
  const login = await fetch(`${base}/api/auth/sign-in/username`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username: "admin", password: ADMIN_PASSWORD }),
  });
  if (!login.ok) throw new Error(`登录失败: ${login.status}`);

  const rawCookies = login.headers.getSetCookie();
  const cookieHeader = rawCookies.map((entry) => entry.split(";")[0]).join("; ");
  const auth = { "content-type": "application/json", cookie: cookieHeader };

  const put = async (path, body) => {
    const res = await fetch(`${base}${path}`, {
      method: "PUT",
      headers: auth,
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`种子写入 ${path} 失败: ${res.status}`);
  };

  await put("/api/articles", [
    {
      id: "local-grape",
      title: "葡萄种植指南",
      description: "从零开始的葡萄种植笔记",
      content:
        "## 光照\n\n葡萄喜欢阳光充足的环境。\n\n| 阶段 | 指标 | 参考值 |\n| :--- | :---: | ---: |\n| 萌芽期 | 温度 | 15–20℃ |\n| 成熟期 | 糖度 | 18% |\n\n### 浇水\n\n保持土壤透气。",
      tags: ["农艺", "笔记"],
    },
    {
      id: "local-coffee",
      title: "咖啡冲煮入门",
      description: "手冲咖啡第一课",
      content: "手冲咖啡需要现磨咖啡豆。",
      tags: ["生活"],
    },
  ]);

  await put("/api/projects", [
    {
      id: "local-pi-cli",
      title: "PI 终端助手",
      description:
        "命令行里的 AI 助手\n\n| 模块 | 技术选型 | 说明 |\n| :--- | :--- | :--- |\n| 前端 | TypeScript, React 19, TanStack Start, Tailwind CSS | 双栏卡片 \\| 流式交互 |\n| 检索与存储 | `SQLite | Drizzle ORM`, Better Auth | 全文检索与管理后台鉴权 |\n| 观测与部署 | OpenTelemetry, Docker Compose, Caddy | 自动证书与健康检查 |",
      category: "工具",
      tech: "TypeScript,Node",
      githubUrl: "https://github.com/zijin-studio/pi-terminal-assistant-monorepo-workspace",
      url: "pi-terminal-assistant.zijin.online/workspace/interactive-preview/v2",
    },
    {
      id: "local-hiking-ai",
      title: "徒步路线 AI 规划师",
      description: "基于地形与天气数据的户外徒步路线规划助手。",
      category: "Web",
      tech: "TypeScript,React",
      githubUrl: "github.com/zijin-studio/hiking-ai-route-planner-agent",
      url: "内部站点 / hiking-ai.internal.local/routes/v1/explore",
    },
  ]);

  await put("/api/about", {
    about: {
      name: "巡检站长",
      role: "独立开发者",
      bio: "这是一段用于属性测试的简介。",
      description: "专注于现代 Web 架构与简洁界面。",
      philosophy: ["设计高于装饰。"],
      skills: ["TypeScript", "React"],
    },
  });

  const form = new FormData();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  );
  form.append("image", new Blob([png], { type: "image/png" }), "shot.png");
  const upload = await fetch(`${base}/api/upload/content`, {
    method: "POST",
    headers: { cookie: cookieHeader, origin: base },
    body: form,
  });
  if (!upload.ok) throw new Error(`上传图片失败: ${upload.status}`);
  const { image } = await upload.json();

  await put("/api/gallery", [
    { id: "shot-1", title: "巡检截图一", imageData: image.url },
    { id: "shot-2", title: "巡检截图二", imageData: image.url },
  ]);

  return { rawCookies, cookieHeader };
}

function startCdpRelay(cdpPort) {
  const pyScript = `
import asyncio, base64, sys

loop = None
writers = {}

async def handle_client(reader, writer):
    cid = id(writer) & 0xffffffff
    writers[cid] = writer
    sys.stdout.write(f"OPEN {cid}\\n")
    sys.stdout.flush()
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            b64 = base64.b64encode(data).decode("ascii")
            sys.stdout.write(f"DATA {cid} {b64}\\n")
            sys.stdout.flush()
    except Exception:
        pass
    finally:
        writers.pop(cid, None)
        sys.stdout.write(f"CLOSE {cid}\\n")
        sys.stdout.flush()
        try:
            writer.close()
        except Exception:
            pass

async def stdin_pump():
    while True:
        line = await loop.run_in_executor(None, sys.stdin.readline)
        if not line:
            break
        parts = line.rstrip("\\n").split(" ", 2)
        op = parts[0]
        if not op or len(parts) < 2:
            continue
        cid = int(parts[1])
        w = writers.get(cid)
        if op == "DATA" and len(parts) == 3 and w:
            try:
                w.write(base64.b64decode(parts[2]))
                await w.drain()
            except Exception:
                pass
        elif op == "CLOSE" and w:
            writers.pop(cid, None)
            try:
                w.close()
            except Exception:
                pass

async def main():
    global loop
    loop = asyncio.get_running_loop()
    srv = await asyncio.start_server(handle_client, "127.0.0.1", ${cdpPort})
    sys.stdout.write("READY\\n")
    sys.stdout.flush()
    await stdin_pump()
    srv.close()

asyncio.run(main())
`;

  const proc = spawn("wsl", [...wslArgsPrefix(), "python3", "-u", "-c", pyScript], {
    stdio: ["pipe", "pipe", "pipe"],
  });
  proc.stderr.on("data", (d) => process.stderr.write(`[relay-err] ${d}`));

  const winSockets = new Map();
  let resolveReady;
  const ready = new Promise((r) => (resolveReady = r));

  let buf = "";
  proc.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    let idx;
    while ((idx = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 1);
      if (line === "READY") {
        resolveReady();
        continue;
      }
      const [op, idStr, payload] = line.split(" ");
      const cid = Number(idStr);
      if (op === "OPEN") {
        const sock = net.connect(cdpPort, "127.0.0.1");
        winSockets.set(cid, sock);
        sock.on("data", (data) => {
          if (!proc.stdin.destroyed) {
            proc.stdin.write(`DATA ${cid} ${data.toString("base64")}\n`);
          }
        });
        sock.on("close", () => {
          winSockets.delete(cid);
          if (!proc.stdin.destroyed) {
            proc.stdin.write(`CLOSE ${cid}\n`);
          }
        });
        sock.on("error", () => sock.destroy());
      } else if (op === "DATA") {
        winSockets.get(cid)?.write(Buffer.from(payload, "base64"));
      } else if (op === "CLOSE") {
        winSockets.get(cid)?.destroy();
        winSockets.delete(cid);
      }
    }
  });

  return {
    ready,
    close() {
      for (const sock of winSockets.values()) sock.destroy();
      proc.kill();
    },
  };
}

function shellEscapeSingle(value) {
  return `'${value.replaceAll("'", "'\"'\"'")}'`;
}

function parseSetCookieHeader(header, originUrl) {
  const parts = header.split(";").map((part) => part.trim());
  const [nameValue, ...attrs] = parts;
  const eq = nameValue.indexOf("=");
  const name = eq >= 0 ? nameValue.slice(0, eq).trim() : nameValue;
  const value = eq >= 0 ? nameValue.slice(eq + 1).trim() : "";
  const cookie = { name, value, url: originUrl };
  for (const attr of attrs) {
    const lower = attr.toLowerCase();
    if (lower === "secure") cookie.secure = true;
    else if (lower === "httponly") cookie.httpOnly = true;
    else if (lower.startsWith("path=")) cookie.path = attr.slice(5);
    else if (lower.startsWith("samesite=")) {
      const mode = attr.slice(9).toLowerCase();
      if (mode === "strict") cookie.sameSite = "Strict";
      else if (mode === "lax") cookie.sameSite = "Lax";
      else if (mode === "none") cookie.sameSite = "None";
    }
  }
  return cookie;
}

async function seedBrowserCookies(cdpPort, rawCookies, originUrl) {
  const versionRes = await fetch(`http://127.0.0.1:${cdpPort}/json/version`);
  const { webSocketDebuggerUrl } = await versionRes.json();
  const cookies = rawCookies.map((header) => parseSetCookieHeader(header, originUrl));

  await new Promise((resolveDone, rejectDone) => {
    const ws = new WebSocket(webSocketDebuggerUrl);
    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ id: 1, method: "Storage.setCookies", params: { cookies } }));
    });
    ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id !== 1) return;
      ws.close();
      if (msg.error) {
        rejectDone(new Error(`Storage.setCookies failed: ${msg.error.message}`));
      } else {
        resolveDone();
      }
    });
    ws.addEventListener("error", (err) => rejectDone(err));
  });
}

async function runBombadilCampaign({
  name,
  origin,
  specPath,
  timeLimit,
  cookies = [],
  allowUrls = [],
}) {
  console.log(`\n=== 开始 Bombadil 属性测试：${name} (${timeLimit}) ===`);
  const tracePath = `/tmp/bombadil-${name}.bin`;
  const args = [
    "browser",
    "test-external",
    "--remote-debugger",
    `http://127.0.0.1:${CDP_PORT}`,
    "--create-target",
    "--exit-on-violation",
    "--time-limit",
    timeLimit,
    "--output-path",
    tracePath,
    "--output-path-overwrite",
  ];
  for (const cookie of cookies) {
    args.push("--cookie", cookie);
  }
  for (const allowUrl of allowUrls) {
    args.push("--allow-url", allowUrl);
  }
  args.push(origin, specPath);

  const cmd = `export PATH="$HOME/.local/bin:$PATH"; cd ${shellEscapeSingle(REPO_WSL_PATH)} && bombadil ${args.map(shellEscapeSingle).join(" ")}`;
  const child = spawn("wsl", [...wslArgsPrefix(), "bash", "-lc", cmd], {
    stdio: "inherit",
  });

  const code = await new Promise((r) => child.on("close", r));
  if (code !== 0) {
    throw new Error(`Bombadil 测试「${name}」失败（退出码 ${code}，追踪文件 ${tracePath}）`);
  }
  console.log(`✔ Bombadil 属性测试「${name}」通过（无违例）`);
}

const profileDir = mkdtempSync(join(tmpdir(), "bombadil-chrome-"));
let chrome;
let relay;

try {
  await waitForUrl(`${base}/favicon.svg`, { checkServer: true });
  const { rawCookies } = await seedContent();

  const chromePath = findChromeExecutable();
  chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${CDP_PORT}`,
      "--remote-allow-origins=*",
      `--user-data-dir=${profileDir}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );

  await waitForUrl(`http://127.0.0.1:${CDP_PORT}/json/version`);
  relay = startCdpRelay(CDP_PORT);
  await relay.ready;

  // 1. 前台全站属性探索（覆盖桌/移动端视口、主题切换、图库灯箱、搜索筛选与导航）
  await runBombadilCampaign({
    name: "public",
    origin: `${base}/`,
    specPath: "scripts/bombadil/blog-public.spec.ts",
    timeLimit: "15s",
  });

  // 2. 管理后台带认证会话属性探索（覆盖 Sidebar/Sheet、弹窗 Dialog、Tabs、Select 与 CRUD 表单）
  // Better Auth 启用了 useSecureCookies（__Secure- 前缀），Bombadil CLI --cookie 不带 Secure 属性会被 CDP 拒收；
  // 通过浏览器级 CDP Storage.setCookies 保留原始 Set-Cookie 属性注入同一 Chrome 实例。
  await seedBrowserCookies(CDP_PORT, rawCookies, base);
  await runBombadilCampaign({
    name: "admin",
    origin: `${base}/admin`,
    specPath: "scripts/bombadil/blog-admin.spec.ts",
    timeLimit: "20s",
    allowUrls: [`http://127.0.0.1:${PORT}/admin*`],
  });

  console.log("\n全部 Bombadil 属性测试通过！");
} finally {
  relay?.close();
  chrome?.kill();
  server.kill();
  mockLlm.close();
  try {
    rmSync(profileDir, { recursive: true, force: true });
  } catch {}
}
