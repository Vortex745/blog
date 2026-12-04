import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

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

const COMPRESSIBLE_EXT = new Set([".js", ".mjs", ".css", ".svg", ".json", ".txt", ".xml"]);
const MAX_STATIC_CACHE_BYTES = 24 * 1024 * 1024;
const MAX_STATIC_ENTRY_BYTES = 2 * 1024 * 1024;
const MAX_PUBLIC_CACHE_ENTRIES = 128;

export function isPathInside(parent, child) {
  const rel = relative(parent, child);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
}

function matchesIfNoneMatch(headerValue, etag) {
  if (!headerValue) return false;
  if (headerValue.trim() === "*") return true;
  return headerValue.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag);
}

function acceptsGzip(request) {
  const ae = request.headers.get("accept-encoding");
  return Boolean(ae && /\bgzip\b/i.test(ae));
}

function isCacheablePublicRoute(pathname) {
  if (
    pathname === "/rss.xml" ||
    pathname === "/sitemap-0.xml" ||
    pathname === "/sitemap-index.xml" ||
    pathname === "/api/search" ||
    pathname === "/" ||
    pathname === "/about" ||
    pathname === "/archive" ||
    pathname === "/gallery" ||
    pathname === "/search"
  ) {
    return true;
  }
  return (
    (pathname.startsWith("/articles/") || pathname.startsWith("/projects/")) &&
    !pathname.endsWith("/new")
  );
}

function resolveDefaultDbPath() {
  if (process.env.SQLITE_DB_PATH) {
    return process.env.SQLITE_DB_PATH === ":memory:"
      ? ":memory:"
      : resolve(process.env.SQLITE_DB_PATH);
  }
  const local = resolve(process.cwd(), "data/blog.sqlite");
  if (existsSync(local)) return local;
  return resolve(process.cwd(), "../../data/blog.sqlite");
}

function touchLru(map, key, value) {
  map.delete(key);
  map.set(key, value);
}

function buildCachedResponse(request, cached) {
  const useGzip = Boolean(cached.gzip && acceptsGzip(request));
  const etag = useGzip ? `${cached.etag.slice(0, -1)}-gz"` : cached.etag;
  const headers = new Headers(cached.headers);
  headers.set("ETag", etag);
  headers.append("Vary", "Accept-Encoding");

  if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
    headers.delete("Content-Length");
    return new Response(null, { status: 304, headers });
  }

  const body = useGzip ? cached.gzip : cached.body;
  if (useGzip) headers.set("Content-Encoding", "gzip");
  headers.set("Content-Length", String(body.byteLength));
  return new Response(request.method === "HEAD" ? null : body, {
    status: cached.status,
    headers,
  });
}

