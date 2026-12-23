# 子衿博客

> 基于 TanStack Start + React + Tailwind CSS 构建的个人博客，带完整后台管理

![TanStack Start](https://img.shields.io/badge/TanStack_Start-1.x-00A97F?logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38B2AC?logo=tailwind-css&logoColor=white)
![GSAP](https://img.shields.io/badge/GSAP-3.x-88CE02?logo=greensock&logoColor=white)

## 技术栈

| 类别 | 技术                          |
| ---- | ----------------------------- |
| 框架 | TanStack Start 1.x + React 19 |
| 样式 | Tailwind CSS 4                |
| 动画 | GSAP 3                        |
| 构建 | Vite 8 + Bun + Turborepo      |
| 部署 | Docker + Node（srvx 运行时）  |

## 项目结构

```
├── apps/
│   └── web/                 # TanStack Start 应用（SSR 页面 + server routes + admin）
│       ├── src/
│       │   ├── routes/      # 页面、后台与 API 路由（rss/sitemap 也是 server route）
│       │   ├── lib/         # 服务端数据层与共享助手
│       │   ├── scripts/     # 客户端脚本（GSAP、玻璃材质、admin 共享模块）
│       │   └── styles/      # 全局与分页样式
│       ├── server.mjs       # 生产入口：静态资源 + Start fetch handler（srvx）
│       ├── vite.config.ts
│       └── package.json
├── packages/
│   ├── core/                # 框架无关领域层（Drizzle、Zod、鉴权、pi runtime）
│   └── ui/                  # 共享 React 组件（HeroOpening、GallerySort、AgentChat）
├── Dockerfile / docker-compose.yml / Caddyfile / scripts/
├── turbo.json / tsconfig.base.json
├── package.json             # workspace 根
└── README.md
```

## 快速开始

```bash
# 安装依赖
bun install

# 启动开发服务器
bun run dev

# 构建生产版本（turbo → vite build，产物 apps/web/dist）
bun run build

# 本地跑生产入口（端口取 PORT 环境变量，缺省 3000）
cd apps/web && PORT=4321 node server.mjs
```

后台在 `/admin`。

## 功能

### 前台

- 首页：Hero 区域 + 文章/项目/图库概览
- 文章：Markdown 渲染、目录导航、代码高亮
- 项目：作品展示卡片
- 图库：瀑布流相册，按来源分类筛选
- 关于：个人信息展示
- 响应式设计 + 深色模式
- GSAP 页面过渡与微交互动画

### 后台

- 登录认证：Better Auth username 登录，HttpOnly 会话 Cookie（SameSite=Strict）
- 首页管理：Hero 文案与展示内容编辑
- 文章管理：Markdown 编辑器 + LLM 润色
- 项目管理：封面图上传（ImgBB 图床）
- 图库管理：批量上传、URL 导入、拖拽排序
- 关于管理：头像与个人信息编辑

## 图床配置

图片上传使用 [ImgBB](https://imgbb.com/)，API Key 写入环境变量：

```bash
IMGBB_API_KEY="your-api-key"
```

格式支持 JPG、PNG、GIF、WebP、BMP、TIFF，单张最大 32MB。

## 数据库配置

后台内容统一存在 SQLite 里。数据库路径只有一个环境变量：

```bash
SQLITE_DB_PATH="./data/blog.sqlite"
```

## API Key 配置

所有服务端密钥从 `.env` 读取，`.env.example` 提供完整模板：

```bash
AI_GATEWAY_API_KEY="your-ai-gateway-key"
AI_CHAT_MODEL="openai/gpt-4o-mini"

LLM_API_KEY="your-openai-compatible-key"
IMGBB_API_KEY="your-imgbb-key"
GITHUB_TOKEN="optional-github-token"
```

## 访客 AI 助手

`/api/ai/chat` 先限流和检索站内内容，再通过博客进程内的 `pi-ai` 发起流式对话。访客助手优先使用已配置的 Gateway，否则与后台 AI 润色共用 `LLM_*`。在 `/admin/api` 保存直连配置后，两端的下一次直连请求即使用新配置，无需重启。

检索结果优先列出访客当前浏览的页面，包含标题、简介、文章摘录或关于页资料。模型可以用 `[1]`、`[2]` 引用。前端用 `x-agent-sources` 响应头显示可点击的来源。回复和推理仍走现有 SSE 格式。访客助手不调用外部工具。

成功回复后，SQLite 只保存访客原问题和助手最终回复，不存检索提示。模型最多读取最近 20 条历史消息，每个会话最多保存 40 条消息。`AGENT_SESSION_TTL_DAYS` 默认是 7，设为 0 时不清理过期会话。原侧车的 `./data/agent` 数据保留在原处，不导入 SQLite。

发布新版镜像后，由站长在部署目录执行 `docker compose up -d --remove-orphans blog` 下线旧容器。上线后用真实配置检查文章总结、关于页引用和直连模型切换。若回滚，恢复包含旧侧车配置的版本和退役前备份的完整 `agent/` 源码（包括 Git 忽略的 `workspace/SOUL.md`），再执行 `docker compose up -d --build agent blog`。仅回退 Git 不会恢复该文件。不要清理 `./data/agent` 或删除新版追加的 SQLite 表。

## 后台认证配置

后台使用 Better Auth 的用户名和密码登录。生产环境通过 Caddy 提供 HTTPS，会话使用 `__Secure-` 前缀的 HttpOnly Cookie（SameSite=Strict，有效期 24 小时）。没有注册入口，只有一个管理员。

后台必须在 `.env` 中显式设置 `ADMIN_SECRET`（Better Auth 会话签名密钥），缺失或留空时后台认证直接报错拒绝工作（登录接口与服务日志会给出待添加的 `.env` 行）。生成随机密钥：

```bash
node -e "console.log(crypto.randomBytes(48).toString('base64url'))"
```

把命令输出的随机串粘贴到 `.env` 中：

```bash
ADMIN_SECRET="<把上面命令输出的随机串粘贴到这里>"
```

同时设置 `ADMIN_USERNAME`（可选，默认 `admin`）和强密码 `ADMIN_PASSWORD`（必填，没有默认值）。管理员账号在第一次后台认证请求时自动种入数据库；`.env` 里改了 `ADMIN_PASSWORD` 后重启服务即生效（启动后按新密码重写凭据哈希）。本次升级会使旧的 JWT 会话 Cookie 失效，需要重新登录一次。

## Docker 部署

使用 Node 22 的多阶段镜像，在容器内构建 TanStack Start 生产包（vite build → `dist/server/server.js`，由 `apps/web/server.mjs` 在 srvx 上承载），由 Caddy 提供反向代理与自动 HTTPS。SQLite 原生模块在 Linux 中安装，运行镜像仅保留生产依赖，不需要额外的数据库服务。

首次部署先从 `.env.example` 复制出 `.env`（已有文件时沿用），设置 `ADMIN_USERNAME`、`ADMIN_PASSWORD` 及需要的 AI 密钥。Compose 将 `.env` 可写挂载到容器，后台保存 AI 设置会同步修改这个文件；每次启动都会重新读取它。密钥、现有数据库和上传图片均不会打包进镜像。

Linux 主机准备持久化目录，并允许容器的 `node` 用户（UID/GID 1000）读写：

```bash
mkdir -p data data/agent apps/web/public/uploads
sudo chown -R 1000:1000 data apps/web/public/uploads
sudo chown 1000:1000 .env
chmod 600 .env
```

从旧版本（Astro 单包布局）升级时，宿主机图片目录由 `./public/uploads` 变为 `./apps/web/public/uploads`，历史图片就地搬一次：

```bash
mv public/uploads/* apps/web/public/uploads/ 2>/dev/null || true
```

Windows / Docker Desktop 可直接使用本地目录挂载，无需执行上述 Linux 权限命令。

```bash
# 构建并启动（需要 Docker 引擎运行）
docker compose up -d --build

# 查看运行状态和日志
docker compose ps
docker compose logs -f blog

# 重启服务，重新加载 .env
docker compose restart blog

# 停止服务，宿主机数据仍保留
docker compose down
```

前台地址为 `https://blog.zijin.online`，后台入口为 `https://admin.zijin.online`。`blog.zijin.online` 和 `www.zijin.online` 上的 `/admin`、`/admin/` 及所有后台子路径由 Caddy 直接返回 HTTP 404，响应无 `Location`。`www.zijin.online` 的其余请求继续跳转到主域名。

独立的 `caddy` 容器监听 `80` 与 `443`，使用宿主机 `/root/caddy/Caddyfile`。前后台域名均转发到 `blog:4321`，前台保留 `flush_interval -1`，让 AI 助手的流式回复即时送达。`git.zijin.online` 转发到 `gitea:3000`，不限制 Registry 镜像层的请求体大小。博客容器只将 `4321` 绑定到宿主机回环地址，供部署脚本做健康检查。

部署时以宿主机现有配置为底稿，备份后合入仓库 `Caddyfile` 的前台 `/admin` 拦截规则，保留现有 `admin.zijin.online` 的生产设置。使用容器内的 Caddy 校验通过后再重载。

```bash
sudo cp /root/caddy/Caddyfile /root/caddy/Caddyfile.before-admin-cutover
# 编辑 /root/caddy/Caddyfile，合入拦截规则
sudoedit /root/caddy/Caddyfile
docker exec caddy caddy validate --config /etc/caddy/Caddyfile &&
  docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

重载后，用 `curl -sS -D - -o /dev/null` 检查两个前台域名的 `/admin`、`/admin/`、`/admin/login`、`/admin/projects?x=1` 和任意不存在的后台子路径，确认首个响应均为 `404` 且无 `Location`。再检查后台登录、登出、文章和项目的「查看前台」，以及前台首页、搜索和 AI 流式回复。

如果重载影响现有入口，恢复备份并重新校验、重载。后台界面可通过下方的部署流程独立回滚镜像。

```bash
sudo cp /root/caddy/Caddyfile.before-admin-cutover /root/caddy/Caddyfile
docker exec caddy caddy validate --config /etc/caddy/Caddyfile &&
  docker exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Caddy 是独立容器，不随 compose 启停；它依赖 `blog`、`gitea` 在 compose 网络内可达，首次启动或新增域名时需要 `80` 与 `443` 都能从公网访问，证书才能签发成功。

| 宿主机路径                  | 容器路径                       | 用途                                |
| --------------------------- | ------------------------------ | ----------------------------------- |
| `./data`                    | `/app/data`                    | SQLite 数据库及 WAL/SHM 文件        |
| `./apps/web/public/uploads` | `/app/apps/web/public/uploads` | 上传图片，由生产入口逐请求提供访问  |
| `./.env`                    | `/app/apps/web/.env`           | 管理员认证、AI 配置及后台设置持久化 |

容器固定使用 `/app/data/blog.sqlite` 和 `/app/apps/web/public/uploads`，覆盖 `.env` 中的 `SQLITE_DB_PATH` 和 `UPLOAD_DIR`。生产入口（`apps/web/server.mjs`）把构建产物 `dist/client` 作为静态资源、`UPLOAD_DIR` 作为 /uploads 目录，运行时写入的图片文件即时可访问。如需沿用其他位置的数据，调整 Compose 的挂载源路径。备份时应同时保存数据库目录、图片目录和 `.env`；建议先停止服务再复制数据库目录。

镜像通过 `/favicon.svg` 做健康检查，只检查 HTTP 服务是否响应。它以非 root 用户运行；Linux 上遇到写入权限错误时，检查上述三个挂载源的属主和权限。

## 日志（OpenObserve）

Compose 额外运行 `openobserve`（保存并查询 compose 容器的日志）和 `fluent-bit`（把带 `com.docker.compose.service` 标签的容器 json-file 日志按服务名写入对应的日志流）。部署前在 `.env` 设置 `ZO_ROOT_USER_EMAIL` 和 `ZO_ROOT_USER_PASSWORD`（必填；密码需 8-128 位且同时包含大小写字母、数字和特殊字符，否则 openobserve 启动失败）。UI 只在 Compose 内网开放 5080 端口，通过 SSH 隧道访问：

```bash
ssh -L 5080:127.0.0.1:5080 <host>
```

隧道建立后打开 `http://localhost:5080`，用上面两个变量登录。日志流按容器划分：`blog`、`agent`、`caddy`、`gitea`、`openobserve`、`fluent-bit`。保留期在 UI 的 Streams 页面按 stream 设置，建议值：

| stream | 保留  |
| ------ | ----- |
| blog   | 30 天 |
| agent  | 14 天 |
| caddy  | 14 天 |
| gitea  | 7 天  |

日志数据保存在宿主机 `./data/oo`。openobserve 内存上限 768m，用 `docker stats` 观察实际占用；若长期接近上限，考虑更换 VictoriaLogs 等更低开销的存储。

## Gitea 与 CI

主 `docker-compose.yml` 同时部署 Gitea 28.0.0，使用独立 SQLite 和 `gitea-data` 命名卷保存仓库、配置、用户及实例密钥。博客使用 `blog.zijin.online`（`www` 永久跳转）；Caddy 把 `git.zijin.online` 转发到 Gitea 并自动签发证书。Runner 3.3.0 在另一台 Linux CI 主机上运行，仅连接该主机的 Docker 引擎。

### 初始化 Gitea

1. 将 `git.zijin.online` 的 DNS A/AAAA 记录指向部署主机；只配置主机实际支持的地址。
2. 执行 `docker compose up -d --build`，打开 `https://git.zijin.online`，完成安装向导并创建管理员。数据库选择 SQLite3，路径沿用 `/data/gitea/gitea.db`。
3. 新建或迁移博客仓库，在仓库设置中开启 **Actions**。实例级 Actions 已启用，但仓库需要单独开启。
4. 提交 `.gitea/workflows/ci.yml`、`Dockerfile`、`.dockerignore` 以及 `ci/` 下的配置文件；注册 Runner 后即可运行工作流。

Gitea 的公开注册已关闭，后续账号由管理员创建。SSH Git 入口为 `git.zijin.online:2222`，例如 `ssh://git@git.zijin.online:2222/<owner>/<repo>.git`，需放行对应端口。首次安装应在管理员完成初始化前限制外部访问。

Gitea 通过 Caddy 提供 HTTPS，`GITEA__server__ROOT_URL` 已设为 `https://git.zijin.online/`。CI 主机的 `GITEA_INSTANCE_URL` 必须使用同一地址，保持 TLS 校验开启；Runner 和任务容器必须都能访问它，不能使用 `localhost` 代替。

仅更新或启动 Gitea 可执行 `docker compose up -d gitea`（其他服务不会自动启动；Caddy 是独立容器）。健康状态查看 `docker compose ps`，日志查看 `docker compose logs -f gitea`。Gitea 数据保存在命名卷中，停机备份时同时保存该卷；不要使用 `docker compose down -v` 移除数据卷。

### 独立 CI 主机接入

CI 主机需安装兼容 Docker 29 CLI 的 Docker Engine，并能访问 Gitea、Docker Hub、docker.gitea.com、Debian 软件源、npm Registry 和 GitHub（用于拉取 `actions/checkout@v4`）。将 `ci/` 中的四个配置文件复制到该主机同一目录：

- `Dockerfile`：提供 Node 22、Git、SSH 客户端、Docker CLI 和 Buildx。
- `Dockerfile.dockerignore`：排除任务工具镜像构建上下文中的所有本地文件。
- `docker-compose.runner.yml`：Runner 服务、持久化卷和注册 token 文件挂载。
- `runner-config.yml`：单任务并发、任务超时及 Docker 执行配置。

在此目录先构建任务镜像：

```bash
docker build -t blog-ci:local -f Dockerfile .
```

修改 `ci/Dockerfile` 后重新执行这条命令，下一次任务会使用新的任务镜像。

在 Gitea 博客仓库的 **设置 → Actions → Runners** 中获取仓库级注册 token，通过文本编辑器将它保存为 CI 主机当前目录下的 `runner-token.txt`，并执行 `chmod 600 runner-token.txt`。不要将 token 提交到仓库。项目已忽略 `ci/runner-token.txt`，博客镜像构建时只从 `ci/` 目录引入 `smoke-test-image.sh`。

```bash
# 首次启动自动注册，之后复用 runner-data 卷中的注册信息
docker compose -f docker-compose.runner.yml up -d
docker compose -f docker-compose.runner.yml logs -f runner
```

默认实例地址为 `http://git.zijin.online/`。需要调整时，在 CI 主机目录的 `.env` 中设置 `GITEA_INSTANCE_URL`，然后重建 Runner 容器。这个 `.env` 属于 CI 主机，不能复制博客的密钥配置。

Runner 应以 `blog-ci` 标签上线，工作流使用相同的 `runs-on` 标签。注册 token 来自文件挂载，不写在 Compose 中；`runner-data` 中的 `.runner` 同样包含凭据，需保护和备份。独立 CI 主机运行的任务可访问其 Docker socket，因此应使用仓库级 Runner，只执行可信仓库代码。CD 需要一个部署凭据；本仓库把它限制为一把只能执行 `/usr/local/bin/blog-deploy` 的 SSH 密钥（见下文 CD 一节）。不要让该主机持有博客数据，也不要把这把密钥用于其他用途。

### 已实现的 CI 与后续集成选项

GitHub 和 Gitea 在分支推送、PR 和手动触发时构建同一个 Dockerfile `ci` 目标。同一分支或 PR 的新运行会取消旧运行。GitHub 使用 Actions 缓存，Gitea 的 `blog-ci` Runner 复用本机 BuildKit 缓存。两边都不导出或推送 CI 镜像。Gitea 的 `v*` 标签仍由独立的 CD 工作流发布和部署。

在仓库根目录运行以下命令可复现 CI 检查。

```sh
docker build --progress=plain --target ci --output=type=cacheonly .
```

| 选项                         | 功能与接入方式                                                          | 状态 / 建议                                                   |
| ---------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| 测试、生产构建与原生依赖检查 | 分支和 PR 执行 Linux 容器构建                                           | 已提供工作流，需注册 Runner                                   |
| 分支保护                     | 在 Gitea 设置中要求 CI 通过后才允许合并主分支                           | 建议在首轮 CI 成功后开启                                      |
| Docker 镜像发布              | `v*` 标签测试、构建后推送到 Gitea Container Registry，以 SHA/版本号标记 | 已实现，见 CD 一节                                            |
| 手动部署                     | 手动工作流选择已有镜像标签，经受限 SSH 在部署主机更新博客               | 已实现，见 CD 一节                                            |
| 标签自动部署                 | 推送 `v*` 标签后自动发布并部署                                          | 已实现                                                        |
| 主分支自动部署               | 每次合并主分支后自动发布并部署                                          | 待启用：先验证标签发布，再在 `cd.yml` 加入 `branches: [main]` |
| 健康验证与回滚               | 部署后验证容器健康与 HTTP，失败时恢复上一个镜像                         | 已实现；SQLite 数据不回滚                                     |
| 备份                         | 定时备份博客数据库、上传、配置以及 Gitea 数据卷                         | 待做：需确定保存位置、保留天数及恢复流程                      |
| 通知                         | 构建失败或部署结果通过 Webhook 通知飞书、邮件等                         | 待做：需选择渠道，凭据放 Gitea Actions Secrets                |
| 缓存与清理                   | 复用 Docker 构建缓存，清理悬空镜像                                      | 部分实现；Gitea 镜像保留策略待配置                            |
| 依赖与镜像扫描               | 定时检查 npm 依赖、容器漏洞及版本升级                                   | 待做：需引入扫描工具及阻断标准                                |

`test` 阶段运行格式检查、lint、类型检查和单元测试。生产构建验证 `better-sqlite3` 可以加载。两者通过后，`ci` 阶段在禁用外网的环境中启动生产服务，检查 `/favicon.svg` 和 `/api/articles`，确认应用能从内存 SQLite 读取文章。检查不需要博客 `.env` 或真实 AI 服务。

### CD：标签发布与部署

CD 只在 Gitea 仓库运行。推送 GitHub 远端不会触发它。

发布流程：

1. 推送 `v*` 标签。
2. CI 主机运行测试和生产构建，把镜像推送到 Gitea Container Registry，标签是完整提交 SHA 和版本号。
3. CI 主机通过受限 SSH 调用博客主机的 `blog-deploy`。
4. 博客主机拉取镜像，切换 `blog` 容器，等待健康检查。失败时切回上一次的镜像。

| 文件                          | 作用                                                      |
| ----------------------------- | --------------------------------------------------------- |
| `.gitea/workflows/cd.yml`     | `v*` 标签：测试、构建、推送、部署                         |
| `.gitea/workflows/deploy.yml` | 手动部署已有镜像标签                                      |
| `scripts/blog-deploy.sh`      | 博客主机上的部署脚本，安装为 `/usr/local/bin/blog-deploy` |

#### 前置条件

1. `git.zijin.online` 解析到部署主机并提供 HTTPS。本方案使用 HTTPS，不把 Registry 配置为 insecure registry。同时把 Gitea 的 `GITEA__server__ROOT_URL` 改成 `https://git.zijin.online/`，否则 Registry 的认证地址会指向 HTTP。自签证书需要让 CI 主机和部署主机的 Docker 信任该 CA。
2. `Caddyfile` 把 `git.zijin.online` 直接反代到 Gitea，并自动附带 `X-Forwarded-Proto`；Gitea 站点不限制请求体大小，足够推送镜像层。`80` 与 `443` 必须由独立的 `caddy` 容器占用。
3. 在 Gitea 创建一个有包写权限的个人访问令牌。内置的 `GITEA_TOKEN` 不能推送包。
4. 部署主机上的账号能读取 compose 目录和 `.env`，并属于 `docker` 组。

先验证 Gitea 和 Registry 可达：

```bash
curl -fsS https://git.zijin.online/api/healthz
curl -i https://git.zijin.online/v2/
```

第二条应返回 `401` 和 `Www-Authenticate` 头。返回 502、404 或 Caddy 默认页说明 Gitea 还没接上。

若 runner 下载 Debian 依赖较慢，可在仓库的 **设置 → Actions → Variables** 设置 `DEBIAN_MIRROR`，例如 `https://mirrors.aliyun.com`。镜像站需提供 `/debian` 和 `/debian-security`。变量留空时使用 Debian 官方源。CI 和 CD 都会使用该变量，并输出纯文本构建日志。

#### 仓库 Secrets

在 Gitea 仓库的 **设置 → Actions → Secrets** 添加：

| 名称                 | 内容                                                                      |
| -------------------- | ------------------------------------------------------------------------- |
| `REGISTRY_USER`      | 令牌所属的 Gitea 用户名                                                   |
| `REGISTRY_TOKEN`     | 有包写权限的个人访问令牌                                                  |
| `DEPLOY_HOST`        | 博客主机地址                                                              |
| `DEPLOY_USER`        | 受限部署账号                                                              |
| `DEPLOY_SSH_KEY`     | 部署私钥                                                                  |
| `DEPLOY_KNOWN_HOSTS` | 博客主机的 SSH 主机公钥，用 `ssh-keyscan -p <port> <host>` 生成并核对指纹 |
| `DEPLOY_PORT`        | SSH 端口，可留空，默认 22                                                 |

#### 部署主机

安装脚本，创建状态目录和配置文件：

```bash
sudo install -m 755 scripts/blog-deploy.sh /usr/local/bin/blog-deploy
sudo install -d -o <deploy-user> -g "$(id -gn <deploy-user>)" /var/lib/blog-deploy
sudo install -m 644 /dev/null /etc/blog-deploy.env
```

`/etc/blog-deploy.env`：

```bash
COMPOSE_DIR=/srv/blog
IMAGE_REPO=git.zijin.online/<owner>/<repo>
STATE_DIR=/var/lib/blog-deploy
HEALTH_URLS="http://127.0.0.1:4321/favicon.svg http://127.0.0.1:4321/admin"
# 健康检查直接访问 blog 容器的回环端口，不经过 Caddy。
# 只有 compose 用 -p 指定过项目名时才需要下一行。
# COMPOSE_PROJECT_NAME=blog
```

`IMAGE_REPO` 必须与工作流生成的镜像名一致，全部小写。用部署账号登录 Registry，只读令牌即可，并确认主机有 `curl` 和 `flock`：

```bash
sudo -u <deploy-user> docker login git.zijin.online
```

在可信机器上生成一把专用密钥，不设口令。私钥放进 `DEPLOY_SSH_KEY`，公钥写进部署账号的 `~/.ssh/authorized_keys`：

```bash
ssh-keygen -t ed25519 -C gitea-cd -f ./gitea-cd -N ''
```

用 `restrict` 和强制命令限制这把钥匙的用途：

```text
restrict,command="/usr/local/bin/blog-deploy" ssh-ed25519 AAAA... gitea-cd
```

脚本只接受 `deploy <tag>` 和 `rollback`。它把拉取的镜像重标为 compose 使用的 `changye-blog:local`，所以主机重启或之后手动执行 `docker compose up -d` 仍会使用已部署的版本。切换前脚本保存当前镜像 ID；健康检查失败时自动切回。成功后状态写入 `/var/lib/blog-deploy/current`，回滚镜像标记为 `blog-deploy:rollback`。

不要在部署主机上执行 `docker compose up -d --build blog`，它会用本地构建覆盖 `changye-blog:local`，相当于绕过 CD。需要回退时用部署工作流或 `blog-deploy rollback`。

在部署主机应用本仓库的 `docker-compose.yml`。发布新版博客镜像后，运行 `docker compose up -d --remove-orphans blog`，下线旧 `agent` 容器并保留宿主机的 `./data/agent`。CD 仍只切换 `blog` 容器。Caddy 配置按「Docker 部署」一节独立合入、校验和重载。

#### 发布与回滚

```bash
git tag v1.2.3
git push origin v1.2.3
```

在 Gitea 的 Actions 页面查看运行结果。手动部署或回滚使用 **Actions → Blog deploy → Run workflow**，填入已有镜像标签，通常是完整提交 SHA 或 `v1.2.3`。也可以在部署主机执行：

```bash
sudo -u <deploy-user> blog-deploy rollback
```

在 Gitea 中给镜像设置保留策略，例如只保留最近 10 个版本。部署主机会保留本地回滚镜像，不要频繁清理未使用的镜像。

SQLite 数据不随镜像回滚。改变表结构或写入不可逆数据的版本，发布前备份 `data/blog.sqlite`、上传目录和 `.env`。

主分支自动部署默认关闭。标签发布稳定后，在 `cd.yml` 的 `on.push` 下加入 `branches: [main]`，每次合并都会运行同一套测试并直接部署。数据库变更不可逆时不要开启。

参考：[Gitea Docker 安装](https://docs.gitea.com/installation/install-with-docker)、[Actions 快速开始](https://docs.gitea.com/usage/actions/quickstart)、[Runner Docker 安装](https://docs.gitea.com/runner/installation/docker/)。

## 许可证

MIT
