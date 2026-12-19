# The setup agent as one Node server, for Railway. Build it from the root of the repo:
# `docker build -f meet-agent/Dockerfile .`. Railway does this for the service
# `meet-agent` of `.railway/railway.ts`, on each push to main.
FROM node:24-slim
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY meet-agent/package.json meet-agent/
COPY packages/core/package.json packages/core/
# `@inlay-ts/core` needs its dev dependencies (tsup) for its build.
RUN pnpm install --frozen-lockfile --filter inlay-meet-agent --filter @inlay-ts/core
# A headless Chromium for `inspect_site`, with its system libraries, in a folder that the user
# `node` can read.
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
RUN node meet-agent/node_modules/playwright-core/cli.js install --with-deps --only-shell chromium \
  && rm -rf /var/lib/apt/lists/*
COPY packages/core packages/core
RUN cd packages/core && pnpm exec tsup
COPY meet-agent/src meet-agent/src
COPY relay/src/origin.ts relay/src/origin.ts
ENV NODE_ENV=production
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "meet-agent/src/main.ts"]
