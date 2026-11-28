import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export function createBrowserFixtureDirectory() {
  const cwd = mkdtempSync(join(tmpdir(), "blog-browser-fixture-"));
  process.once("exit", () => rmSync(cwd, { recursive: true, force: true }));
  // Use the built client without reading or writing the checkout's .env or uploads.
  symlinkSync(resolve("apps/web/dist"), join(cwd, "dist"), "junction");
  return cwd;
}

export async function startMockOpenAi({ apiKey, model, onChat }) {
  const server = createServer(async (request, response) => {
    if (request.method !== "POST" || request.url !== "/v1/chat/completions") {
      response.writeHead(404).end();
      return;
    }
    if (request.headers.authorization !== `Bearer ${apiKey}`) {
      response.writeHead(401).end();
      return;
    }

    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (body?.model !== model || body.stream !== true || !Array.isArray(body.messages)) {
      response.writeHead(400).end();
      return;
    }

    response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
    const write = (delta, finishReason = null) => {
      const chunk = {
        id: "mock-chat",
        object: "chat.completion.chunk",
        created: 1,
        model,
        choices: [{ index: 0, delta, finish_reason: finishReason }],
      };
      response.write(`data: ${JSON.stringify(chunk)}\n\n`);
    };
    write({ role: "assistant" });
    onChat(body.messages, {
      write,
      end() {
        write({}, "stop");
        response.end("data: [DONE]\n\n");
      },
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    env: {
      LLM_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
      LLM_API_KEY: apiKey,
      LLM_MODEL: model,
      AI_GATEWAY_API_KEY: "",
      NO_PROXY: "127.0.0.1",
      no_proxy: "127.0.0.1",
    },
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
