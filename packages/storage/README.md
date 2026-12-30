# @inlay-ts/storage

Storage for Inlay documents. A document gets an owner, folders and versions, on a target that
the host app gives: memory, a folder on a disk, a PostgreSQL table, or a bucket of S3, R2 or
MinIO. `archiveMeeting` saves a meeting and its documents into one folder, so a person can get
them back after the meeting ends.

This is the first version. The decisions are in [ADR 0008](../../docs/adr/0008-storage-module.md),
[ADR 0009](../../docs/adr/0009-drive.md) and
[ADR 0021](../../docs/adr/0021-storage-catalog.md).

## What exists

- `createStorage(target, { catalog })`: the storage. `save`, `load`, `entry`, `list`, `unfiled`,
  `foldersOf`, `trash`, `versions`, `folder`, `addToFolder`, `removeFromFolder`, `move`, `rename`,
  `remove`, `restore` and `purge`. A document can be in many folders. To delete a folder keeps its
  documents.
- `Catalog`: the port of the entries. `blobCatalog(target)` keeps them as files on the target, and
  it is the default.
- `archiveMeeting`: one folder with a meeting document and each document of the meeting.
- `driveOf(storage, owner, live)`: the storage of one owner, for a screen. `live` is the port of the
  live documents, which the host keeps.
- `@inlay-ts/storage/http`: `createDriveHandler`, a `Drive` over HTTP on the Fetch API, and
  `createDriveClient`, the same `Drive` in a browser.
- `BlobTarget`: the port of a target. `MemoryTarget` is a target in memory.
- `@inlay-ts/storage/fs`: `fsTarget(dir)`, a target on a folder of a disk.
- `@inlay-ts/storage/postgres`: `PostgresTarget` and `migrateStorage`, a target on one table.
  `PostgresCatalog` and `migrateCatalog`, the catalog on two tables. The names of the tables have no
  schema: the `search_path` of the connection gives it.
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

## Over HTTP

```ts
import { createDriveHandler } from '@inlay-ts/storage/http'

const handle = createDriveHandler({
  basePath: '/api/drive',
  drive: async (request, { write }) => {
    const user = await signedIn(request)
    if (!user) return new Response(null, { status: 401 })
    if (write && !user.editor) return new Response(null, { status: 403 })
    return driveOf(storage, user.team, live)
  },
})
```

The host must check the person in `drive`. The handler never reads an owner from the request, sets
no CORS header, and takes only `application/json` for a body. A `PUT` or a `DELETE` has no body, so
also refuse a request with a cookie from a different origin. Add a rate limit before the routes are
public.

## What does not exist yet

- A restore of an old version into a live document.

- The server hook of the relay, and a list of archived meetings on the meet page. They wait for
  the auth of the meeting server (WI-B3), because the meet page has no owner that a server can
  trust.
- Search, a share between owners, a quota and encryption.
- A copy of the entries from the files to the tables. A new `PostgresCatalog` is empty.

## Tests

`pnpm test` runs the behaviour suite of the targets on memory, on a disk, on PGlite and on an S3
client in memory. It runs the behaviour suite of the catalogs on files in memory, on files on a disk
and on PGlite. `tests/keep.test.ts` looks for a lost document or a lost version. `pnpm conformance`
saves and loads each kind on Yjs, Loro and Automerge.

The tests do not run on a PostgreSQL server or on a real bucket.
