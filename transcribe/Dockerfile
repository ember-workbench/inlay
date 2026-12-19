# The transcript server as one Node server, for Railway. Build it from the root of the repo:
# `docker build -f transcribe/Dockerfile .`. Railway does this for the service
# `inlay-transcribe` of `.railway/railway.ts`, on each push to main.
FROM node:24-slim
# `ffmpeg` decodes the audio of the browser.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY transcribe/package.json transcribe/
# The server runs the source of the Whisper package, so that package needs its dependencies.
COPY packages/whisper/package.json packages/whisper/
COPY packages/core/package.json packages/core/
RUN pnpm install --frozen-lockfile --prod --filter inlay-transcribe --filter @inlay-ts/whisper
COPY transcribe/src transcribe/src
COPY packages/whisper/src packages/whisper/src
COPY relay/src/origin.ts relay/src/origin.ts
# The model goes here on the first use. The user `node` cannot write in `node_modules`.
RUN mkdir /app/models && chown node:node /app/models
ENV NODE_ENV=production TRANSCRIBE_MODELS=/app/models
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "transcribe/src/main.ts"]
