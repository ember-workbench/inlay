# 0008: Short ranks and a snapshot store for large sheets

Status: proposed (2026-12-17). The owner asked on 2026-12-17 for larger sheets and for a place to
store them, with blobs at first. This ADR is a draft: nothing is built, and the plan does not
change until the owner accepts it. It changes the rank rule of [ADR 0001](0001-record-documents.md)
and the storage part of [ADR 0003](0003-demo-relay.md). It proposes an answer for G11 of
[the plan](../plan.md), for sheets.

## Context

### The store

- The demo relay is the only server that stores an Inlay document (ADR 0003). It keeps 1 MiB for
  each document, for 24 hours. `PostgresDocPersistence` counts the base64 text of the updates,
  so 1 MiB is about 768 KiB of updates.
- The relay adds one row for each update, and it never merges the rows. Dovetail has
  `DocPersistence.compact` (Dovetail ADR 0029), but that ADR says "The server does not call
  `compact`", and `LimitedDocs` of the relay does not have the method. So the limit counts each
  edit that a person made. The content of the document can be much smaller.
- A doc sync sends each stored row as one frame, because the relay does not set the
  `mergeUpdates` option of the server. A person who joins a sheet of 10,400 cells gets 10,831
  frames.
- A `DocHandle` has no transaction, so a sheet writes one update for each cell (ADR 0005).
- The size limit of a document is open: G11 of the plan waits for the report of I15, and I15 is
  not built. G10 of the master plan asks about an import limit of 20 MB and 200,000 cells.

### The ranks

- `rankBetween(before, null)` gives the midpoint of `before` and 1. So each row at the end has a
  longer rank than the row before it: one more character for each 5 rows.
- `midpoint` calls itself one time for each character of a rank.
- `Records.put` reads and sorts all the records of the parent for each record that it adds.
- `writeSheetOps` adds the rows of `addSheet`, `insertRows` and `insertCols` one by one.

### Measurements

These numbers are from 2026-12-17: the released code at `64de9ab`, the Yjs engine
(`@dovetail-ts/crdt-yjs` 2.3.1), Node 22, a sheet of 26 columns with one number in each cell and
ids as `r1` and `c1`. The script is not in the repo. The benchmarks of I15 and I22 replace these
numbers.

| Sheet      | Cells   | Updates | The store counts (the limit is 1 MiB) | One snapshot |
| ---------- | ------- | ------- | ------------------------------------- | ------------ |
| 400 × 26   | 10,400  | 10,831  | 0.86 MiB                              | 0.53 MiB     |
| 1,000 × 26 | 26,000  | 27,031  | 2.24 MiB, refused after 9,713 cells   | 1.38 MiB     |
| 2,000 × 26 | 52,000  | 54,031  | 4.75 MiB, refused                     | 2.97 MiB     |
| 4,000 × 26 | 104,000 | 108,031 | 10.55 MiB, refused                    | 6.74 MiB     |

- The store counts 76 to 80 bytes for a cell with a number, 89 bytes for a text of 11 characters
  and 97 bytes for a short formula. Ids of 9 characters add 20 bytes. A snapshot has 52 to 56
  bytes for a cell with a number.
- 5,200 cells that a person writes 3 times count as 0.98 MiB. Their snapshot has 0.35 MiB.
- The rank of row 1,000 has 200 characters, and the rank of row 10,000 has 2,000 characters. The
  ranks of 10,000 rows have 9.54 MiB together. The rows and columns of an empty sheet of 4,000 ×
  26 count as 2.64 MiB, which is more than the limit.
- `rankBetween` stops with a `RangeError` (the stack is full) at a rank of 7,856 characters,
  which is about row 39,000.
- `addSheet` takes 0.4 s for 1,000 rows. With the shorter ranks of this ADR, it takes 4.3 s for
  4,000 rows and 34.6 s for 10,000 rows, because of `Records.put`.
- At the limit of 150 frames each second, the 270,031 updates of a sheet of 260,000 cells take
  30 minutes to send.

## Decisions

### Ranks

A prototype of these rules passed each check below on 2026-12-17.

- **The format does not change.** A rank is base 62 digits with no `0` at the end, and the order
  is the string order. Each released rank stays valid. A released client and a new client can
  edit one document. `KIND_VERSION` stays 1.
- **Between two ranks: the midpoint, as today.** `midpoint` becomes a loop, so a long rank cannot
  fill the stack. The loop gave the same rank as the released code for 199,876 random pairs.
- **At the end: a step.** Without `after`, the new rank is the next value of a counter. The
  midpoint is only for a place between two ranks. Block `k` is `k` times `z`, then a counter of
  `k + 1` digits. The first digit of the counter is not `z`. A value that ends with `0` is not
  used. After the last value of block `k` comes the first value of block `k + 1`. Examples: after
  `V` comes `W`, after `y` comes `z01`, and after `zyz` comes `zz001`.
- **At the start: the mirror.** Without `before`, block `k` is `k` times `0`, then a counter of
  `k + 1` digits that counts down. The first digit of the counter is not `0`. Examples: before
  `1` comes `0zz`, and before `011` comes `00zzz`.
