import { defineConfig } from "vitest/config";

// Hermetic contract (AGENTS.md): in-memory SQLite, no outbound AI calls.
// Tests stub browser globals themselves; node environment keeps that intact.
export default defineConfig({
  test: {
    environment: "node",
    include: ["apps/web/src/**/*.test.ts", "packages/*/src/**/*.test.ts"],
  },
});
