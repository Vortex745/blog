import { readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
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
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function matchesIfNoneMatch(headerValue, etag) {
  if (!headerValue) return false;
  if (headerValue.trim() === "*") return true;
  return headerValue.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag);
}

async function serveFile(request, filePath, options) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) return null;

    const contentType =
      CONTENT_TYPES.get(extname(filePath).toLowerCase()) || "application/octet-stream";
    const headers = new Headers({
      "Content-Type": contentType,
      "Content-Length": String(info.size),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
    });

    if (options.sandbox) {
      headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    }

    if (options.etag !== false) {
      const etag = `"${info.size}-${Number(info.mtimeMs).toString(16)}"`;
      headers.set("ETag", etag);
      if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
        headers.delete("Content-Length");
        return new Response(null, { status: 304, headers });
      }
    }

    if (request.method === "HEAD") {
      return new Response(null, { status: 200, headers });
    }

    const body = await readFile(filePath);
    return new Response(body, { headers });
  } catch {
    return null;
  }
}

async function handler(request) {
  const url = new URL(request.url);
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return new Response("Bad Request", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (pathname.includes("\0")) {
    return new Response("Bad Request", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (request.method === "GET" || request.method === "HEAD") {
    if (pathname.startsWith("/uploads/")) {
      const target = resolve(UPLOAD_DIR, pathname.slice("/uploads/".length));
      if (isPathInside(UPLOAD_DIR, target)) {
        const response = await serveFile(request, target, { etag: false, sandbox: true });
        if (response) return response;
      }
      return new Response("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const staticTarget = resolve(CLIENT_DIR, pathname.slice(1));
    if (isPathInside(CLIENT_DIR, staticTarget)) {
      const response = await serveFile(request, staticTarget, {});
      if (response) return response;
    }
  }

  return entry.fetch(request);
}

serve({
  fetch: handler,
  silent: process.env.TEST === "1" || process.env.NODE_ENV === "test",
});
