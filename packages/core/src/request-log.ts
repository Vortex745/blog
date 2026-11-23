import { log } from "./logger";
import { getClientKeyFromRequest } from "./rate-limit";

const STATIC_ASSET_PATH = /\.(js|css|woff2?|ttf|svg|png|jpg|jpeg|webp|ico)$/i;

export function isStaticAssetPath(pathname: string): boolean {
  return STATIC_ASSET_PATH.test(pathname);
}

/** Emits one structured line per non-static response (query string excluded). */
export function logRequest(input: { request: Request; status: number; startedAt: number }): void {
  const url = new URL(input.request.url);
  if (isStaticAssetPath(url.pathname)) return;

  log("info", "request", {
    method: input.request.method,
    path: url.pathname,
    status: input.status,
    dur_ms: Date.now() - input.startedAt,
    ip: getClientKeyFromRequest(input.request),
  });
}
