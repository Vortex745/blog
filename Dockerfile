# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS base
WORKDIR /app
# Bun drives the workspace install/build; Node runs the built server at runtime.
COPY --from=oven/bun:1 --chown=0:0 /usr/local/bin/bun /usr/local/bin/bun

FROM base AS dependencies
# Native SQLite modules may need to compile when no prebuilt binary is available.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Install workspace dependencies from manifests first (cache-friendly layers).
# bunfig.toml pins the hoisted linker: the runtime stage copies /app/node_modules
# only, so every dependency must resolve from the workspace root.
COPY package.json bun.lock bunfig.toml ./
COPY apps/web/package.json apps/web/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/ui/package.json packages/ui/package.json
RUN bun install --frozen-lockfile

COPY . .

# CI can verify the application independently of the production build.
# The gate is tests AND lint AND format AND typecheck (AGENTS.md contract).
# astro sync generates apps/web/.astro/types.d.ts, which the typecheck needs in
# a clean checkout (absent locally it only passed because a dev/build had run);
# the root tsconfig covers apps/web/src and packages/*/src.
FROM dependencies AS test
RUN bun run lint && bun run fmt:check && bun run test \
    && cd apps/web && bun x astro sync && cd ../.. \
    && bun run typecheck

FROM dependencies AS build
RUN bun run build

# Fresh production-only dependency tree for the runtime image, then prove the
# native SQLite module loads from the hoisted workspace node_modules.
FROM dependencies AS prod-deps
RUN rm -rf node_modules \
    && bun install --frozen-lockfile --production \
    && node -e "const db = require('better-sqlite3')(':memory:'); db.close()"

FROM base AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321 \
    SQLITE_DB_PATH=/app/data/blog.sqlite \
    UPLOAD_DIR=/app/apps/web/dist/client/uploads

COPY --from=prod-deps --chown=node:node /app/package.json ./package.json
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/web/dist ./apps/web/dist
COPY --from=build --chown=node:node /app/apps/web/package.json ./apps/web/package.json
RUN mkdir -p /app/data /app/apps/web/dist/client/uploads \
    && chown node:node /app/data /app/apps/web/dist/client/uploads

USER node
WORKDIR /app/apps/web
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/favicon.svg', { signal: AbortSignal.timeout(4000) }).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Reload the mounted .env on every restart, including changes saved by the admin UI.
# The compose file binds the host .env at /app/apps/web/.env (the server cwd).
CMD ["node", "--env-file-if-exists=.env", "dist/server/entry.mjs"]
