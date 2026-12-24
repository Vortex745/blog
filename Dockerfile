# syntax=docker/dockerfile:1

# Pinned to digests cached on the blog-ci runner so builds do not depend on Docker Hub tag pulls.
FROM node:22-bookworm-slim@sha256:be979e5523c76fa4d5ca4ebd3099078f220aa47ec39c48ad5b5df9314debd6eb AS base
WORKDIR /app
# Bun drives the workspace install/build; Node runs the built server at runtime.
COPY --from=oven/bun:1@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18 --chown=0:0 /usr/local/bin/bun /usr/local/bin/bun

FROM base AS manifests
# Native SQLite modules may need to compile when no prebuilt binary is available.
# The slim base has no system CA bundle. Use Node's bundled roots for HTTPS mirrors.
ARG DEBIAN_MIRROR=
RUN set -eu; set --; \
    if [ -n "$DEBIAN_MIRROR" ]; then \
        mirror="${DEBIAN_MIRROR%/}"; \
        case "$mirror" in \
            *[!a-zA-Z0-9.:/_-]*) printf '%s\n' 'DEBIAN_MIRROR contains invalid characters' >&2; exit 1 ;; \
            https://?*) ;; \
            *) printf '%s\n' 'DEBIAN_MIRROR must be an HTTPS URL' >&2; exit 1 ;; \
        esac; \
        sed -i "s|^URIs: http://deb.debian.org/|URIs: ${mirror}/|" /etc/apt/sources.list.d/debian.sources; \
        node -p "require('node:tls').rootCertificates.join('\n')" > /tmp/debian-mirror-ca.pem; \
        set -- -o Acquire::https::CAInfo=/tmp/debian-mirror-ca.pem; \
    fi; \
    apt-get "$@" -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 update --error-on=any \
    && apt-get "$@" -o Acquire::Retries=2 -o Acquire::http::Timeout=30 -o Acquire::https::Timeout=30 install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/* /tmp/debian-mirror-ca.pem

# Install workspace dependencies from manifests first (cache-friendly layers).
# bunfig.toml pins the hoisted linker: the runtime stage copies /app/node_modules
# only, so every dependency must resolve from the workspace root.
COPY package.json bun.lock bunfig.toml ./
COPY apps/web/package.json apps/web/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/ui/package.json packages/ui/package.json

FROM manifests AS dependencies
RUN bun install --frozen-lockfile
COPY . .

# CI can verify the application independently of the production build.
# The gate is tests AND lint AND format AND typecheck (AGENTS.md contract);
# the root tsconfig covers apps/web/src (routes + routeTree.gen.ts) and packages/*/src.
FROM dependencies AS test
RUN bun run lint && bun run fmt:check && bun run test \
    && bun run typecheck

FROM dependencies AS build
RUN bun run build

# Fresh production-only dependency tree for the runtime image, then prove the
# native SQLite module loads from the hoisted workspace node_modules.
FROM manifests AS prod-deps
RUN bun install --frozen-lockfile --production \
    && node -e "const db = require('better-sqlite3')(':memory:'); db.close()"

FROM base AS production
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321 \
    SQLITE_DB_PATH=/app/data/blog.sqlite \
    UPLOAD_DIR=/app/apps/web/public/uploads

COPY --from=prod-deps --chown=node:node /app/package.json ./package.json
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/apps/web/dist ./apps/web/dist
COPY --from=build --chown=node:node /app/apps/web/server.mjs ./apps/web/server.mjs
COPY --from=build --chown=node:node /app/apps/web/package.json ./apps/web/package.json
RUN mkdir -p /app/data /app/apps/web/public/uploads \
    && chown node:node /app/data /app/apps/web/public/uploads

USER node
WORKDIR /app/apps/web
EXPOSE 4321
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/favicon.svg', { signal: AbortSignal.timeout(4000) }).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Reload the mounted .env on every restart, including changes saved by the admin UI.
# The compose file binds the host .env at /app/apps/web/.env (the server cwd).
# server.mjs wraps the built Start fetch handler (dist/server/server.js) with
# static serving for dist/client and the uploads dir, then runs it on srvx.
CMD ["node", "--env-file-if-exists=.env", "server.mjs"]

# The bind mount makes CI depend on both the test and production stages.
FROM production AS ci
RUN --network=none \
    --mount=type=bind,from=test,source=/app/ci/smoke-test-image.sh,target=/tmp/smoke-test-image.sh \
    sh /tmp/smoke-test-image.sh

FROM production AS runtime
