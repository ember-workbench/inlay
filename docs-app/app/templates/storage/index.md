# Storage

`@inlay-ts/storage` keeps Inlay documents for a host app. A document gets an owner, folders
and versions. So a person can get the documents of a meeting back after the meeting ends.

**This is a preview.** The package is private: it is not on npm, and it is in no release. Its
API can change.

## A module of the host app

Storage is a module of Inlay. A host app adds it on its server, or in a browser. The module has
no database and no bucket of its own. The host gives a target: an object that keeps bytes at a
key. See [The targets](targets.md).

The module does not read a document. It keeps the bytes that the Dovetail engine gives
(`encodeUpdate()`), and a new handle of the same engine reads them (`applyUpdate()`). So it works
for each kind with no code for the kind: a board, a sheet, slides with their rich text, and a
meeting.

## The parts

| Part                         | What it is                                                         |
| ---------------------------- | ------------------------------------------------------------------ |
| `createStorage`              | The storage: an owner, folders, versions and a trash.              |
| `Catalog`                    | The port of the entries: files on the target, or two tables.       |
| `archiveMeeting`             | Saves a meeting and its documents into one folder.                 |
| `BlobTarget`                 | The port of a target: `put`, `get`, `delete` and `list`.           |
| `MemoryTarget`               | A target in memory, for tests, stories and samples.                |
| `@inlay-ts/storage/fs`       | A target on a folder of a disk.                                    |
| `@inlay-ts/storage/postgres` | A target on one PostgreSQL table, and the catalog on two tables.   |
| `@inlay-ts/storage/s3`       | A target on a bucket of an S3-compatible service: S3, R2 or MinIO. |

## Save and load

Make a storage on a target. Then save a document for an owner:

```ts
const storage = createStorage(new MemoryTarget())
const entry = await storage.save('acme', handle, { id: 'plan', name: 'The plan' })
```

`handle` is the Dovetail `DocHandle` of a document that `createDoc` made. The owner `acme` comes
from the auth of your app. See [Security](security.md).

To get the document back, give a new handle of the same engine:

```ts
const copy = engine.create()
await storage.load('acme', 'plan', copy)
const cards = openDoc(copy, 'board')
```

**Give a new handle.** An update merges into a document. A load into a handle that has content
gives a mix of the two documents.

## The engines

The storage runs on Yjs, Loro and Automerge. The conformance suite saves and loads each kind on
each engine that has the kind. The bytes of one engine do not load into a different engine, so
`load` refuses a handle of a different engine.

Read [The catalog](catalog.md) next.
