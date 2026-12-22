# End-to-end tests

Playwright drives the built guide and the built stories in headless Chrome, as a person does in
a browser. The tests find each part by role, by label or by a `data-test-*` attribute.

Build the site, then run the tests:

```bash
pnpm build && pnpm guide:build && pnpm site:build
pnpm test:e2e
```

The tests serve `docs/site` of this checkout at http://127.0.0.1:4173/inlay/. They stop when a
different server uses that port. Stop that server, or give the tests their own ports:
`E2E_SITE_PORT=4273 E2E_RELAY_PORT=5286 pnpm test:e2e`.

| File                  | What it tests                                                                         |
| --------------------- | ------------------------------------------------------------------------------------- |
| `by-hand.spec.ts`     | The meeting setup by hand: the form, the agenda, the documents                        |
| `livery.spec.ts`      | The livery card by hand: the preview, the contrast checks, the theme file             |
| `agent.spec.ts`       | The agent reads each answer and asks for what is missing, the check step              |
| `room.spec.ts`        | "Open the room": the title, the time, the agenda, the documents, livery               |
| `keyboard.spec.ts`    | FR-B5: each control has a name, and the Tab key reaches it                            |
| `phone.spec.ts`       | At 390 px the columns stack and nothing goes past the edge                            |
| `meet-setup.spec.ts`  | The meet page: the start screen, its message box, Back, the page at 390 px            |
| `map.spec.ts`         | The map story: the features card follows what each person draws and deletes           |
| `board.spec.ts`       | The boards: the font Inter, the angle and the shadow of a lifted card                 |
| `board-css.spec.ts`   | The text of `board.css`: the anchor rules only in `@supports`, no `abs()` or `sign()` |
| `screenshots.spec.ts` | The pictures at the sizes of the design, in `tests/__screenshots__/`                  |

The site has no relay, so these tests open no room. The test of a room that a host sets up and a
guest opens is in `docs-app/e2e/meet-setup.spec.ts`: it runs with the relay in memory of the meet
page tests (`pnpm --filter docs-app test:e2e`).

The tests use the Chrome of the machine, as the Ember tests do: `CHROME_BIN`, or Google Chrome.

The gate runs these tests last (the `e2e` step), after the `site` step builds the site, and CI
runs the gate. Each kind of machine has its own set of pictures: `setup-linux.png`,
`setup-darwin.png`, or `setup-linux-ci.png` in CI. Where the set of the machine is not there, the
tests do not compare pictures and say so ([docs/gate.md](../docs/gate.md)). On a new kind of
machine, or after a change of the look, take the pictures again:
`pnpm test:e2e screenshots --update-snapshots`.
