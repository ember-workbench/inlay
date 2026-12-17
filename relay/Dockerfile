# The demo relay as one Node server, for Railway (ADR 0003, section "Railway"). Build it from the
# root of the repo: `docker build -f relay/Dockerfile .`. Railway does this when the service has
# `RAILWAY_DOCKERFILE_PATH=relay/Dockerfile`.

# The relay imports `@inlay-ts/core` and `@inlay-ts/storage` from their `dist` (ADR 0009, D5).
FROM node:24-slim AS packages
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY patches patches
COPY packages/core/package.json packages/core/tsconfig.json packages/core/tsup.config.ts packages/core/
COPY packages/core/src packages/core/src
COPY packages/storage/package.json packages/storage/tsconfig.json packages/storage/tsup.config.ts packages/storage/
COPY packages/storage/src packages/storage/src
RUN pnpm install --frozen-lockfile --filter @inlay-ts/storage...
RUN pnpm --filter @inlay-ts/storage... run build

FROM node:24-slim
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY --from=packages /app/packages/core/package.json packages/core/
COPY --from=packages /app/packages/core/dist packages/core/dist
COPY --from=packages /app/packages/storage/package.json packages/storage/
COPY --from=packages /app/packages/storage/dist packages/storage/dist
COPY relay/package.json relay/
RUN pnpm install --frozen-lockfile --prod --filter inlay-relay...
COPY relay/src relay/src
ENV NODE_ENV=production
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "relay/src/main.ts"]
