import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { test } from "vitest";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

const ALLOWED_USE_EFFECT_CALLS: Record<string, number> = {
  "apps/web/src/components/admin/AdminMarkdownEditor.tsx": 1,
  "apps/web/src/routes/__root.tsx": 1,
  "apps/web/src/routes/admin/route.tsx": 1,
  "apps/web/src/routes/index.tsx": 1,
  "packages/ui/src/ui/sidebar.tsx": 1,
};

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      results.push(full);
    }
  }
  return results;
}

test("React useEffect calls stay restricted to the audited ceiling", () => {
  const files = [
    ...collectSourceFiles(join(REPO_ROOT, "apps")),
    ...collectSourceFiles(join(REPO_ROOT, "packages")),
  ];

  const found: Record<string, number> = {};
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    const matches = content.match(/\buseEffect\s*\(/g);
    if (matches && matches.length > 0) {
      const rel = relative(REPO_ROOT, file).replaceAll("\\", "/");
      found[rel] = matches.length;
    }
  }

  assert.deepEqual(found, ALLOWED_USE_EFFECT_CALLS);
});
