# Inlay

Co-edited documents for Ember. Inlay is a tool of
[Ember Workbench](https://ember-workbench.dev/).

Each kind of document is a set of records with a string rank: a board, an outline, code, a
whiteboard, slides, a poll, a form, a map and a sheet. The records sync through a
[Dovetail](https://ember-workbench.dev/dovetail/) CRDT engine: Yjs, Loro or Automerge.
`@inlay-ts/core` has no runtime dependency on Dovetail. It reads and writes a map, and a
Dovetail `SharedMap` is such a map.

An inlay is a piece of wood set into a surface, flush with it. Each piece keeps its own grain.

Version 0.1.0 of each package is on npm. The plan is in [docs/plan.md](docs/plan.md). The site
is https://ember-workbench.dev/inlay/.

## Packages

| Package                  | What it is                                                                        |
| ------------------------ | --------------------------------------------------------------------------------- |
| `@inlay-ts/core`         | Records, the string rank, the tree read rule and the kinds.                       |
| `@inlay-ts/conformance`  | The record convergence suite, on each Dovetail CRDT engine.                       |
| `@inlay-ts/ember`        | The outline, poll, slides and presence components, on Joinery.                    |
| `@inlay-ts/test-support` | `InlayHarness` and the harnesses of the components.                               |
| `@inlay-ts/lattice`      | The Lattice board and sheet (`@inlay-ts/lattice/sheet`).                          |
| `@inlay-ts/codemirror`   | Co-edited code in CodeMirror.                                                     |
| `@inlay-ts/formwright`   | Co-edited form answers.                                                           |
| `@inlay-ts/spline`       | Co-edited Spline whiteboards.                                                     |
| `@inlay-ts/meridian`     | Co-edited Meridian map drawings.                                                  |
| `@inlay-ts/cli`          | A CLI (`inlay`) that copies the source of a component or a binding into your app. |

## Develop

Use Node 24:

```bash
volta run --node 24.11.1 pnpm install
volta run --node 24.11.1 pnpm gate
```

[docs/gate.md](docs/gate.md) explains each step of the gate.

## Licence

MIT. See [LICENSE](LICENSE).
