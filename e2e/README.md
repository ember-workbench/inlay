# End-to-end tests

Playwright drives the built guide and the built stories in headless Chromium, as a person does in
a browser. The tests find each part by role, by label or by a `data-test-*` attribute.

Build the site, then run the tests:

```bash
pnpm build && pnpm guide:build && pnpm site:build
pnpm test:e2e
```

The tests start `pnpm site:serve` (`docs/site` at http://127.0.0.1:4173/inlay/), or use the server
that runs on that port.

| File                  | What it tests                                                             |
| --------------------- | ------------------------------------------------------------------------- |
| `by-hand.spec.ts`     | The meeting setup by hand: the form, the agenda, the documents            |
| `livery.spec.ts`      | The livery card by hand: the preview, the contrast checks, the theme file |
| `agent.spec.ts`       | The five questions of the scripted agent, a sample drop, a hand edit      |
| `room.spec.ts`        | "Open the room": the title, the time, the agenda, the documents, livery   |
| `keyboard.spec.ts`    | FR-B5: each control has a name, and the Tab key reaches it                |
| `phone.spec.ts`       | At 390 px the columns stack and nothing goes past the edge                |
| `screenshots.spec.ts` | The pictures at the sizes of the design, in `tests/__screenshots__/`      |

A picture has the name of its platform (`setup-linux.png`). On a new platform, or after a change
of the look, take the pictures again: `pnpm test:e2e screenshots --update-snapshots`.

The gate does not run these tests, and CI does not run them.
