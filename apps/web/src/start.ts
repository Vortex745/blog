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

  if (/\.(js|css|woff2?|ttf|svg|png|jpg|jpeg|webp|ico)$/i.test(pathname)) {
    response.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (pathname.startsWith("/admin")) {
    response.headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
  }

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

  const contentType = response.headers.get("Content-Type") || "";
  if (!contentType.includes("text/html")) {
    response.headers.set("X-Frame-Options", "DENY");
  }

  return result;
});

export const startInstance = createStart(() => {
  return {
    requestMiddleware: [securityHeaders],
  };
});
