# The demo relay as one Node server, for Railway (ADR 0003, section "Railway"). Build it from the
# root of the repo: `docker build -f relay/Dockerfile .`. Railway does this when the service has
# `RAILWAY_DOCKERFILE_PATH=relay/Dockerfile`.
FROM node:24-slim
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY relay/package.json relay/
RUN pnpm install --frozen-lockfile --prod --filter inlay-relay
COPY relay/src relay/src
ENV NODE_ENV=production
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "relay/src/main.ts"]
