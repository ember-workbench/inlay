# Inlay

The plan and its work items: [docs/plan.md](docs/plan.md). The decisions are in
[docs/adr/](docs/adr/). The PRD is in [docs/prd/](docs/prd/). Change a decision only with the
maintainer's agreement, and record the change in the plan and in an ADR.

## Skillsaw

When working in this repository, use the Skillsaw skills that apply to your task.

## The gate

Use Node 24. The default Node 22 of this machine stops ESLint with `ERR_REQUIRE_CYCLE_MODULE`.

```bash
volta run --node 24.11.1 pnpm install
volta run --node 24.11.1 pnpm gate
```

`pnpm gate` runs each check that CI runs, in the same order: format, build, lint, typecheck,
unit tests, the tests of the servers, Ember tests (headless Chrome), guide tests, the tests of the meet page (`docs-app/e2e`,
Playwright, two people in a real call), conformance, the site build (the guide, the stories and the
site, as `pages.yml` builds them) and the end-to-end tests on that site (`e2e/`, Playwright). CI runs `pnpm gate` and nothing
else, as parts in jobs at the same time. [docs/gate.md](docs/gate.md) has the details.

## Shared files: do not edit them

Work item I1 made all the shared files. A later work item works only in its own package and in
its own folders of `test-app`, `docs-app` and `docs/`. Do not edit these files:

- The root files: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` (only `pnpm install`
  changes it), the `tsconfig*.json` files, `eslint.config.js`, `vitest.config.ts`,
  `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.changeset/config.json`.
- `.github/workflows/` and `scripts/`.
- `test-app` and `docs-app` config: `package.json`, `vite.config.mjs`, `babel.config.mjs`,
  `testem.cjs`, `config/`, `tests/test-helper.ts`, `tests/index.html`, `jig/`.

If a change to a shared file is necessary, stop and tell the maintainer.

A package that needs a new dependency must ask the maintainer, because a new dependency changes
the lockfile. The maintainer approved these on 2026-12-07: `fast-check`, `@ember-lattice/*`,
`@codemirror/*` and `y-codemirror.next`. The maintainer approved `@fontsource-variable/inter` for
`@inlay-ts/ember` on 2026-12-22. On 2026-12-17 the maintainer approved `@inlay-ts/storage` and
`@dovetail-ts/crdt-yjs` as dependencies of `relay` (ADR 0009, D5 and D7).

## The packages

Two kinds of package. The kind of each package is fixed.

- **Ember addon (v2):** `ember`. It builds with Rollup and `@embroider/addon-dev`, and
  `ember-tsc` checks it. Its decorators are the Ember ones (`@tracked`). Its unit tests run in
  Vitest. Its render tests go in `test-app/tests/ember/`.
- **Plain TypeScript:** all the other packages. `tsc --build` writes the declarations and `tsup`
  writes the JavaScript. Each one is a reference of the root `tsconfig.json`.

In each package, the unit tests are `tests/**/*.test.ts`. Vitest runs them from the root
(`pnpm test`). A test imports the source of other packages: `@inlay-ts/<name>` resolves to
`packages/<name>/src/index.ts`, and `@inlay-ts/<name>/<entry>` to `src/<entry>.ts`. A test that
needs a DOM starts with `// @vitest-environment jsdom`.

The binding packages (`lattice`, `codemirror`, `formwright`, `spline`, `meridian`) are private
until their work item adds code. The work item removes `"private": true`.

## Dependencies on Dovetail

- Dovetail never depends on Inlay.
- `@inlay-ts/core` has no runtime dependency. It types the map that it writes structurally
  (`get`, `set`, `delete`, `entries`, `onChange`), the same shape as the Dovetail `SharedMap`.
- `@inlay-ts/conformance` uses the three Dovetail engines as dev dependencies.
- Names in a document that start with `dovetail:` are for Dovetail. Inlay uses its own prefix
  (decision G13 in the plan).

## Rules

- Write the test first, and see it fail. Then write the code.
- No suppression: no `@ts-ignore`, no `eslint-disable`, no skipped tests, no wider types.
- Each component has a harness in `@inlay-ts/test-support` that extends `InlayHarness` (a
  `ComponentHarness` of `@harnessed-ts/core`). Harnesses live only there, because the apps
  compile legacy decorators.
- All component, guide and story tests use the harnesses and the `@harnessed-ts/should`
  matchers (`await h.poll.state.should.equal('open')`). They do not use `assert.*`,
  `expect(...)` or raw DOM queries. Unit tests of plain logic use Vitest `expect`.
- Each component has Jig stories in `test-app/app/stories/<package>/`.
- Each code sample of the guide is a region of a test in `docs-app/tests/examples/`.
- Components use Joinery components and tokens.
- Commit on each gate pass. Stage explicit paths. Do not push.
- Write all prose in ASD-STE100 Simplified Technical English.