export function createServerHandler({
  clientDir = resolve(process.cwd(), "dist/client"),
  uploadDir = resolve(process.env.UPLOAD_DIR || join(process.cwd(), "public", "uploads")),
  dbPath = resolveDefaultDbPath(),
  upstreamFetch,
}) {
  const staticCache = new Map();
  let staticCacheBytes = 0;

  let writeGeneration = 0;
  let cachedDbFingerprint = "";
  const publicResponseCache = new Map();

  function readDbFingerprint() {
    if (dbPath === ":memory:") return `mem:${writeGeneration}`;
    let dbPart = "0:0";
    let walPart = "0:0";
    try {
      const s = statSync(dbPath);
      dbPart = `${s.mtimeMs}:${s.size}`;
    } catch {}
    try {
      const w = statSync(`${dbPath}-wal`);
      walPart = `${w.mtimeMs}:${w.size}`;
    } catch {}
    return `${writeGeneration}|${dbPart}|${walPart}`;
  }

  async function serveStaticClientFile(request, filePath) {
    let cached = staticCache.get(filePath);
    if (cached) {
      touchLru(staticCache, filePath, cached);
      return buildCachedResponse(request, cached);
    }

    try {
      const info = await stat(filePath);
      if (!info.isFile()) return null;
      const ext = extname(filePath).toLowerCase();
      const contentType = CONTENT_TYPES.get(ext) || "application/octet-stream";
      const etag = `"${info.size}-${Number(info.mtimeMs).toString(16)}"`;
      const baseHeaders = [
        ["Content-Type", contentType],
        ["Cache-Control", "public, max-age=31536000, immutable"],
        ["X-Content-Type-Options", "nosniff"],
        ["Referrer-Policy", "strict-origin-when-cross-origin"],
        ["X-Frame-Options", "DENY"],
      ];

      if (request.method === "HEAD" || info.size > MAX_STATIC_ENTRY_BYTES) {
        const headers = new Headers(baseHeaders);
        headers.set("ETag", etag);
        headers.set("Content-Length", String(info.size));
        if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
          headers.delete("Content-Length");
          return new Response(null, { status: 304, headers });
        }
        if (request.method === "HEAD") return new Response(null, { status: 200, headers });
        return new Response(await readFile(filePath), { headers });
      }

      const body = await readFile(filePath);
      const gzip = COMPRESSIBLE_EXT.has(ext) && body.byteLength >= 1024 ? gzipSync(body) : null;
      cached = { status: 200, etag, body, gzip, headers: baseHeaders };

      const entrySize = body.byteLength + (gzip ? gzip.byteLength : 0);
      while (staticCacheBytes + entrySize > MAX_STATIC_CACHE_BYTES && staticCache.size > 0) {
        const firstKey = staticCache.keys().next().value;
        const evicted = staticCache.get(firstKey);
        staticCache.delete(firstKey);
        staticCacheBytes -= evicted.body.byteLength + (evicted.gzip ? evicted.gzip.byteLength : 0);
      }
      staticCache.set(filePath, cached);
      staticCacheBytes += entrySize;
      return buildCachedResponse(request, cached);
    } catch {
      return null;
    }
  }

  async function serveUploadFile(request, filePath) {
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
        "Content-Security-Policy": "default-src 'none'; sandbox",
      });
      if (request.method === "HEAD") return new Response(null, { status: 200, headers });
      return new Response(await readFile(filePath), { headers });
    } catch {
      return null;
    }
  }

  return async function handler(request) {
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

    if (request.method !== "GET" && request.method !== "HEAD") {
      const response = await upstreamFetch(request);
      writeGeneration += 1;
      cachedDbFingerprint = "";
      publicResponseCache.clear();
      return response;
    }

    if (pathname.startsWith("/uploads/")) {
      const target = resolve(uploadDir, pathname.slice("/uploads/".length));
      if (isPathInside(uploadDir, target)) {
        const response = await serveUploadFile(request, target);
        if (response) return response;
      }
      return new Response("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      });
    }

    const staticTarget = resolve(clientDir, pathname.slice(1));
    if (isPathInside(clientDir, staticTarget)) {
      const response = await serveStaticClientFile(request, staticTarget);
      if (response) return response;
    }

    if (isCacheablePublicRoute(pathname)) {
      const startGen = writeGeneration;
      const fp = readDbFingerprint();
      if (fp !== cachedDbFingerprint) {
        cachedDbFingerprint = fp;
        publicResponseCache.clear();
      }
      const cacheKey = `${url.pathname}${url.search}`;
      const hit = publicResponseCache.get(cacheKey);
      if (hit) {
        touchLru(publicResponseCache, cacheKey, hit);
        return buildCachedResponse(request, hit);
      }

      const upstream = await upstreamFetch(request);
      if (
        request.method === "GET" &&
        upstream.status === 200 &&
        !upstream.headers.has("set-cookie")
      ) {
        const body = Buffer.from(await upstream.arrayBuffer());
        const contentType = upstream.headers.get("content-type") || "";
        const shouldGzip =
          body.byteLength >= 1024 &&
          /text\/|application\/(?:json|xml|javascript)/i.test(contentType);
        const gzip = shouldGzip ? gzipSync(body) : null;
        const etag = `"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`;
        const headers = [];
        for (const [k, v] of upstream.headers.entries()) {
          const lower = k.toLowerCase();
          if (lower === "content-length" || lower === "content-encoding" || lower === "etag") {
            continue;
          }
          headers.push([k, v]);
        }
        const entryObj = { status: 200, etag, body, gzip, headers };
        if (writeGeneration === startGen && readDbFingerprint() === fp) {
          if (fp !== cachedDbFingerprint) {
            cachedDbFingerprint = fp;
            publicResponseCache.clear();
          }
          if (publicResponseCache.size >= MAX_PUBLIC_CACHE_ENTRIES) {
            const firstKey = publicResponseCache.keys().next().value;
            publicResponseCache.delete(firstKey);
          }
          publicResponseCache.set(cacheKey, entryObj);
        }
        return buildCachedResponse(request, entryObj);
      }
      return upstream;
    }

    return upstreamFetch(request);
  };
}

const isEntrypoint =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isEntrypoint) {
  const [{ serve }, { default: entry }] = await Promise.all([
    import("srvx/node"),
    import("./dist/server/server.js"),
  ]);
  serve({
    fetch: createServerHandler({ upstreamFetch: (request) => entry.fetch(request) }),
    silent: process.env.TEST === "1" || process.env.NODE_ENV === "test",
  });
}
