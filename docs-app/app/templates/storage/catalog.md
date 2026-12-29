# The Catalog

`createStorage(target)` gives the storage, and the catalog of the storage has the entries. An
entry is a document or a folder. Each operation takes the owner first.

## The entry

| Field         | What it is                                                           |
| ------------- | -------------------------------------------------------------------- |
| `id`          | The id of the document, as your app knows it.                        |
| `name`        | The name that a person sees.                                         |
| `type`        | `folder`, or the kind of the document.                               |
| `parent`      | A folder only: the id of its parent folder, or `null` for the root.  |
| `folders`     | A document only: the ids of its folders. It can be empty.            |
| `engine`      | The engine of the document: `yjs`, `loro` or `automerge`.            |
| `kindVersion` | The version of the data model of the kind at the save.               |
| `savedAt`     | The time of the last save, in ms.                                    |
| `deletedAt`   | The time when the entry went into the trash. Absent when it is live. |

An owner and an id have 1 to 64 characters of `a-z`, `0-9` and `-`. The storage refuses each
other value with a `StorageError` that has the code `bad-id`.

## Folders

A folder is an entry. It has one parent folder, or it is in the root. A document can be in many
folders, and it can be in no folder.

```ts
await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
await storage.save('acme', handle, { id: 'plan', name: 'The plan', folders: ['q1'] })
await storage.addToFolder('acme', 'ideas', 'q1')
await storage.rename('acme', 'ideas', 'All ideas')
const entries = await storage.list('acme', 'q1')
```

- `list(owner, folder)` gives the documents and the folders in one folder. The order is the name,
  then the id.
- `list(owner)` gives the folders of the root. The root has no documents: see the next section.
- `folder` on a folder that exists changes nothing, and gives that folder.
- `move` puts a folder into a different folder, or into the root with `null`. It refuses to put a
  folder into itself or into a folder below it.

## A document in many folders

```ts
await storage.addToFolder('acme', 'plan', 'legal')
const folders = await storage.foldersOf('acme', 'plan')

await storage.removeFromFolder('acme', 'plan', 'q1')
await storage.removeFromFolder('acme', 'plan', 'legal')
const loose = await storage.unfiled('acme')
```

- `addToFolder` adds one folder. The document stays in its other folders.
- `removeFromFolder` takes the document out of one folder. **The document stays**, also when it
  leaves its last folder.
- `unfiled` gives the live documents that are in no live folder. Show them in your app, for
  example as "Not in a folder", because `list` does not give them.
- `foldersOf` gives the live folders of a document.
- A save with `folders` adds the document to them. It never takes a document out of a folder. A save
  without `name` or `folders` keeps the name and the folders of the entry.
- To move a document, call `addToFolder` for the new folder, then `removeFromFolder` for the old
  one. In this order, the document is always in a folder.

## Each entry shows

Two processes can move two folders at the same time, and a parent can go into the trash. These
rules make sure that no live entry disappears:

- A folder shows in the root when its parent is absent or in the trash.
- A loop of folders opens at the folder with the smallest id, which shows in the root.
- A document shows in `unfiled` when each of its folders is absent or in the trash.

## Versions

Each save writes a new version. A save never changes an old version.

```ts
const versions = await storage.versions('acme', 'plan')
const old = engine.create()
await storage.load('acme', 'plan', old, versions[0].at)
```

- `load` without a time gives the newest version. With a time, it gives the newest version at
  that time or before.
- A document keeps its last 20 versions. `createStorage(target, { keep: 50 })` changes the
  number.
- A new version is always newer than each version that exists. When the clock of a process is
  behind, its version gets the time of the newest version plus 1 ms.
- The time of a version is from the clock of the process that saves. `createStorage(target, {
clock })` gives a different clock, for a test.
- A version is the full state of the document.

## The trash

```ts
await storage.remove('acme', 'plan')
const trash = await storage.trash('acme')
await storage.restore('acme', 'plan')
```

| Operation | On a document                                           | On a folder                                                                                          |
| --------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `remove`  | It goes into the trash. Its versions stay.              | It goes into the trash. Its documents stay live. `unfiled` gives each one with no other live folder. |
| `restore` | It is live again, in its folders.                       | It is live again, with its documents and its folders.                                                |
| `purge`   | Deletes the document and all its versions. **No undo.** | Deletes only the folder. Its documents stay, with their versions. The folders in it go to the root.  |

To delete a folder never deletes a document:

```ts
await storage.remove('acme', 'q1')
const loose = await storage.unfiled('acme')
await storage.restore('acme', 'q1')
```

`list(owner, folder)` of a folder in the trash gives the documents that a restore brings back.

The storage does not empty the trash by itself. Call `purge` from a scheduled job when you want
a limit.

## Where the entries are

The bytes of a document are on the target. The entries are in a catalog, and there are two:

| Catalog           | Entry                        | A list of one folder                              |
| ----------------- | ---------------------------- | ------------------------------------------------- |
| `blobCatalog`     | `@inlay-ts/storage`          | Reads one small file for each entry of the owner. |
| `PostgresCatalog` | `@inlay-ts/storage/postgres` | One query.                                        |

`createStorage(target)` keeps the entries as files on the target, with `blobCatalog`. An owner with
thousands of entries needs the tables:

```ts
import { migrateCatalog, PostgresCatalog } from '@inlay-ts/storage/postgres'

await migrateCatalog(pool)
const storage = createStorage(target, { catalog: new PostgresCatalog(pool) })
```

See [The targets](targets.md) for the tables. You can also write your own catalog: the port is
the interface `Catalog`, and `tests/catalog-suite.ts` in the repo has its behaviour tests.

**A change from the files to the tables does not copy the entries.** A new catalog is empty. The
versions stay on the target, but the storage does not show the documents until the catalog has
their entries.

## Data from before the many folders

An old `meta.json` of a document has one `parent`, and no `folders`. It loads with no migration
step: the parent is the one folder of the document. A document that was in the root is now in
`unfiled`.

**During a deploy, do not purge a folder until each process has the new version.** A `purge` of a
folder by the old version deletes each document that is in that folder only.

## Errors

Each refusal is a `StorageError` with a `code`:

| Code           | When                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `bad-id`       | An owner or an id with a character that is not permitted.                                                |
| `bad-name`     | A name that is not text, is empty, or has more than 200 characters.                                      |
| `not-found`    | No entry, no folder or no version.                                                                       |
| `wrong-type`   | A folder where a document must be, a document where a folder must be, or a document of a different kind. |
| `wrong-engine` | The handle is of a different engine than the stored document.                                            |
| `no-kind`      | The document has no kind. Make it with `createDoc`.                                                      |
| `loop`         | The move puts a folder into itself or into a folder below it.                                            |

## Limits

- With `blobCatalog`, `list` reads one small file for each entry of the owner. It is slow for an
  owner with thousands of entries.
- With `blobCatalog`, two processes that change one entry at the same time keep one of the two
  changes, for example a rename and a new folder. `PostgresCatalog` keeps both. The versions are
  never lost.
- The storage has no search, no share between owners and no quota.
