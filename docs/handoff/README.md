# Handoff: start here

Date: 2026-12-07. Owner: Joe Gaudet. This folder has what an agent needs to start work on
Inlay. [The plan](../plan.md) has the work items I0–I15 and the open decisions.

## The files

| File                                                                                                           | What it is                                                                         |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [../plan.md](../plan.md)                                                                                       | The Inlay plan: decisions, packages, work items, milestones and risks              |
| [../prd/2026-12-07-co-edited-document-types/index.html](../prd/2026-12-07-co-edited-document-types/index.html) | The PRD "Co-edited Document Types", built with the Inlay livery                    |
| [MASTER-PLAN.md](MASTER-PLAN.md)                                                                               | The plan for all the work: Dovetail D1–D19, Inlay I1–I15, upstream U1–U4           |
| [HANDOFF.md](HANDOFF.md)                                                                                       | The notes of the session that wrote patches 0001–0004                              |
| [PATCH-PLAN.md](PATCH-PLAN.md)                                                                                 | The patch plan of that session, with the facts that it found                       |
| [dovetail-adr-0032-record-documents.md](dovetail-adr-0032-record-documents.md)                                 | Dovetail ADR 0032. I2 makes it Inlay ADR 0001.                                     |
| [patches/](patches/)                                                                                           | Patches 0001–0004 for Dovetail. 0004 has the records code and tests that I3 moves. |

The same patches are commits on the Dovetail branch `feat/joe/dovetail-2-plans`. That branch
also has the Co-edited Sheets PRD and `docs/dovetail-2/README.md`.

## The state on 2026-12-07

- I1 (the scaffold) is on `main`. The gate passes on Node 24.11.1.
- Decisions G1, G3 and G5 are made (see [the plan](../plan.md)).
- The PRD is copied here and built with `skillsaw prd build`. `prd check` fails only on the
  citations of Dovetail paths (`packages/crdt/src/engine.ts:62` and others). I2 changes them to
  links to `ember-workbench/dovetail` at a fixed commit.

## The next work items

Do them in this order. Each one is a pull request. Write the test first.

1. **I2.** Make ADR 0001 from Dovetail ADR 0032. In the PRD, change the citations to cross-repo
   links, change DEC-5 to "a separate repo", and add a changelog row for the move. Run
   `npx @skillsaw/cli prd build` and `prd check` until the exit code is 0.
2. **I3.** Move `rank.ts` and `records.ts` from patch 0004 into `@inlay-ts/core`, on a
   structural `RecordMap`. Write `pipe`, `sync` and `REMOTE` again in `@inlay-ts/conformance`,
   on the public `DocHandle` API. Move the record tests there, run them on Yjs, Loro and
   Automerge, and use `fast-check`. Remove `passWithNoTests` from
   `packages/conformance/vitest.config.ts`.
3. **I4**, then I5, I6, I8, I9 and I10, as the plan says.

I0 is in the Dovetail repo: release patch 0003 with a seeded map-only replay of a failing
records run as its regression test.

## Do not do these without the maintainer

- Push to `main`, merge, tag or publish.
- Decide G14 (the first release). G13 is decided: the meta key is `inlay:meta`.
- Add a dependency that the plan does not list as approved.
- Change the Workbench site (`joegaudet.github.io`). The sites are being reorganized.
