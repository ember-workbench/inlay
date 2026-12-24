# The meet page (meet.inlay.ember-workbench.dev) for Railway: the guide build at `/`, served by
# Caddy. Build it from the root of the repo: `docker build -f docs-app/meet/Dockerfile .`. Railway
# does this for the service `inlay-meet` of `.railway/railway.ts`, on each push to main.
FROM node:24-slim AS build
WORKDIR /app
RUN npm install --global pnpm@11.25.0
COPY . .
RUN pnpm install --frozen-lockfile
# The relay of the page (`wss://<host>`). Railway gives the service variable as a build argument.
ARG VITE_INLAY_RELAY
ENV VITE_INLAY_RELAY=$VITE_INLAY_RELAY
# The transcript server of the page (`wss://<host>`), and the engines as JSON. The two are optional.
ARG VITE_MEET_TRANSCRIBE
ENV VITE_MEET_TRANSCRIBE=$VITE_MEET_TRANSCRIBE
ARG VITE_MEET_TRANSCRIPTION
ENV VITE_MEET_TRANSCRIPTION=$VITE_MEET_TRANSCRIPTION
# `true`: the transcript server sends the voice to a speech service, and the page says so.
ARG VITE_MEET_TRANSCRIBE_THIRD_PARTY
ENV VITE_MEET_TRANSCRIBE_THIRD_PARTY=$VITE_MEET_TRANSCRIBE_THIRD_PARTY
# The address of the setup agent server (`meet-agent/`, ADR 0011). Without it, the setup page
# uses the scripted agent.
ARG VITE_MEET_AGENT
ENV VITE_MEET_AGENT=$VITE_MEET_AGENT
RUN pnpm build && pnpm --filter docs-app exec vite build --outDir dist-meet --emptyOutDir
# A shared room link shows as a meeting, not as the guide.
RUN node docs-app/meet/head.mjs docs-app/dist-meet/index.html

FROM caddy:2-alpine
COPY docs-app/meet/Caddyfile /etc/caddy/Caddyfile
# A mistake in the Caddyfile stops the build, not the page.
RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
COPY --from=build /app/docs-app/dist-meet /srv
