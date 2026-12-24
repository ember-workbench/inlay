# 0001: Co-edited documents on records with a string rank

Status: proposed (2026-12-07). This ADR comes from Dovetail ADR 0032 (patch 0002 of the
handoff). Work item I2 moved it to Inlay on 2026-12-08.

## Context

The PRD "Co-edited Document Types" (`docs/prd/2026-12-07-co-edited-document-types/`) adds board,
outline, code, whiteboard, slides, poll, form and map documents. Each kind except code needs an
ordered collection, and the outline needs a tree. Of the three Dovetail engines, only Loro has a
movable list and a tree (`LoroMovableList`, `LoroTree`). Yjs, the reference engine, and
Automerge do not. `DocHandle.map` is on each engine
([`packages/crdt/src/engine.ts:79`](https://github.com/ember-workbench/dovetail/blob/a6fade0574707568281f2cd3d671461fdc4c5b45/packages/crdt/src/engine.ts#L79)
at Dovetail `a6fade0`). Dovetail
[ADR 0031](https://github.com/ember-workbench/dovetail/blob/a6fade0574707568281f2cd3d671461fdc4c5b45/docs/adr/0031-lattice-map-source.md)
orders the cards of a board with a number rank, and names a string rank as the alternative.

Inlay is a separate repo (`ember-workbench/inlay`). Dovetail never depends on Inlay. Inlay owns all
the document kinds and the Lattice board binding (decision G3 of [the plan](../plan.md)).

## Decisions

- A record is a JSON object with an `id`, a `rank` and an optional `parent`, in one value of a
  shared map. The key is the id. `records(map)` of `@inlay-ts/core` reads and writes them.
- `@inlay-ts/core` has no runtime dependency. It types the map structurally as `RecordMap`
  (`get`, `set`, `delete`, `entries`, `onChange`), the same shape as the Dovetail `SharedMap`,
  so records work on Yjs, Loro and Automerge.
- The rank is a string (a fractional index). `rankBetween(before, after)` gives a rank between
  two ranks. Records with the same parent sort by rank, then by id, so each peer has the same
  order when two peers pick the same rank.
- A client reads the tree with one fixed rule: a record whose parent is deleted shows under the
  root, and in a parent loop the record with the smallest id shows under the root. The rule is on
  read; no client writes a fix.
- `@inlay-ts/lattice` binds a Lattice board to records with a string rank. A row with a number
  rank sorts before the string ranks of its lane. This replaces the rank part of Dovetail ADR 0031. Dovetail keeps `boardMove`, and marks it deprecated later.
- The kind of a document is the key `kind` of the map `inlay:meta`, with the key `version`.
  `createDoc` writes them and `openDoc` checks them. Names that start with `dovetail:` are for
  Dovetail, so Inlay does not use a `dovetail:` name (decision G13 of the plan).
- Code needs character merge, so it uses plain text from the engine: the capability `code` and
  `DocHandle.text(name)` of Dovetail 2.0 (Dovetail work item D4). Yjs has it; Loro and Automerge
  throw `CapabilityError`.
- `@inlay-ts/conformance` runs the record convergence suite on the three released Dovetail
  engines.

## Alternatives

- **Native movable lists and trees.** Loro only. A spike (FW-1 of the PRD) measures them on Loro.
- **The `SharedList` of the sheets PRD.** Yjs only, and a move is a delete and an insert, so two
  concurrent moves of one item make two copies.
- **One map key for each field of a record.** The same reasons as in Dovetail ADR 0031. A spike
  (FW-2 of the PRD) counts the lost edits.
- **A number rank.** It runs out after about 50 moves to one place.
- **The records in `@dovetail-ts/crdt`, and the bindings in `@dovetail-ts/integrations`.** This
  was Dovetail ADR 0032. A separate repo releases on its own schedule, and Dovetail gets no code
  for the kinds.
- **The key `dovetail:meta`.** It needs a Dovetail ADR, because the `dovetail:` names are for
  Dovetail.

## Consequences

- Each record is one value, and the last write wins. Two people who change two fields of one
  record at the same time keep only one of the two changes.
  [ADR 0013](0013-field-writes.md) adds field writes: a field write keeps the change of one field
  when a different person moves the record or changes a different field at the same time.
- A record never disappears because of a concurrent move and delete: it shows under the root.
- Rank strings get longer with many moves to one place. The size benchmark of the PRD records it.
- `EngineCapabilities` of Dovetail gets `code`, which is a major change, in the same 2.0 release
  as `sheet`. Only the code kind (Inlay work item I7) waits for it.
- The structural `RecordMap` can drift from the Dovetail `SharedMap`. The conformance suite runs
  on the real engines, so a change of type or behavior fails there.
