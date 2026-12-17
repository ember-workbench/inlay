# Introduction

Inlay is the Ember Workbench tool for co-edited documents. Each kind of document is a set of
records with a string rank: a board, an outline, code, a whiteboard, slides, a poll, a form, a
map and a sheet. Inlay syncs the records through a Dovetail CRDT engine: Yjs, Loro or Automerge.

Version 0.1.0 of each package is on npm. The plan is in
[`docs/plan.md`](https://github.com/ember-workbench/inlay/blob/main/docs/plan.md).

## The parts

| Part                     | What it is                                                                                     | Work item |
| ------------------------ | ---------------------------------------------------------------------------------------------- | --------- |
| `@inlay-ts/core`         | Records, the string rank, the tree read rule and the kinds.                                    | I3, I4    |
| `@inlay-ts/conformance`  | The record convergence suite, on each Dovetail CRDT engine.                                    | I3        |
| `@inlay-ts/ember`        | The outline, poll, slides and presence components, on Joinery.                                 | I4–I9     |
| `@inlay-ts/test-support` | `InlayHarness` and the harnesses of the components.                                            | Ready     |
| `@inlay-ts/lattice`      | The Lattice board on records.                                                                  | I5        |
| `@inlay-ts/codemirror`   | Co-edited code in CodeMirror.                                                                  | I7        |
| `@inlay-ts/formwright`   | Co-edited form answers.                                                                        | I10       |
| `@inlay-ts/spline`       | Co-edited Spline whiteboards.                                                                  | I11       |
| `@inlay-ts/meridian`     | Co-edited Meridian map drawings.                                                               | I12       |
| `@inlay-ts/cli`          | The `inlay` CLI. It copies a component or a binding into your app: [Copy the source](copy.md). | None      |
| `@inlay-ts/booking`      | [Booking pages](../booking/index.md) for a host app. A preview, not on npm.                    | WI-B6     |
| `@inlay-ts/storage`      | [Storage](../storage/index.md) for the documents: an owner, folders and versions. A preview.   | ADR 0008  |
