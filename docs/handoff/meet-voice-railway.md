# One-shot handoff: the model agent and "Talk" on meet.inlay.ember-workbench.dev

You are a Claude session that can change the Railway project of the Inlay meet page. Do all the
steps below in order, without questions, unless a step says to stop. Do not put a secret value in a
chat, a commit or a log. At the end, give the report of the last section.

## The goal

On https://meet.inlay.ember-workbench.dev/meet, "Set up a meeting" must use the setup agent that
calls a model (it reads sites), and must have the chat, Stop and Talk of
ember-workbench/inlay#69.

## What is wrong now

The live page uses the scripted agent, which answers "I do not read sites or files here". The
live bundle has `VITE_MEET_AGENT:""`. `VITE_MEET_AGENT` is a **build** variable: Vite writes it
into the bundle. So a new value does nothing until the meet service builds again.

## The services

| Service    | `RAILWAY_DOCKERFILE_PATH`  | What it is                                       |
| ---------- | -------------------------- | ------------------------------------------------ |
| meet       | `docs-app/meet/Dockerfile` | The meet page (static files, Caddy).             |
| meet-agent | `meet-agent/Dockerfile`    | The setup agent server (Node, Claude, Chromium). |

The relay and the transcribe services are already correct. Do not change them.

## Steps

1. **Get the meet-agent address.** Railway, service `meet-agent`, Settings, Networking, Public
   domain. If there is none, generate one. Call it `AGENT` (for example
   `https://meet-agent-production.up.railway.app`).

2. **Check meet-agent.**

   ```bash
   curl -sS -o /dev/null -w '%{http_code}\n' "$AGENT/health"
   ```

   Expect `200` (the body is `ok`). If not: read the deploy logs of meet-agent. It needs
   `ANTHROPIC_API_KEY` (set by the owner; ask the owner if it is missing, and stop).
   `MEET_AGENT_MODEL` is optional. Railway sets `PORT`.

3. **Check CORS.**

   ```bash
   curl -sS -i -X OPTIONS "$AGENT/turn" \
     -H 'Origin: https://meet.inlay.ember-workbench.dev' \
     -H 'Access-Control-Request-Method: POST' | grep -i '^access-control-allow-origin'
   ```

   Expect `access-control-allow-origin: https://meet.inlay.ember-workbench.dev`. The allowed
   origins are in `relay/src/origin.ts`. The meet origin is there already.

4. **Set the variable on the `meet` service (not on meet-agent):**
   `VITE_MEET_AGENT=$AGENT`, the `https://` address with no path and no slash at the end. Keep
   all the other variables (`VITE_INLAY_RELAY`, `VITE_MEET_TRANSCRIBE`, and
   `VITE_MEET_TRANSCRIPTION` if it is set). "Talk" uses `VITE_MEET_TRANSCRIBE`.

5. **Get the new code.** Check ember-workbench/inlay#69. If it is merged, main has the code.
   If it is not merged, do not merge it yourself: tell the owner, continue with step 6 (the
   model agent works without #69), and say in the report that Talk is not live yet.

6. **Build the meet service again.** Start a new deploy of `meet` from the latest main
   (Deployments, Redeploy). A restart is not sufficient: the Docker build must run again, so that
   `ARG VITE_MEET_AGENT` gets the value. Wait until the deploy is active.

7. **Check that the bundle has the address.**

   ```bash
   SITE=https://meet.inlay.ember-workbench.dev
   curl -sS "$SITE/meet" | grep -o 'assets/[^"]*\.js' | sort -u \
     | while read f; do curl -sS "$SITE/$f"; done | grep -o 'VITE_MEET_AGENT:"[^"]*"' | sort -u
   ```

   Expect `VITE_MEET_AGENT:"<AGENT>"`. If it is still `""`, the build did not get the variable:
   check that the variable is on `meet`, and deploy again with a new build.

## Test on the page

Open `https://meet.inlay.ember-workbench.dev/meet` and select "Set up a meeting".

1. Type `Use the colours of https://www.throughline.run` and press Enter. Expect a step row with
   a spinner ("Reading …"), "Working" beside "Interview", and **Stop** in place of Send. Then a
   reply about the colours, and a check mark on the step. "I do not read sites or files here"
   means the scripted agent: go back to step 7.
2. Send a long request and select Stop. Expect "Stopped." and Send again.
3. Send many messages. Only the conversation scrolls. The header and the box stay. Scroll up
   while the agent answers: "New reply" shows above the box.
4. (Needs #69.) Select the microphone button "Talk to the agent" and allow the microphone.
   Expect "Listening" and a red button with a ring. The words show in a dashed bubble. After a
   pause of about 1 s, the agent answers. "Read replies aloud" makes the browser read the reply.
   "Type instead" goes back to the box.

## If something fails

| What you see                                   | Cause and fix                                                                                          |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| "I do not read sites or files here"            | The bundle has no `VITE_MEET_AGENT`. Steps 4, 6 and 7.                                                 |
| A reply, and then the scripted questions again | meet-agent sent `fallback: true`: no key, the daily budget, or a model error. Read its logs.           |
| A CORS error in the browser console            | The origin is not in `relay/src/origin.ts`. Step 3.                                                    |
| "Talking does not work in this browser"        | The transcribe service does not answer, and the browser has no speech recognition. Check `transcribe`. |
| No Talk button                                 | #69 is not deployed, or the browser has no microphone API.                                             |

## The report

Give the owner:

- the meet-agent address, and the results of steps 2, 3 and 7;
- the deploy ID of meet;
- the result of each test (pass or fail, with what you saw);
- what is not done, and why.
