import { createMiddleware, createStart } from "@tanstack/react-start";
import { logRequest } from "@blog/core";

/**
 * Performance/security middleware (ported from src/middleware.ts):
 * 1. Logs one structured line per non-static response
 * 2. Adds Cache-Control headers for static assets (immutable) and admin pages (no-cache)
 * 3. Adds security headers
 */
const securityHeaders = createMiddleware().server(async ({ next, pathname, request }) => {
  const startedAt = Date.now();
  const result = await next();
  const response = result.response;
  logRequest({ request, status: response.status, startedAt });
  const headers = new Headers(response.headers);

  // Cache static assets aggressively
  if (/\.(js|css|woff2?|ttf|svg|png|jpg|jpeg|webp|ico)$/i.test(pathname)) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (pathname.startsWith("/admin")) {
    // Admin pages: no-cache to always get fresh data
    headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
  }

  // Security headers for all responses
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  // Only set X-Frame-Options for non-HTML responses (pages need to be fetchable by the router)
  const contentType = headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) {
    headers.set("X-Frame-Options", "DENY");
  }

  for (const [key, value] of headers) {
    response.headers.set(key, value);
  }

  return result;
});

export const startInstance = createStart(() => {
  return {
    requestMiddleware: [securityHeaders],
  };
});