- **Many ranks in one call.** `ranksBetween(before, after, count)` of `@inlay-ts/core` gives
  `count` ranks in order. At an end it uses the steps. Between two ranks it halves the range for
  each level, so the ranks stay short.
- **Many records in one call.** `Records.putMany(records, place)` reads the records of the
  parent one time, and takes the ranks from `ranksBetween`. `writeSheetOps` uses it for
  `addSheet`, `insertRows` and `insertCols`. This removes the time of 34.6 s for 10,000 rows.
- **No change of the ranks that a document has.** A document keeps its ranks. Only new ranks use
  the new rules.

| Case                                    | Released         | This ADR     |
| --------------------------------------- | ---------------- | ------------ |
| Rank of row 1,000 at the end            | 200 characters   | 3 characters |
| Rank of row 10,000 at the end           | 2,000 characters | 5 characters |
| Rank of row 1,000,000 at the end        | `RangeError`     | 7 characters |
| 10,000 rows between two rows, in order  | 2,001 characters | 4 characters |
| 60,000 random inserts (half at the end) | not measured     | 7 characters |
| Rows and columns of 4,000 × 26          | 2.64 MiB         | 0.61 MiB     |
| Snapshot of 4,000 × 26 (104,000 cells)  | 6.74 MiB         | 5.22 MiB     |
| Snapshot of 10,000 × 26 (260,000 cells) | not measured     | 13.10 MiB    |

### The store

- **A stored document is one snapshot and a tail.** The snapshot is one merged update: a blob.
  The tail is the updates that came after it. The limit counts the snapshot and the tail, so it
  counts the content and the last edits.
- **Step 1: the snapshot is a row in Postgres.** `PostgresDocPersistence.compact` puts the merged
  update in one row of `dovetail_doc_updates`, and corrects the size (Dovetail ADR 0029). No new
  table, no new service and no new secret. On a sheet of 26,000 cells, one compaction changed
  27,031 rows into 1 row, the count went from 2.24 MiB to 1.84 MiB, and a new document that
  loaded the row had the same sheet.
- **The merge loads the updates into a document of the engine.** It makes a Yjs document, applies
  each update and takes `snapshot()`. It does not use `Y.mergeUpdates`. For 27,031 updates the
  compaction took 0.6 s with the document, and 15.3 s with `Y.mergeUpdates`. The document also
  drops the content of the values that a person replaced: after 4,096 more edits the count was
  1.90 MiB with the document, and 1.97 MiB with `Y.mergeUpdates`. For 270,031 updates the merge
  took 1.4 s.
- **Yjs only.** The relay compacts a document only when each of its updates loads into a Yjs
  document. When one update gives an error, the merge throws, `compact` keeps the rows, and the
  relay does not try that document again while it has it in memory. Such a document stays a log
  under the limit, as today. In a test, a Yjs document refused each of 211 updates of a Loro
  sheet and each of 20,000 random byte strings.
- **When the relay compacts.** `LimitedDocs` gets `compact`, and the relay calls it in three
  cases:
  - the tail of a document has 4,096 updates or 1 MiB on this instance. The append does not wait
    for the compaction;
  - the store refuses an append because the document is too large. The relay compacts, and then
    it tries the append one more time;
  - the last member of a room leaves this instance.
- **Two compactions at one time.** One instance runs one compaction of a document at a time. Two
  instances can compact one document: the second one changes nothing (Dovetail ADR 0029). A tail
  of 4,096 edits has 0.23 MiB, and its compaction into a snapshot of 1.4 MiB took 0.3 s.
- **The limit of a document is 16 MiB**, as the store counts it. This is the default of Dovetail,
  and it is 12 MiB of snapshot and tail. With the ranks of this ADR, the snapshot of 199,992
  cells with a number counts as 13.4 MiB, and the snapshot of 260,000 cells counts as 17.5 MiB.
  So the limit agrees with the 200,000 cells of G10. A note, a format and a style are each one
  more key for a cell, so a sheet with styles has fewer cells. This is the proposed answer for
  G11, until I15 measures the kinds.
- **A total limit.** The relay refuses an append that makes a document larger when the sum of
  `dovetail_docs.bytes` is more than a budget. Each instance reads the sum one time each minute
  at most. Today 10,000 rooms of 16 documents can ask for 156 GiB each day, and only the plan of
  the database stops them. With 16 MiB the number is 16 times as large.
- **What does not change.** The room name, the 24 hours, the purge, 16 documents for each room,
  256 KiB for each frame, and 150 frames each second.
- **The relay now loads documents.** ADR 0003 says that the relay does not read the documents.
  With this ADR the relay loads the updates into a Yjs document to merge them. It does not read
  the maps.

### Step 2: an object store, later

Step 2 starts when one of these is true: a document must be larger than a Postgres row can hold
well, the database is near its budget, or a host keeps documents for more than 24 hours. It needs
its own ADR. This is the design that it starts from:

- A `BlobStore` has `put(key, bytes)`, `get(key)` and `delete(key)`. A key is never written two
  times.
