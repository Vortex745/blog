import { defineConfig } from "drizzle-kit";

// Dev-time SQL generation only (PR-4 auth tables); boot applies the bundled
// idempotent ensure-schema module and must never read a migrations folder.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
