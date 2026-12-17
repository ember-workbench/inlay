# @inlay-ts/storage

Storage for Inlay documents. A document gets an owner, a folder and versions, on a target that
the host app gives: memory, a folder on a disk, a PostgreSQL table, or a bucket of S3, R2 or
MinIO. `archiveMeeting` saves a meeting and its documents into one folder, so a person can get
them back after the meeting ends.

This is the first version. It is private: it is not on npm. The decisions are in
[ADR 0008](../../docs/adr/0008-storage-module.md).

## What exists

- `createStorage(target)`: the catalog. `save`, `load`, `entry`, `list`, `trash`, `versions`,
  `folder`, `move`, `rename`, `remove`, `restore` and `purge`.
- `archiveMeeting`: one folder with a meeting document and each document of the meeting.
- `BlobTarget`: the port of a target. `MemoryTarget` is a target in memory.
- `@inlay-ts/storage/fs`: `fsTarget(dir)`, a target on a folder of a disk.
- `@inlay-ts/storage/postgres`: `PostgresTarget` and `migrateStorage`, a target on one table.
- `@inlay-ts/storage/s3`: `s3Target({ client, bucket })`, a target on a bucket. The host
  installs `@aws-sdk/client-s3`, an optional peer dependency.

## Use

```ts
import { createStorage, MemoryTarget } from '@inlay-ts/storage'

const storage = createStorage(new MemoryTarget())
await storage.save('acme', handle, { id: 'plan', name: 'The plan' })

const copy = engine.create()
await storage.load('acme', 'plan', copy)
```

`handle` is a Dovetail `DocHandle` of a document that `createDoc` of `@inlay-ts/core` made. The
owner (`acme`) comes from the auth of the host, never from a document.

## What does not exist yet

- The server hook of the relay, and a list of archived meetings on the meet page. They wait for
  the auth of the meeting server (WI-B3), because the meet page has no owner that a server can
  trust.
- Search, a share between owners, a quota and encryption.
- An index for an owner with thousands of entries.

## Tests

`pnpm test` runs the behaviour suite of the targets on memory, on a disk, on PGlite and on an S3
client in memory, and the tests of the catalog. `pnpm conformance` saves and loads each kind on
Yjs, Loro and Automerge.

The tests do not run on a PostgreSQL server or on a real bucket.
