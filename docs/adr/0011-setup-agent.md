# 0011: A model-backed setup agent

Status: accepted (2026-12-19). The maintainer approved the plan in the session "Inlay remote
sessions status" on 2026-12-19, with the recommended choices.

## Context

`<MeetingSetup>` has an interview: a port, `SetupAgent`, and one implementation,
`ScriptedSetupAgent`, that reads each answer with fixed rules. On the live meet page the rules
failed on ordinary messages: "pm" became an agenda item, "make it 45 minuters" became the name,
and "tomorrow at 5pm" came while the agent asked for the documents. The agent cannot read a site,
so "use the livery of https://www.throughline.run/" did nothing. The maintainer asked for an
interview that is free form and agentic: the host types what they want in any order, and can give
the address of a site or drop a screenshot, and the agent proposes the livery from it.

Better rules do not solve this. The interview needs a model.

## Decisions

- **Where.** A new private workspace app, `meet-agent/` (`inlay-meet-agent`), as `relay/` and
  `transcribe/` are. It is one Node server on Railway. The meet page is static files and cannot
  keep an API key, so the key stays on this server.
- **The loop.** The server runs the tool loop itself on the Claude Messages API
  (`@anthropic-ai/sdk`), with `claude-opus-5-5`, adaptive thinking, and effort `medium`. The
  maintainer chose this over Managed Agents: the tools change a draft that the page shows at once,
  a turn is short, and the site tool needs a browser that the server runs. The model is one
  setting (`MEET_AGENT_MODEL`), so the evals can compare Claude Sonnet 5.5.
- **The protocol.** `@inlay-ts/core` has the protocol (`setup-agent.ts`), so the page and the
  server use the same types and checks:
  - The page sends one request for each turn: the conversation as text, the draft as it is now,
    today, the time zone, the library, and the images of this turn.
  - The server streams events (`text`, `op`, `done`, `error`) as newline-delimited JSON.
  - An `op` is one change to the draft: the name, the time, the agenda, a document or the livery.
    The page applies each `op` through `SetupFill`, the functions that the form calls. So the
    agent can do nothing that the host cannot do in the form.
  - The server keeps no conversation. The page sends it again on each turn.
- **The tools.** The model has these tools, each with a strict schema:
  - `update_meeting` (the name, the date, the start, the length, the time zone),
  - `set_agenda` and `remove_agenda_item`,
  - `add_document` and `remove_document`,
  - `propose_livery` (the brand and the colours, in order of importance),
  - `inspect_site` (the address of a public site).
    The server checks each tool input, applies it to a copy of the draft, and gives the model the
    result. The model sees the same draft as the page.
- **A site.** `inspect_site` opens the page in a headless Chromium (`playwright-core`). It reads
  the `theme-color`, the colour custom properties of `:root`, the computed colours of the body,
  the links, the buttons and the header, the title, and the icon. It also takes one screenshot of
  1280 by 800. The model gets the data and the screenshot as an image, and chooses the colours.
- **A screenshot.** The page sends a dropped or pasted image (PNG, JPEG, WebP or GIF, 5 MB or
  less) as base64 with the turn. The page also counts the main colours of the image with a canvas
  and sends them as text, so the model has exact hex codes.
- **The livery stays checked.** The model proposes colours. `proposeLivery` gives each colour its
  role and checks the contrast (4.5:1), as for a sample drop. A colour that fails stays visible
  with the reason.
- **Safety.**
  - `inspect_site` takes only `http:` and `https:` addresses with a public host name. It refuses
    `localhost`, IP literals of private, loopback and link-local ranges, and a host name that
    resolves to one of them. It stops after 15 s and does not follow a download.
  - The text of a site is data. The system prompt says that the agent follows only the host.
  - The server accepts requests only from the pages of `relay/src/origin.ts`.
  - The browser reaches the network only through a proxy in the server. The proxy resolves each
    name and connects only to a public address on port 80 or 443, so a redirect or a second
    answer of the name server cannot take the browser to a private address.
  - Limits: 20 turns and 6 site loads in 10 minutes for each address, 12 model calls and 3 site
    loads in one turn, 64 messages in one conversation, and a daily budget of model tokens for
    the server (`MEET_AGENT_DAILY_TOKENS`). The server keeps no conversation, so the site limit
    is for each address, not for each conversation. Past a limit the server says so, and the
    page keeps the scripted agent.
- **The fallback.** The meet page uses the server only when `VITE_MEET_AGENT` has its address.
  Without it, and when the server refuses or fails, the page uses `ScriptedSetupAgent`. The guide,
  the stories and the tests keep the scripted agent, so they need no network.
- **The port.** `SetupAgent.answer` takes an optional third argument: the attachments of the turn
  (images). An agent can show a reply while it streams: `transcript` changes during the turn. The
  progress count becomes a checklist (`missing`), because a free conversation has no fixed
  number of questions.
- **Evals.** `meet-agent/evals/` has the messages of the live page that failed, more messages,
  sites and screenshots, each with the fields that it must fill. The eval runs before a release
  and after each change of the prompt. It calls the API, so it is not in the gate.

## Consequences

- A new dependency of the workspace: `@anthropic-ai/sdk`, in `meet-agent` only. `playwright-core`
  is already in the lockfile, through `@playwright/test`.
- `pnpm-workspace.yaml` lists `meet-agent`, as it lists `relay` and `transcribe`.
- The server needs `ANTHROPIC_API_KEY` in Railway, and a Chromium. Its Dockerfile installs one.
- Each turn costs model tokens. The daily budget caps the cost of the public demo.
- The gate does not call the API. The unit tests of the server use a fake model.
