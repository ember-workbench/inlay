# Handoff: turn on the model agent and "Talk" on meet.inlay.ember-workbench.dev

Give this file to a Claude session that can change the Railway project of the meet page. Do the
steps in order. Do not put a secret value in a chat, a commit or a log.

## Why

The live meet page uses the scripted setup agent. The scripted agent does not read sites, so it
answers "I do not read sites or files here". The cause: the live bundle has `VITE_MEET_AGENT:""`.
The relay and transcribe variables are set, but the agent variable is not. `VITE_MEET_AGENT` is a
**build** variable: Vite writes it into the bundle when the page builds. A change to the variable
does nothing until the meet service builds again.

The code for the model agent (ADR 0011) and for the chat and "Talk" (ADR 0012) is on main. When
the page has the variable, it uses `RemoteSetupAgent`, which calls the `meet-agent` service.

## The two services

| Service    | Dockerfile (`RAILWAY_DOCKERFILE_PATH`) | What it is                                       |
| ---------- | -------------------------------------- | ------------------------------------------------ |
| meet       | `docs-app/meet/Dockerfile`             | The meet page (Caddy, static files).             |
| meet-agent | `meet-agent/Dockerfile`                | The setup agent server (Node, Claude, Chromium). |

## Steps

1. **Find the public address of `meet-agent`.** In Railway: the `meet-agent` service, Settings,
   Networking, Public domain. It is an `https://` address, for example
   `https://meet-agent-production.up.railway.app` or a custom domain. If it has no public domain,
   generate one.

2. **Check that `meet-agent` is healthy.**

   ```bash
   curl -sS https://<meet-agent-host>/health
   ```

   Expect `ok` (HTTP 200). If it fails, read the deploy logs of `meet-agent`. The service needs
   `ANTHROPIC_API_KEY`. `MEET_AGENT_MODEL` is optional. Railway sets `PORT`.

3. **Set the variable on the `meet` service, not on `meet-agent`.**

   ```
   VITE_MEET_AGENT=https://<meet-agent-host>
   ```

   - Use the `https://` address with no path and no slash at the end.
   - The page uses the value only if it starts with `http://` or `https://`.
   - Keep the variables that are there: `VITE_INLAY_RELAY`, `VITE_MEET_TRANSCRIBE` and, if set,
     `VITE_MEET_TRANSCRIPTION`. "Talk" uses the transcript server of `VITE_MEET_TRANSCRIBE`
     first, and the speech recognition of the browser when that server is not available.

4. **Build the meet service again.** Railway gives each service variable to the Docker build as a
   build argument (`ARG VITE_MEET_AGENT` is in `docs-app/meet/Dockerfile`). Start a new deploy of
   `meet` (Deployments, Redeploy, or push to main: `.github/workflows/meet.yml` deploys after CI
   passes). A restart is not sufficient: the build must run again.

5. **Check that the bundle has the address.**

   ```bash
   curl -sS https://meet.inlay.ember-workbench.dev/meet \
     | grep -o 'assets/[^"]*\.js' | sort -u \
     | while read f; do curl -sS "https://meet.inlay.ember-workbench.dev/$f"; done \
     | grep -o 'VITE_MEET_AGENT:"[^"]*"'
   ```

   Expect `VITE_MEET_AGENT:"https://<meet-agent-host>"`, not `VITE_MEET_AGENT:""`.

6. **Check CORS.** `meet-agent` accepts only the origins of `relay/src/origin.ts`.
   `https://meet.inlay.ember-workbench.dev` is in that list. Nothing to change, unless the meet
   page moves to a new domain: then add the domain there, and deploy `meet-agent` again.

   ```bash
   curl -sS -i -X OPTIONS https://<meet-agent-host>/turn \
     -H 'Origin: https://meet.inlay.ember-workbench.dev' \
     -H 'Access-Control-Request-Method: POST' | grep -i access-control-allow-origin
   ```

   Expect `access-control-allow-origin: https://meet.inlay.ember-workbench.dev`.

## Test it on the page

Open `https://meet.inlay.ember-workbench.dev/meet` and select "Set up a meeting".

1. **The agent reads a site.** Type `Use the colours of https://www.throughline.run`. Expect a step
   row with a spinner ("Reading …"), "Working" beside "Interview", and **Stop** in place of
   Send. Then a reply about the colours, and the step gets a check mark. If the reply is "I do not
   read sites or files here", the page still uses the scripted agent: go back to step 5.
2. **Stop.** Send a long request and select Stop. Expect "Stopped." and Send again.
3. **Scroll.** Send many messages. Only the conversation scrolls; the page header and the
   message box stay. Scroll up while the agent answers: expect "New reply" above the box.
4. **Talk.** Select the microphone button ("Talk to the agent") and allow the microphone. Expect
   "Listening", a red button with a ring, and the words in a dashed bubble while you talk. Stop
   talking for about 1 second: the words go to the agent. "Read replies aloud" makes the browser
   read each reply. The big button mutes the microphone, stops the agent, or skips the rest of
   the reply. "Type instead" goes back to the box. On a wide window, "The meeting so far" shows
   at the right.
5. **No microphone.** Block the microphone in the browser and select Talk. Expect a message that
   says the page cannot use the microphone, and the box stays.

## If something fails

| What you see                                   | Cause and fix                                                                                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| "I do not read sites or files here"            | The bundle has no `VITE_MEET_AGENT`. Steps 3 to 5.                                                                                         |
| The agent answers, then the scripted questions | `meet-agent` sent `fallback: true`: no key, the daily budget, or a model error. Read its logs.                                             |
| A CORS error in the console                    | The page origin is not in `relay/src/origin.ts`. Step 6.                                                                                   |
| No Talk button                                 | The browser has no microphone API, or no engine of transcription is available.                                                             |
| "Talking does not work in this browser"        | The transcript server (`VITE_MEET_TRANSCRIBE`) does not answer, and the browser has no speech recognition. Check the `transcribe` service. |