- A table has one row for each document: the key of its snapshot and its size.
- A compaction writes the new snapshot at a new key. Then one statement changes the key in the
  table and deletes the merged rows, only when no other instance changed them. The purge deletes
  the snapshots that no row names.
- The store uses the S3 protocol, because the relay runs on Vercel, and a branch
  (`feat/joe/relay-node-server`) also runs it on Railway.
- The store implements `DocPersistence`, so the server and the limits of step 1 do not change.

### Not in this ADR

- **Kept documents.** A document that stays for more than 24 hours needs users and an owner for
  each document. The relay has none (ADR 0003).
- **One update for each cell.** An import of 200,000 cells sends 200,000 frames, which is 22
  minutes at 150 frames each second. One update for many cells needs a transaction on
  `DocHandle`, or a `DocSession` that sends the updates of one task together. This is Dovetail
  work. Until then the store can hold a sheet that a person cannot import.
- **Smaller records.** In a snapshot, a row has 109 bytes and a cell with a number has 49 bytes.
  The id of a row is in its key and two times in its value.
- **Loro and Automerge.** The relay does not compact them in step 1.

## Alternatives

- **Only a larger `maxDocBytes`.** The limit still counts each edit, a join still gets one frame
  for each edit, and the rows of a document never become fewer.
- **`Y.mergeUpdates` as the merge.** It is 26 times slower for 27,031 updates, and it keeps the
  content of the replaced values.
- **The `mergeUpdates` option of the server.** The server then merges all the rows at each join.
  The store does not become smaller.
- **An object store now (Vercel Blob, S3 or R2).** It needs a new service, a new secret and a new
  dependency or a signed request by hand. A document of 16 MiB fits in a Postgres row. The relay
  can also move to a different host. So it is step 2.
- **A rank with a whole part, as the `fractional-indexing` package.** It is a different format.
  An old rank and a new rank then have no order between them, so each document needs a new
  version and a change of all its ranks.
- **New ranks for all the records of a parent.** It writes each record. A record is one value,
  and the last write wins, so an edit of a record at the same time can be lost.
- **A list of the engine for the rows.** ADR 0001 refused it: the `SharedList` is on Yjs only,
  and two moves of one item at the same time make two copies.

## Consequences

- A demo sheet can have about 200,000 cells with plain values. Today it can have about 10,000.
- The rank of row 1,000,000 at the end has 7 characters, and no number of rows fills the stack.
  A row has 109 bytes in a snapshot. With the released ranks, a row of a sheet of 2,100 rows has
  327 bytes.
- A join gets one frame for the snapshot and one frame for each update of the tail: 4,097 frames
  at most, when the compaction keeps up.
- The relay uses more processor time and more memory: a compaction loads the full document.
- The relay needs the dependency `@dovetail-ts/crdt-yjs`. It is in the lockfile for `docs-app`,
  but a new dependency of `relay` changes the lockfile, so the owner must approve it.
- A document that has long ranks keeps them. After a released rank of 200 characters, the next
  rank at the end has 401 characters, and the ranks after it stay at that length. A demo room
  lasts 24 hours, so no old document stays.
- A released client still makes long ranks at the end. A new client reads them with no error.
- Not tested: one frame of 16 MiB through `@dovetail-ts/transport-ws`, through Vercel and through
  Railway. The store work must test this first. If a host refuses the frame, this ADR needs a
  change.
- Not tested: the time that Lattice and IronCalc need for a sheet of 200,000 cells. I22 measures
  it.

## Open decisions for the owner

| #   | Decision                               | Proposal of this ADR                                                           |
| --- | -------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | Where the snapshot is                  | A Postgres row now (step 1). An object store when a trigger of step 2 comes.   |
| 2   | Documents that stay for more than 24 h | Not now. First decide which host has the users and the owner of each document. |
| 3   | The limit of a document                | 16 MiB as the store counts it, which is about 200,000 cells with plain values. |
| 4   | The total budget of the relay          | The owner sets it from the plan of the database.                               |
| 5   | `@dovetail-ts/crdt-yjs` in `relay`     | Approve it. Step 1 cannot merge without a Yjs document.                        |
| 6   | One update for many cells (Dovetail)   | A Dovetail work item before I21 (the XLSX import), because of the 22 minutes.  |

## Work items, when the owner accepts

The plan has the work items I0 to I23 and the decisions up to G18. This ADR adds these, and the
owner gives the numbers:

- **Ranks.** `rankBetween` with the steps and the loop, `ranksBetween` and `Records.putMany` in
  `@inlay-ts/core`; `writeSheetOps` uses `putMany`. Property tests with `fast-check` (order, valid
  ranks, the same midpoint as the released code), and the cases above in the conformance suite on
  each engine.
- **Store.** `compact` in `LimitedDocs`, the three cases, the limit of 16 MiB, the total budget,
  and the test of a frame of 16 MiB. The tests run on PGlite, as the other relay tests.
- **Plan.** G11 gets the answer for sheets, and the open decisions above become rows of section 4.
  ADR 0001 and ADR 0003 each get a line that names this ADR.
