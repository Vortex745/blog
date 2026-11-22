import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { username } from "better-auth/plugins";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { readServerEnv } from "./env";
import { getSharedDatabase } from "./db/sqlite";
import { account, authTables, user } from "./db/schema";
import { jsonResponse } from "./api-utils";

/**
 * Raised when required auth environment variables are missing. Callers turn
 * this into a loud, actionable failure instead of silently running on weak
 * or guessed credentials.
 */
export class AuthConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthConfigError";
  }
}

function getAdminUsername(): string {
  // The username plugin normalizes usernames to lowercase on sign-up and
  // sign-in, so the env value is normalized the same way here.
  return (readServerEnv("ADMIN_USERNAME") ?? "admin").trim().toLowerCase();
}

function getAdminPassword(): string {
  const password = readServerEnv("ADMIN_PASSWORD");
  if (!password) {
    throw new AuthConfigError(
      [
        "ADMIN_PASSWORD 未设置:后台登录密码不再提供默认值。",
        "请在项目根目录的 .env 文件中添加一行并重启服务,例如:",
        "ADMIN_PASSWORD=<请替换为你的强密码>",
      ].join("\n"),
    );
  }
  return password;
}

function getAuthSecret(): string {
  const secret = readServerEnv("ADMIN_SECRET");
  if (!secret) {
    throw new AuthConfigError(
      [
        "ADMIN_SECRET 未设置:会话签名密钥不再从 ADMIN_PASSWORD 派生。",
        "先生成一个随机密钥:node -e \"console.log(crypto.randomBytes(48).toString('base64url'))\"",
        "然后在项目根目录的 .env 文件中添加一行并重启服务,例如:",
        "ADMIN_SECRET=<把上面命令输出的随机串粘贴到这里>",
      ].join("\n"),
    );
  }
  return secret;
}

// Built lazily on first use, not at import time: tests (and the built server)
// set ADMIN_* env vars after imports are evaluated, and the database path is
// read from env at open time.
function buildAuth() {
  return betterAuth({
    secret: getAuthSecret(),
    database: drizzleAdapter(drizzle(getSharedDatabase()), {
      provider: "sqlite",
      schema: authTables,
    }),
    plugins: [username({ displayUsername: false })],
    emailAndPassword: { enabled: true },
    session: { expiresIn: 24 * 60 * 60 },
    // Brute-force throttling for sign-in lives in the /api/auth mount
    // (same 5-failures-per-15-minutes window as the JWT login it replaces);
    // better-auth's global per-IP limiter would double-count unrequested.
    rateLimit: { enabled: false },
    advanced: {
      defaultCookieAttributes: { sameSite: "strict" },
      // Without a baseURL, better-auth falls back to isProduction for the
      // __Secure- cookie prefix (cookies/index.mjs), which browsers reject
      // over plain HTTP — production serves http://www.zijin.online today.
      // Pin to non-secure, matching the old JWT cookie behavior (Secure only
      // mattered when the request already was HTTPS). Flip this to true (or
      // set an https baseURL) when TLS lands on the site.
      useSecureCookies: false,
    },
    // The public origin as the browser sees it. Behind the nginx proxy the
    // app itself only ever sees http + Host, so the forwarded protocol
    // decides — the same rule the session-cookie Secure decision used.
    trustedOrigins: (request) => {
      if (!request) return [];
      const host = request.headers.get("host");
      if (!host) return [];
      const forwardedProto = request.headers
        .get("x-forwarded-proto")
        ?.split(",")[0]
        ?.trim()
        .toLowerCase();
      const protocol = forwardedProto || new URL(request.url).protocol.replace(/:$/, "");
      return [`${protocol}://${host}`];
    },
  });
}

type AdminAuth = ReturnType<typeof buildAuth>;
let authSingleton: AdminAuth | null = null;

export function getAuth(): AdminAuth {
  if (!authSingleton) authSingleton = buildAuth();
  return authSingleton;
}

const SYNTHETIC_ADMIN_EMAIL = "admin@users.local";

async function seedAdminUser(username: string, password: string): Promise<void> {
  const db = drizzle(getSharedDatabase());
  const [existing] = await db.select().from(user).where(eq(user.username, username));

  if (!existing) {
    await getAuth().api.signUpEmail({
      body: { email: SYNTHETIC_ADMIN_EMAIL, name: username, password, username },
    });
    return;
  }

  const [credential] = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, existing.id), eq(account.providerId, "credential")));

  const matches = credential?.password
    ? await verifyPassword({ hash: credential.password, password })
    : false;
  if (matches) return;

  // ADMIN_PASSWORD in .env changed (or the credential row went missing):
  // rehash from env so the new password takes effect on the next boot.
  const hash = await hashPassword(password);
  if (credential) {
    await db.update(account).set({ password: hash }).where(eq(account.id, credential.id));
  } else {
    await db.insert(account).values({
      id: randomUUID(),
      accountId: existing.id,
      providerId: "credential",
      userId: existing.id,
      password: hash,
    });
  }
}

let adminSeed: { password: string | undefined; promise: Promise<void> } | null = null;

/**
 * Seeds or rehashes the admin user from ADMIN_USERNAME / ADMIN_PASSWORD.
 * Memoized per password value so concurrent auth requests share one run
 * while a changed .env password still takes effect at the next call.
 */
export function ensureAdminUser(): Promise<void> {
  const password = readServerEnv("ADMIN_PASSWORD");
  if (adminSeed && adminSeed.password === password) return adminSeed.promise;

  const promise = (async () => {
    getAuthSecret();
    await seedAdminUser(getAdminUsername(), getAdminPassword());
  })();
  adminSeed = { password, promise };
  // A failed seed must not stick: the next auth request retries instead of
  // replaying the same rejection forever.
  promise.catch(() => {
    if (adminSeed?.promise === promise) adminSeed = null;
  });
  return promise;
}

/**
 * Shared guard for admin-write API routes: resolves to a 401 jsonResponse when
 * the request carries no admin session cookie, or null when it may proceed.
 */
export async function requireAdminSession(request: Request): Promise<Response | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (session) return null;
  return jsonResponse({ ok: false, message: "请先登录后台" }, 401);
}
