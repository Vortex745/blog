import { createFileRoute } from "@tanstack/react-router";
import {
  ensureAdminUser,
  getAuth,
  getClientKeyFromRequest,
  jsonResponse,
  log,
  SlidingWindowRateLimiter,
} from "@blog/core";
import type { RouteHandlerInput } from "../../../lib/server/route-utils";
import { toRequest } from "../../../lib/server/route-utils";

// Brute-force throttle for the username sign-in route, keeping the semantics
// of the JWT /api/login route it replaces: at most 5 failed attempts per
// client IP per 15 minutes; the 6th (and any further attempt until the key
// goes quiet for a window) gets 429 before the handler runs.
const signInFailureLimiter = new SlidingWindowRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
});

function isSignInRoute(pathname: string): boolean {
  return pathname === "/api/auth/sign-in/username" || pathname === "/api/auth/sign-in/email";
}

function isSignUpRoute(pathname: string): boolean {
  return pathname.startsWith("/api/auth/sign-up");
}

async function handleSignIn(request: Request): Promise<Response> {
  const key = getClientKeyFromRequest(request);
  if (signInFailureLimiter.count(key) >= signInFailureLimiter.max) {
    const blocked = signInFailureLimiter.check(key);
    log("warn", "login rate limited", {
      ip: key,
      retryAfterSeconds: blocked.retryAfterSeconds,
    });
    return new Response(
      JSON.stringify({
        ok: false,
        message: "尝试次数过多,请稍后再试",
        retryAfterSeconds: blocked.retryAfterSeconds,
      }),
      {
        status: 429,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "retry-after": String(blocked.retryAfterSeconds),
        },
      },
    );
  }

  try {
    await ensureAdminUser();
  } catch (error) {
    return jsonResponse({ error: error instanceof Error ? error.message : "登录失败" }, 500);
  }

  const response = await getAuth().handler(request);
  if (!response.ok) {
    log("warn", "login failed", { ip: key, status: response.status });
    signInFailureLimiter.check(key);
  } else {
    log("info", "login ok", { ip: key });
  }
  return response;
}

export async function ALL(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const pathname = new URL(request.url).pathname;
  if (isSignUpRoute(pathname)) {
    return jsonResponse({ ok: false, message: "禁止公开注册" }, 403);
  }
  if (isSignInRoute(pathname)) return handleSignIn(request);
  return getAuth().handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => ALL(request),
      POST: ({ request }) => ALL(request),
      PUT: ({ request }) => ALL(request),
      DELETE: ({ request }) => ALL(request),
      PATCH: ({ request }) => ALL(request),
    },
  },
});
