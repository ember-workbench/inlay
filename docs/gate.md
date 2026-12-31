# The gate

One command runs each check of Inlay:

```bash
volta run --node 24.11.1 pnpm gate
```

CI (`.github/workflows/ci.yml`) runs `pnpm gate` and nothing else, so a green local gate is a
green CI. Before the gate, CI only installs: Node 24.11.1, pnpm and the npm packages.
`scripts/gate.test.mjs` checks that CI runs no other check. CI runs the parts of the gate at the same
time: see [The parts of CI](#the-parts-of-ci).

## Before the first run

1. Install Node 24 with volta. The default Node 22 stops ESLint with
   `ERR_REQUIRE_CYCLE_MODULE`. The gate stops at once on a Node older than 24.
2. Run `volta run --node 24.11.1 pnpm install`.
3. Make sure that Google Chrome is installed. The Ember tests, the guide tests, the tests of the
   meet page and the end-to-end tests run in headless Chrome (`testem.cjs`,
   `docs-app/playwright.config.ts`, `e2e/playwright.config.ts`). `CHROME_BIN` names another Chrome
   or Chromium. No step downloads a browser.

## The steps

The gate runs the steps in this order and stops at the first step that fails. At the end, it
shows a summary with `pass` or `FAIL` for each step.

| Step          | Command             | What it checks                                                                   |
| ------------- | ------------------- | -------------------------------------------------------------------------------- |
| `format`      | `pnpm format:check` | Prettier.                                                                        |
| `build`       | `pnpm build`        | `tsc --build` writes all declarations. Then each package builds.                 |
| `lint`        | `pnpm lint`         | ESLint.                                                                          |
| `typecheck`   | `pnpm typecheck`    | `tsc --build`, the tools project, and `ember-tsc` in each app and addon.         |
| `unit`        | `pnpm test`         | Vitest (`packages/*/tests`), the script tests and the CLI tests (`node --test`). |
| `servers`     | `pnpm test:servers` | The tests of `relay`, `transcribe` and `meet-agent` (`node --test`).             |
| `ember`       | `pnpm test:ember`   | The render tests and the story tests of `test-app`, in Chrome.                   |
| `guide-app`   | `pnpm guide:app`    | The build of `docs-app` that the next two steps use.                             |
| `guide`       | `pnpm guide:tests`  | The guide tests of `docs-app`, in Chrome.                                        |
| `meet`        | `pnpm test:meet`    | The Playwright tests of the meet page and of the demos (`docs-app/e2e`).         |
| `conformance` | `pnpm conformance`  | The record convergence suite (`packages/conformance/suite`), from I3.            |
| `site`        | `pnpm site:gate`    | The guide, the stories and the site, as `pages.yml` builds.                      |
| `e2e`         | `pnpm test:e2e`     | The Playwright tests of `e2e/`, on the site that the `site` step built.          |

To run the gate from one step to the end, use `--from`:

```bash
volta run --node 24.11.1 pnpm gate --from ember
```

## The parts of CI

CI runs the gate as parts, one in each job, at the same time. `PARTS` in `scripts/gate.mjs` has the
steps of each part:

- `checks`: each step that is not in a different part. A new step goes here by itself.
- `ember`: the build of the packages and the `ember` step.
- `guide 1/3`, `meet 1/3`, `e2e 1/3` and so on: the steps that build the app or the site, then one
  third of the tests.

To run one part on this computer:

```bash
volta run --node 24.11.1 pnpm gate --part 'meet 1/3'
```

The job `gate` is the result of all the parts. It fails when a part fails, is cancelled or does not
run. To change the count of the shards, change `shards` in `scripts/gate.mjs` and the matrix in
`ci.yml`. `scripts/gate.test.mjs` fails when the two are not the same, when a step is in no part, and
when a guide test is not in exactly one shard. Playwright divides the tests of `meet` and `e2e`
(`--shard`). `docs-app/tests/shard.ts` divides the guide tests.

## The tests of the meet page

The `meet` step runs `docs-app/e2e` in headless Chrome, with a camera and a microphone of the
browser and a relay in memory. So two or three browsers are in one real call. The page is the app
that the `guide-app` step built in `docs-app/dist`. When you change the app and run only this step,
build first:

```bash
pnpm guide:app
pnpm test:meet
```

It is a development build (`NODE_ENV=development`): Ember checks the page more there. For example, an
update of a value that the same render already read is an error, and the page shows nothing. A
production build does not check it. Each test fails when a page of it throws an error that nothing
catches (`docs-app/e2e/page-errors.ts`).

The tests save pictures of the screens in `docs-app/tmp/test-results`. CI keeps them for 7 days as the
artifacts `meet-pictures-<number>` of the run, one for each part of the tests.

`transcript-engines.spec.ts` is not in the gate. It downloads a real speech model from the network
on its first run. Run it, with all the other tests, on the dev server:

```bash
pnpm --filter docs-app test:e2e
```

A second checkout on the same machine sets its own ports: `MEET_APP_PORT`, `MEET_RELAY_PORT` and
`MEET_TRANSCRIBE_PORT`.

## The tests of the servers

The `servers` step runs the tests of the relay, of the transcript server and of the setup agent. They
guard the rooms, the archives and the voice of a meeting. They use a database in memory (PGlite) and
fake models, so they need no network. The relay imports `@inlay-ts/storage` from its build, so run
`pnpm build` before you run only this step:

```bash
pnpm build
pnpm test:servers
```

Two tests of `meet-agent` load a page in a real browser. They take the browser as the other tests do:
`CHROME_BIN`, or the Google Chrome of the machine.

## The pictures of the end-to-end tests

The `e2e` step compares pictures of the meeting setup page and of the room with stored pictures
(`e2e/tests/__screenshots__/`). The fonts and the Chrome of a machine change the pictures, so each
kind of machine has its own set: `linux`, `darwin`, or `linux-ci` in CI. When the set of a machine
is not there, the step does not compare pictures and says so at the start. The other tests run.
To take the set of a machine:

```bash
pnpm test:e2e screenshots --update-snapshots
```
