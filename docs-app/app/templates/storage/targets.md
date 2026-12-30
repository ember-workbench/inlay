# The Targets

A target keeps bytes at a key. It knows nothing about documents, owners or folders. The storage
is the same on each target.

```ts
interface BlobTarget {
  put(key: string, bytes: Uint8Array): Promise<void>
  get(key: string): Promise<Uint8Array | undefined>
  delete(key: string): Promise<void>
  /** The keys that start with `prefix`, in the order of the keys. */
  list(prefix: string): Promise<string[]>
}
```

| Target           | Entry                        | Where it runs      | Use it for                     |
| ---------------- | ---------------------------- | ------------------ | ------------------------------ |
| `MemoryTarget`   | `@inlay-ts/storage`          | Node and a browser | Tests, stories and samples.    |
| `fsTarget`       | `@inlay-ts/storage/fs`       | Node               | One server with a disk.        |
| `PostgresTarget` | `@inlay-ts/storage/postgres` | Node               | A host that has PostgreSQL.    |
| `s3Target`       | `@inlay-ts/storage/s3`       | Node               | A blob service: S3, R2, MinIO. |

## A folder on a disk

```ts
import { fsTarget } from '@inlay-ts/storage/fs'

const storage = createStorage(fsTarget('/var/lib/inlay'))
```

Each key is a file below the folder. The target writes a file in two steps, so a reader never
sees a part of a document. Use it on one server only: two servers do not share a disk.

## PostgreSQL

```ts
import { migrateStorage, PostgresTarget } from '@inlay-ts/storage/postgres'

await migrateStorage(pool)
const storage = createStorage(new PostgresTarget(pool))
```

- `migrateStorage` makes the table `inlay_storage_blobs` when it is absent. Run it when the host
  starts. `storageSchema` has the same statement, for a host with its own migration tool.
- The entry has no dependency on a database driver. It types the database structurally: an object
  with `query(text, params)` that gives `{ rows }`. A `pg` `Pool` and PGlite have this shape.
- A document is one `bytea` value. PostgreSQL permits 1 GB for one value, and a large value is
  slow. Use a blob service for large documents.

### The catalog in PostgreSQL

The entries can be in PostgreSQL too, with the bytes on each target. For example, the bytes are in a
bucket:

```ts
import { migrateCatalog, PostgresCatalog } from '@inlay-ts/storage/postgres'

await migrateCatalog(pool)
const storage = createStorage(s3Target({ client, bucket: 'acme-documents' }), {
  catalog: new PostgresCatalog(pool),
})
```

- `migrateCatalog` makes the tables `inlay_storage_entries` and `inlay_storage_members` when they
  are absent. Two processes can run it at the same time. `catalogSchema` has the same statements, for
  a host with its own migration tool.
- The names of the tables have no schema. To put them in your own schema, make the schema, and set
  the `search_path` of the connection, for example with `options: '-c search_path=storage'` of a
  `pg` `Pool`. Use the same `search_path` for `migrateCatalog` and for the storage.
- Each operation is one statement, so a change of many rows is atomic. The catalog needs no
  transaction, and it runs on a `Pool`.
- Make a backup of the database and of the target. The database has the names and the folders, and the
  target has the documents.

## S3, R2 and MinIO

Install `@aws-sdk/client-s3` in your app. It is an optional peer dependency of the package.

```ts
import { S3Client } from '@aws-sdk/client-s3'
import { s3Target } from '@inlay-ts/storage/s3'

const client = new S3Client({ region: 'us-east-1' })
const storage = createStorage(s3Target({ client, bucket: 'acme-documents' }))
```

- The host makes the client, with its region, its endpoint and its credentials.
- **Keep the bucket private.** A key has the owner and the id of a document, and no secret.
- The target writes only into its bucket. It needs the permissions to put, get, delete and list
  objects.
- **Look at the versioning of the bucket.** With versioning, `purge` does not delete the old bytes.
  Keep it off, or add a lifecycle rule for old versions.
- For R2 and MinIO, give the client an `endpoint`. MinIO also needs `forcePathStyle: true`.

## Your own target

Write the four methods of `BlobTarget` for your service. Then run the behaviour tests of the
package on it: `tests/target-suite.ts` in the repo has them.

- A key has parts of `a-z`, `0-9`, `-` and `.`, with `/` between the parts. Call `checkKey(key)`
  in each method, as the targets of the package do. It refuses a key that can leave your folder
  or your bucket.
- `list` gives the keys in the order of their characters.
- `get` and `put` copy the bytes: a later change of the array of the caller changes nothing.

## The keys

```
<owner>/e/<id>/meta.json             the entry, as JSON (not with `PostgresCatalog`)
<owner>/e/<id>/v/<time>-<random>.bin one version of a document
```

The owner is the first part of each key. So a rule of your service can limit a credential to
the prefix of one owner.
