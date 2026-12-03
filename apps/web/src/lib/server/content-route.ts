import { jsonResponse, requireAdminSession, storageConfigured } from "@blog/core";
import type { RouteHandlerInput } from "./route-utils";
import { toRequest } from "./route-utils";
import { readImageFormData, saveUploadedImage } from "./uploads";

type ParseResult<T> = { success: true; data: T } | { success: false };

interface ContentRouteConfig<TKey extends string, TInput, TOutput> {
  key: TKey;
  read: () => Promise<TOutput>;
  write: (input: TInput) => Promise<TOutput>;
  schema: { safeParse: (input: unknown) => ParseResult<TInput> };
  fallback: () => TOutput;
  messages: {
    readFailed: string;
    invalid: string;
    saveFailed: string;
  };
}

export function createContentRouteHandlers<TKey extends string, TInput, TOutput>(
  config: ContentRouteConfig<TKey, TInput, TOutput>,
) {
  async function GET(_input?: RouteHandlerInput): Promise<Response> {
    try {
      const value = await config.read();
      return jsonResponse({
        ok: true,
        [config.key]: value,
        storage: storageConfigured() ? "sqlite" : "unconfigured",
      });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          [config.key]: config.fallback(),
          message: error instanceof Error ? error.message : config.messages.readFailed,
        },
        500,
      );
    }
  }

  async function PUT(input: RouteHandlerInput): Promise<Response> {
    const request = toRequest(input);
    const denied = await requireAdminSession(request);
    if (denied) return denied;

    if (!storageConfigured()) {
      return jsonResponse(
        { ok: false, message: "缺少 SQLITE_DB_PATH，无法同步到 SQLite 数据库" },
        503,
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, message: config.messages.invalid }, 400);
    }

    const parsed = config.schema.safeParse(body);
    if (!parsed.success) {
      return jsonResponse({ ok: false, message: config.messages.invalid }, 400);
    }

    try {
      return jsonResponse({ ok: true, [config.key]: await config.write(parsed.data) });
    } catch (error) {
      return jsonResponse(
        {
          ok: false,
          message: error instanceof Error ? error.message : config.messages.saveFailed,
        },
        500,
      );
    }
  }

  return { GET, PUT };
}

export function createImageUploadHandler(kind: "content" | "cover", errorMessage: string) {
  return async function POST(input: RouteHandlerInput): Promise<Response> {
    const request = toRequest(input);
    const denied = await requireAdminSession(request);
    if (denied) return denied;

    try {
      const result = await readImageFormData(request);
      if ("error" in result) return jsonResponse({ ok: false, message: result.error }, 400);

      const image = await saveUploadedImage(result.file, kind, result.bytes);
      return jsonResponse({ ok: true, image });
    } catch (error) {
      return jsonResponse(
        { ok: false, message: error instanceof Error ? error.message : errorMessage },
        500,
      );
    }
  };
}
