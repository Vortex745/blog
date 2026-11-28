// Production server for the built TanStack Start bundle.
// The Start plugin emits dist/server/server.js as a fetch handler (srvx-era
// output; there is no self-hosting Nitro entry anymore), so this entry wraps
// it with static file serving:
//   - /uploads/**  → UPLOAD_DIR (runtime-written files are served per-request,
//     no boot-time scan, so admin uploads are visible immediately)
//   - everything else on disk under dist/client → immutable static assets
//   - anything else → the Start handler (SSR pages, server routes)
import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { serve } from "srvx/node";
import entry from "./dist/server/server.js";

const CLIENT_DIR = resolve(process.cwd(), "dist/client");
const UPLOAD_DIR = resolve(process.env.UPLOAD_DIR || join(process.cwd(), "public", "uploads"));

const CONTENT_TYPES = new Map([
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".woff2", "font/woff2"],
  [".woff", "font/woff"],
  [".ttf", "font/ttf"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".gif", "image/gif"],
  [".bmp", "image/bmp"],
  [".tiff", "image/tiff"],
  [".ico", "image/x-icon"],
  [".json", "application/json; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".xml", "application/xml; charset=utf-8"],
]);

function isPathInside(parent, child) {
  const relative = child.slice(parent.length);
  return relative.startsWith(sep) || relative === "";
}

async function serveFile(filePath, options) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return null;
    const body = await readFile(filePath);
    const contentType =
      CONTENT_TYPES.get(extname(filePath).toLowerCase()) || "application/octet-stream";
    const headers = new Headers({
      "Content-Type": contentType,
      "Content-Length": String(info.size),
    });
    // 与旧 Astro 中间件口径一致：静态资源一律不可变缓存。
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Frame-Options", "DENY");
    if (options.etag !== false)
      headers.set("ETag", `"${info.size}-${Number(info.mtimeMs).toString(16)}"`);
    return new Response(body, { headers });
  } catch {
    return null;
  }
}

async function handler(request) {
  const url = new URL(request.url);
  const pathname = decodeURIComponent(url.pathname);

  if (request.method === "GET" || request.method === "HEAD") {
    if (pathname.startsWith("/uploads/")) {
      // 运行时上传目录：逐请求 stat，不预扫描，写入即可访问。
      const target = resolve(UPLOAD_DIR, pathname.slice("/uploads/".length));
      if (isPathInside(resolve(UPLOAD_DIR), target)) {
        const response = await serveFile(target, { etag: false });
        if (response) return response;
      }
      return new Response("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const staticTarget = resolve(CLIENT_DIR, pathname.slice(1));
    if (isPathInside(CLIENT_DIR, staticTarget)) {
      const response = await serveFile(staticTarget, {});
      if (response) return response;
    }
  }

  return entry.fetch(request);
}

serve({
  fetch: handler,
  silent: process.env.TEST === "1" || process.env.NODE_ENV === "test",
});
