# The Catalog

`createStorage(target)` gives the catalog. An entry of the catalog is a document or a folder.
Each operation takes the owner first.

## The entry

| Field         | What it is                                                           |
| ------------- | -------------------------------------------------------------------- |
| `id`          | The id of the document, as your app knows it.                        |
| `name`        | The name that a person sees.                                         |
| `parent`      | The id of the folder of the entry, or `null` for the root.           |
| `type`        | `folder`, or the kind of the document.                               |
| `engine`      | The engine of the document: `yjs`, `loro` or `automerge`.            |
| `kindVersion` | The version of the data model of the kind at the save.               |
| `savedAt`     | The time of the last save, in ms.                                    |
| `deletedAt`   | The time when the entry went into the trash. Absent when it is live. |

An owner and an id have 1 to 64 characters of `a-z`, `0-9` and `-`. The storage refuses each
other value with a `StorageError` that has the code `bad-id`.

## Folders

A folder is an entry. Each entry has one parent, so the entries of an owner are a tree.

```ts
await storage.folder('acme', { id: 'q1', name: 'Quarter 1' })
await storage.save('acme', handle, { id: 'plan', name: 'The plan', parent: 'q1' })
await storage.move('acme', 'ideas', 'q1')
await storage.rename('acme', 'ideas', 'All ideas')
const entries = await storage.list('acme', 'q1')
```

- `list(owner)` gives the entries of the root. `list(owner, folder)` gives the entries of one
  folder. The order is the name, then the id.
- `folder` on a folder that exists changes nothing, and gives that folder.
- `move` refuses a parent that is not a folder of the owner. It refuses to put a folder into
  itself or into a folder below it.
- A save without `name` or `parent` keeps the name and the folder of the entry.

Two processes can move two folders at the same time. The read rule of the records applies: an
entry with a folder that is absent shows under the root, and a loop of folders opens at the
entry with the smallest id. So no entry disappears.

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

- `remove` puts an entry into the trash. `list` leaves it out, and its versions stay.
- `restore` takes it out of the trash.
- A folder in the trash keeps its entries. `list(owner, folder)` still gives them, and they show
  again in the tree when you restore the folder.
- `purge` deletes an entry, each entry below it, and their versions. **This has no undo.**

The storage does not empty the trash by itself. Call `purge` from a scheduled job when you want
a limit.

## Errors

Each refusal is a `StorageError` with a `code`:

| Code           | When                                                                  |
| -------------- | --------------------------------------------------------------------- |
| `bad-id`       | An owner or an id with a character that is not permitted.             |
| `bad-name`     | A name that is not text, is empty, or has more than 200 characters.   |
| `not-found`    | No entry, no folder or no version.                                    |
| `wrong-type`   | A folder where a document must be, or a document of a different kind. |
| `wrong-engine` | The handle is of a different engine than the stored document.         |
| `no-kind`      | The document has no kind. Make it with `createDoc`.                   |
| `loop`         | The move puts a folder into itself or into a folder below it.         |

## Limits

- `list` reads one small object for each entry of the owner. It is slow for an owner with
  thousands of entries.
- Two processes that change one entry at the same time keep one of the two changes, for example
  a rename and a move. The versions are never lost.
- The storage has no search, no share between owners and no quota.
