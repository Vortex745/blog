import { createFileRoute } from "@tanstack/react-router";
import {
  cleanReadmeContent,
  extractReadmeSummary,
  githubRepoQuerySchema,
  jsonResponse,
  readServerEnv,
  requireAdminSession,
} from "@blog/core";
import type { RouteHandlerInput } from "../../lib/server/route-utils";
import { toRequest } from "../../lib/server/route-utils";

export async function GET(input: RouteHandlerInput): Promise<Response> {
  const request = toRequest(input);
  const denied = await requireAdminSession(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const parsed = githubRepoQuerySchema.safeParse({
    owner: url.searchParams.get("owner") ?? "",
    repo: url.searchParams.get("repo") ?? "",
  });

  if (!parsed.success) {
    // owner 的检查在前（与既有校验顺序一致）。
    const repoFailed = parsed.error.issues.some((issue) => issue.path[0] === "repo");
    return jsonResponse(
      {
        ok: false,
        message: repoFailed ? "缺少或无效的 repo 参数" : "缺少或无效的 owner 参数",
      },
      400,
    );
  }

  const { owner, repo } = parsed.data;

  const githubToken = readServerEnv("GITHUB_TOKEN");
  const authHeaders: Record<string, string> = {
    "User-Agent": "changye-blog",
    Accept: "application/vnd.github+json",
  };
  if (githubToken) {
    authHeaders["Authorization"] = `Bearer ${githubToken}`;
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers: authHeaders,
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      return jsonResponse({ ok: false, message: `GitHub API 返回 ${res.status}` }, res.status);
    }

    const data = await res.json();

    let readmeSummary: string | null = null;
    let readmeCleaned: string | null = null;
    try {
      const readmeRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
        headers: { ...authHeaders, Accept: "application/vnd.github.raw" },
        signal: AbortSignal.timeout(10_000),
      });
      if (readmeRes.ok) {
        const content = await readmeRes.text();
        readmeSummary = extractReadmeSummary(content);
        readmeCleaned = cleanReadmeContent(content);
      }
    } catch {
      // README fetch failed — fall back to description
    }

    return jsonResponse({
      ok: true,
      repo: {
        name: data.name,
        description: data.description,
        readme_summary: readmeSummary,
        readme_cleaned: readmeCleaned,
        language: data.language,
        topics: data.topics,
        html_url: data.html_url,
      },
    });
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        message: error instanceof Error ? error.message : "请求 GitHub API 失败",
      },
      502,
    );
  }
}

export const Route = createFileRoute("/api/github-repo")({
  server: {
    handlers: {
      GET: ({ request }) => GET(request),
    },
  },
});
