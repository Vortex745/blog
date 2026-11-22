import { test } from "vitest";
import assert from "node:assert/strict";

// Better Auth runs against the same in-memory sqlite the content store uses;
// ADMIN_* env is set before any test action, matching admin-proxy.test.ts.
process.env.ADMIN_USERNAME = "admin";
process.env.ADMIN_PASSWORD = "test-admin-password";
process.env.ADMIN_SECRET = "test-admin-secret";
process.env.SQLITE_DB_PATH = ":memory:";

import { ensureAdminUser, getAuth, requireAdminSession } from "./auth-server";
import { ALL as authMount } from "../../../apps/web/src/pages/api/auth/[...all]";

type MountContext = Parameters<typeof authMount>[0];
function mountContext(request: Request): MountContext {
  return { request } as unknown as MountContext;
}

const SESSION_COOKIE_PREFIX = "better-auth.session_token=";

/** Sign the seeded admin in and return the "name=value" cookie pairs to replay. */
async function adminCookie(password: string): Promise<string> {
  const { headers } = await getAuth().api.signInUsername({
    body: { username: "admin", password },
    returnHeaders: true,
  });
  const pairs = headers
    .getSetCookie()
    .filter((cookie) => cookie.startsWith(SESSION_COOKIE_PREFIX))
    .map((cookie) => cookie.split(";")[0]);
  assert.ok(pairs.length > 0, "expected a session cookie from sign-in");
  return pairs.join("; ");
}

test("ensureAdminUser seeds the admin on first call and stays idempotent", async () => {
  await ensureAdminUser();

  const session = await getAuth().api.signInUsername({
    body: { username: "admin", password: "test-admin-password" },
  });
  assert.ok(session?.user, "sign-in with ADMIN_USERNAME/ADMIN_PASSWORD succeeds");

  // Second call with unchanged env must not fail or duplicate the user.
  await ensureAdminUser();
  const again = await getAuth().api.signInUsername({
    body: { username: "admin", password: "test-admin-password" },
  });
  assert.ok(again?.user);
});

test("changing ADMIN_PASSWORD in env rehashes on the next ensureAdminUser", async () => {
  await ensureAdminUser();

  process.env.ADMIN_PASSWORD = "changed-admin-password";
  try {
    await ensureAdminUser();

    await assert.rejects(() =>
      getAuth().api.signInUsername({
        body: { username: "admin", password: "test-admin-password" },
      }),
    );
    const session = await getAuth().api.signInUsername({
      body: { username: "admin", password: "changed-admin-password" },
    });
    assert.ok(session?.user);
  } finally {
    process.env.ADMIN_PASSWORD = "test-admin-password";
    await ensureAdminUser();
  }
});

test("requireAdminSession denies cookieless requests exactly like the old guard", async () => {
  await ensureAdminUser();

  const denied = await requireAdminSession(new Request("https://example.com/api/articles"));
  assert.equal(denied?.status, 401);
  assert.deepEqual(await denied?.json(), { ok: false, message: "请先登录后台" });

  const cookie = await adminCookie("test-admin-password");
  const allowed = await requireAdminSession(
    new Request("https://example.com/api/articles", { headers: { cookie } }),
  );
  assert.equal(allowed, null);
});

test("the auth mount blocks the 6th consecutive wrong-password attempt", async () => {
  await ensureAdminUser();

  const attempt = () =>
    authMount(
      mountContext(
        new Request("https://example.com/api/auth/sign-in/username", {
          method: "POST",
          headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.77" },
          body: JSON.stringify({ username: "admin", password: "wrong" }),
        }),
      ),
    );

  for (let i = 0; i < 5; i += 1) {
    const response = await attempt();
    assert.equal(response.status, 401, `attempt ${i + 1} should fail with 401`);
  }

  const blocked = await attempt();
  assert.equal(blocked.status, 429);
  const body = (await blocked.json()) as { ok: boolean; retryAfterSeconds: number };
  assert.equal(body.ok, false);
  assert.ok(body.retryAfterSeconds > 0);
});
