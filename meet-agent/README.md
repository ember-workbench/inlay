# The setup agent

The server of the setup agent of the meet page (ADR 0011). The host types what they want in the
chat of `<MeetingSetup>`, in any order. They can drop a screenshot or give the address of a site
for the livery. The server runs a Claude tool loop, and each tool call is one change to the draft
of the meeting. The page applies each change through the functions of the form.

The server keeps no conversation. The page sends it again with each turn.

```bash
ANTHROPIC_API_KEY=… node meet-agent/src/main.ts   # PORT=8080
```

- `PORT`: the port. Default 8080.
- `ANTHROPIC_API_KEY`: the key of the Claude API.
- `MEET_AGENT_MODEL`: the model. Default `claude-haiku-5-5`.
- `MEET_AGENT_EFFORT`: `low`, `medium` or `high`. Default `medium`.
- `MEET_AGENT_DAILY_TOKENS`: the most model tokens of one UTC day. Default 2 000 000.
- `MEET_AGENT_CHROMIUM`: the path of a Chromium. Default: the Chromium of Playwright.
- `POST /turn` takes one turn and streams the events as JSON lines
  (`packages/core/src/setup-agent.ts` has the protocol).
- `GET /health` answers `ok`.

## The tools

`update_meeting`, `set_agenda`, `remove_agenda_item`, `add_document`, `remove_document`,
`propose_livery` and `inspect_site`. Each one has a strict schema, and `@inlay-ts/core` checks each
input again. `propose_livery` goes through `proposeLivery`, so the contrast check of the form
applies.

`inspect_site` opens the site in a headless Chromium. The browser reaches the network only
through a proxy in the server, which connects only to public addresses on ports 80 and 443. So a
redirect to a private address fails. The calls of a page (WebRTC) and the look-up of names go
through the proxy too.

## Limits

- Only the pages of `relay/src/origin.ts` can use the server. This is a check of the `Origin`
  header: a program that is not a browser can send any header.
- 20 turns and 6 site loads in 10 minutes for each address, 3 site loads and 12 model calls in
  one turn, and a turn stops after 2 minutes.
- Past the daily budget, or when the model fails, the server sends an error with
  `fallback: true`, and the page continues with the scripted agent.

## Tests and evals

```bash
pnpm --filter inlay-meet-agent test
```

The tests use a fake model and need no network. The tests of the inspector need a
browser: `CHROME_BIN`, or the Google Chrome of the machine. The gate runs the tests (step `servers`).

```bash
ANTHROPIC_API_KEY=… pnpm --filter inlay-meet-agent evals
```

The evals (`evals/cases.ts`) call the Claude API. Run them after each change to the prompt
(`src/prompt.ts`) or the tools, and before a release. They are not in the gate.

## Railway

The service `meet-agent` of `.railway/railway.ts` builds this server on each push to main. The
owner sets `ANTHROPIC_API_KEY` in Railway. The meet page gets the address as the build variable
`VITE_MEET_AGENT`, from the same file.
