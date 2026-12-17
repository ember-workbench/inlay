# The gate

One command runs each check of Inlay:

```bash
volta run --node 24.11.1 pnpm gate
```

CI (`.github/workflows/ci.yml`) runs `pnpm gate` and nothing else, so a green local gate is a
green CI. Before the gate, CI only installs: Node 24.11.1, pnpm and the npm packages. `scripts/gate.test.mjs` checks that CI runs no other check.

## Before the first run

1. Install Node 24 with volta. The default Node 22 stops ESLint with
   `ERR_REQUIRE_CYCLE_MODULE`. The gate stops at once on a Node older than 24.
2. Run `volta run --node 24.11.1 pnpm install`.
3. Make sure that Google Chrome is installed. The Ember tests, the guide tests and the end-to-end
   tests run in headless Chrome (`testem.cjs`, `e2e/playwright.config.ts`). `CHROME_BIN` names
   another Chrome or Chromium. The end-to-end tests do not download a browser.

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
| `ember`       | `pnpm test:ember`   | The render tests and the story tests of `test-app`, in Chrome.                   |
| `guide`       | `pnpm test:guide`   | The guide tests of `docs-app`, in Chrome.                                        |
| `conformance` | `pnpm conformance`  | The record convergence suite (`packages/conformance/suite`), from I3.            |
| `site`        | `pnpm site:gate`    | The guide, the stories and the site, as `pages.yml` builds.                      |
| `e2e`         | `pnpm test:e2e`     | The Playwright tests of `e2e/`, on the site that the `site` step built.          |

To run the gate from one step to the end, use `--from`:

```bash
volta run --node 24.11.1 pnpm gate --from ember
```

## The pictures of the end-to-end tests

The `e2e` step compares pictures of the meeting setup page and of the room with stored pictures
(`e2e/tests/__screenshots__/`). The fonts and the Chrome of a machine change the pictures, so each
kind of machine has its own set: `linux`, `darwin`, or `linux-ci` in CI. When the set of a machine
is not there, the step does not compare pictures and says so at the start. The other tests run.
To take the set of a machine:

```bash
pnpm test:e2e screenshots --update-snapshots
```
