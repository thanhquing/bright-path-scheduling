# syntax=docker/dockerfile:1
# Build context is the repository root (workspace-aware install): see docker-compose.yml.

FROM node:24-alpine AS base
# Prisma's schema engine (used by `migrate deploy`) needs OpenSSL on Alpine.
RUN apk add --no-cache openssl
WORKDIR /app

# Full dependency tree (dev included) for building.
FROM base AS deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @app/api --workspace @app/shared --no-audit --no-fund

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @app/api

# Production dependencies only (includes the prisma CLI used by the entrypoint).
FROM base AS prod-deps
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
RUN --mount=type=cache,target=/root/.npm \
    npm ci --workspace @app/api --omit=dev --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app/apps/api
COPY --from=prod-deps --chown=node:node /app/node_modules /app/node_modules
COPY --from=prod-deps --chown=node:node /app/apps/api ./
COPY --from=build --chown=node:node /app/apps/api/dist ./dist
COPY --chown=node:node apps/api/prisma ./prisma
COPY --chown=node:node apps/api/prisma.config.ts ./prisma.config.ts
COPY --chown=node:node apps/api/docker-entrypoint.sh ./docker-entrypoint.sh
USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -q --spider http://127.0.0.1:3000/api/health/live || exit 1
ENTRYPOINT ["./docker-entrypoint.sh"]
