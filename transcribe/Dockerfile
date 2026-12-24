# The transcript server as one Node server, for Railway. Build it from the root of the repo:
# `docker build -f transcribe/Dockerfile .`. Railway does this for the service
# `inlay-transcribe` of `.railway/railway.ts`, on each push to main.
FROM node:24-slim
# `ffmpeg` decodes the audio of the browser.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends ffmpeg bzip2 ca-certificates curl \
  && rm -rf /var/lib/apt/lists/*

# The live English model of sherpa-onnx (Apache-2.0). The checksum pins the files: a change of
# the archive stops the build. Only the int8 encoder and joiner, the decoder and the tokens stay.
ARG LIVE_MODEL=sherpa-onnx-streaming-zipformer-en-2023-06-26
ARG LIVE_SHA256=639e25b578e9e997131402199419c13a941f8e4e198e2da1ce57dbf5cf401282
RUN curl -fsSL -o /tmp/live.tar.bz2 \
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/${LIVE_MODEL}.tar.bz2" \
  && echo "${LIVE_SHA256}  /tmp/live.tar.bz2" | sha256sum -c - \
  && mkdir -p /live-model \
  && tar -xjf /tmp/live.tar.bz2 -C /tmp \
  && cd "/tmp/${LIVE_MODEL}" \
  && mv encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx \
    decoder-epoch-99-avg-1-chunk-16-left-128.onnx \
    joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx tokens.txt /live-model/ \
  && rm -rf /tmp/live.tar.bz2 "/tmp/${LIVE_MODEL}"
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
ENV NODE_ENV=production TRANSCRIBE_MODELS=/app/models TRANSCRIBE_LIVE_MODEL=/live-model
# The native libraries of sherpa-onnx, next to its addon.
ENV LD_LIBRARY_PATH=/app/node_modules/.pnpm/sherpa-onnx-linux-x64@2.0.4/node_modules/sherpa-onnx-linux-x64
USER node
# Node runs the TypeScript files directly. It is the first process, so it gets SIGTERM.
CMD ["node", "transcribe/src/main.ts"]
