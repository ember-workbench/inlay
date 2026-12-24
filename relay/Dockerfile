# The demo relay as one Node server, for Railway (ADR 0003, section "Railway"). Build it from the
# root of the repo: `docker build -f relay/Dockerfile .`. Railway does this for the service
# `inlay-relay` of `.railway/railway.ts`, on each push to main.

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
# The S3 client is an optional peer of `@inlay-ts/storage`, and pnpm does not link such a peer for
# a package of the workspace. The second command stops the build when the link is wrong.
RUN mkdir -p packages/storage/node_modules/@aws-sdk \
  && ln -s ../../../../relay/node_modules/@aws-sdk/client-s3 packages/storage/node_modules/@aws-sdk/client-s3
RUN node -e "import('/app/packages/storage/dist/s3.js').catch(e => { console.error(e); process.exit(1) })"
COPY relay/src relay/src
ENV NODE_ENV=production
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "relay/src/main.ts"]
