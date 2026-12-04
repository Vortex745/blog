import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, test } from "vitest";
import { createServerHandler, isPathInside } from "../../server.mjs";

let rootDir = "";
let clientDir = "";
let uploadDir = "";

beforeAll(() => {
  rootDir = mkdtempSync(join(tmpdir(), "blog-server-http-test-"));
  clientDir = join(rootDir, "client");
  uploadDir = join(rootDir, "uploads");
  mkdirSync(join(clientDir, "assets"), { recursive: true });
  mkdirSync(uploadDir, { recursive: true });
  writeFileSync(join(rootDir, ".env"), "SECRET=do-not-leak\n");
  writeFileSync(join(clientDir, "assets", "app.js"), "console.log('ok');".repeat(120));
  writeFileSync(join(uploadDir, "pic.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]));
});

afterAll(() => {
  if (rootDir) rmSync(rootDir, { recursive: true, force: true });
});

describe("server.mjs HTTP security and caching", () => {
  test("isPathInside rejects traversal, parent directory, and shorter sibling paths", () => {
    assert.equal(isPathInside(uploadDir, join(uploadDir, "pic.png")), true);
    assert.equal(isPathInside(uploadDir, uploadDir), false);
    assert.equal(isPathInside(uploadDir, join(rootDir, ".env")), false);
    assert.equal(isPathInside(uploadDir, join(rootDir, "uploads-evil", "a.png")), false);
  });

  test("rejects traversal with 404, malformed URI and NUL with 400, and sandboxes uploads", async () => {
    const handler = createServerHandler({
      clientDir,
      uploadDir,
      dbPath: ":memory:",
      upstreamFetch: async () => new Response("upstream", { status: 200 }),
    });

    assert.equal((await handler(new Request("http://127.0.0.1/uploads/..%2F.env"))).status, 404);
    assert.equal(
      (await handler(new Request("http://127.0.0.1/..%2F.env"))).status,
      200,
      "non-static path falls through to upstream rather than serving ../.env",
    );
    assert.equal(
      await (await handler(new Request("http://127.0.0.1/..%2F.env"))).text(),
      "upstream",
    );
    assert.equal((await handler(new Request("http://127.0.0.1/uploads/%E0%A4%A"))).status, 400);
    assert.equal((await handler(new Request("http://127.0.0.1/uploads/a%00.png"))).status, 400);

    const uploadHead = await handler(
      new Request("http://127.0.0.1/uploads/pic.png", { method: "HEAD" }),
    );
    assert.equal(uploadHead.status, 200);
    assert.equal(uploadHead.headers.get("content-security-policy"), "default-src 'none'; sandbox");
    assert.equal((await uploadHead.arrayBuffer()).byteLength, 0);

    const assetHead = await handler(
      new Request("http://127.0.0.1/assets/app.js", { method: "HEAD" }),
    );
    assert.equal(assetHead.status, 200);
    assert.equal((await assetHead.arrayBuffer()).byteLength, 0);

    const assetGet = await handler(new Request("http://127.0.0.1/assets/app.js"));
    assert.equal(assetGet.status, 200);
    const etag = assetGet.headers.get("etag");
    assert.ok(etag);
    const asset304 = await handler(
      new Request("http://127.0.0.1/assets/app.js", { headers: { "if-none-match": etag } }),
    );
    assert.equal(asset304.status, 304);
  });

  test("HEAD never poisons GET cache, and concurrent write prevents stale in-flight GET from poisoning cache", async () => {
    let version = 1;
    let releaseFirstGet = () => {};
    const firstGetStarted = new Promise<void>((resolve) => {
      releaseFirstGet = resolve;
    });
    let resumeFirstGet = () => {};
    const firstGetGate = new Promise<void>((resolve) => {
      resumeFirstGet = resolve;
    });
    let getCalls = 0;

    const handler = createServerHandler({
      clientDir,
      uploadDir,
      dbPath: ":memory:",
      upstreamFetch: async (request: Request) => {
        if (request.method === "PUT") {
          version = 2;
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        if (request.method === "HEAD") {
          return new Response(null, { status: 200, headers: { "content-type": "text/html" } });
        }
        getCalls += 1;
        const snapshot = version;
        if (getCalls === 1) {
          releaseFirstGet();
          await firstGetGate;
        }
        return new Response(`<html>v${snapshot}</html>`, {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        });
      },
    });

    const headRes = await handler(new Request("http://127.0.0.1/", { method: "HEAD" }));
    assert.equal(headRes.status, 200);

    const inflightGet = handler(new Request("http://127.0.0.1/"));
    await firstGetStarted;

    const putRes = await handler(
      new Request("http://127.0.0.1/api/articles", { method: "PUT", body: "{}" }),
    );
    assert.equal(putRes.status, 200);

    resumeFirstGet();
    const slowBody = await (await inflightGet).text();
    assert.equal(slowBody, "<html>v1</html>");

    const freshRes = await handler(new Request("http://127.0.0.1/"));
    assert.equal(await freshRes.text(), "<html>v2</html>");
    const etag = freshRes.headers.get("etag");
    assert.ok(etag);

    const cached304 = await handler(
      new Request("http://127.0.0.1/", { headers: { "if-none-match": etag } }),
    );
    assert.equal(cached304.status, 304);
    assert.equal(getCalls, 2);
  });
});
