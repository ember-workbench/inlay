# 0021: A catalog port, and many folders for a document

Status: proposed (2026-12-29). The owner asked for the build on 2026-12-29, and made the four
decisions in the section "Context". This ADR changes three rules of
[ADR 0008](0008-storage-module.md). The section "What changes in ADR 0008" names them.

## Context

`@inlay-ts/storage` keeps each entry as a `meta.json` file on the `BlobTarget`. This has two
limits for a host app with a list of folders, meetings and documents:

- A list of one folder reads the `meta.json` of each entry of the owner.
- An entry has one `parent`, so a document is in one folder.

The owner decided:

1. A document can be in many folders. A folder has one parent folder.
2. A document that leaves its last folder stays. It shows in "Not in a folder".
3. To delete a folder keeps its documents. A document that was only in that folder goes to "Not
   in a folder". Nothing deletes bytes with no explicit request for that document.
4. The catalog has a port. The files of today are one adapter, and PostgreSQL is the second. The
   bytes stay on the `BlobTarget`.

## Decisions

### The port

- **`Catalog` is the port.** It keeps the entries of the owners: the names, the folders and the
  trash. It never gets the bytes of a document. Each operation takes the owner first.

  ```ts
  interface Catalog {
    entry(owner: string, id: string): Promise<Entry | undefined>
    list(owner: string, folder: string | null): Promise<Entry[]>
    unfiled(owner: string): Promise<DocumentEntry[]>
    folders(owner: string): Promise<FolderEntry[]>
    foldersOf(owner: string, id: string): Promise<FolderEntry[]>
    trash(owner: string): Promise<Entry[]>
    save(owner: string, document: SavedDocument): Promise<DocumentEntry | undefined>
    folder(owner: string, folder: NewFolder): Promise<Entry>
    rename(owner: string, id: string, name: string): Promise<Entry | undefined>
    move(owner: string, id: string, parent: string | null): Promise<FolderEntry | undefined>
    addToFolder(owner: string, id: string, folder: string): Promise<DocumentEntry | undefined>
    removeFromFolder(owner: string, id: string, folder: string): Promise<DocumentEntry | undefined>
    remove(owner: string, id: string, at: number): Promise<Entry | undefined>
    restore(owner: string, id: string): Promise<Entry | undefined>
    purge(owner: string, id: string): Promise<void>
  }
  ```

- **The port has operations, not `get` and `put` of an entry.** With `get` and `put`, two
  processes that change one entry lose one of the changes. With an operation, PostgreSQL changes
  only the columns of that operation, in one statement.
- **`createStorage` keeps the rules.** It checks the owner, the ids and the names, it refuses a
  loop of folders, it sorts the lists, and it writes and deletes the versions on the target. So
  each adapter has only the reads and the writes of the entries.
- **Two adapters.**

  | Adapter                                            | Where the entries are          | Use it for                   |
  | -------------------------------------------------- | ------------------------------ | ---------------------------- |
  | `blobCatalog(target)`, in `@inlay-ts/storage`      | A `meta.json` file on a target | Tests, one server, the relay |
  | `PostgresCatalog`, in `@inlay-ts/storage/postgres` | Two tables                     | An owner with many entries   |

  `createStorage(target)` uses `blobCatalog(target)`, as before.
  `createStorage(target, { catalog: new PostgresCatalog(pool) })` uses the tables.

- **One behaviour suite.** `tests/catalog-suite.ts` runs on each adapter, as `target-suite.ts`
  runs on each target.

### The data model

- **An entry is a folder or a document.** The type `Entry` is a union:

  ```ts
  interface FolderEntry {
    id: string
    name: string
    type: 'folder'
    parent: string | null
    deletedAt?: number
  }
  interface DocumentEntry {
    id: string
    name: string
    type: Kind
    folders: string[]
    engine?: string
    kindVersion?: number
    savedAt?: number
    deletedAt?: number
  }
  ```

  Only a folder has a `parent`. Only a document has `folders`: the ids of its folders, in the
  order of the ids. A folder in the trash is also in `folders`, because a restore brings it back.

- **The root has folders only.** `list(owner)` gives the folders with no parent. A document with
  no folder is in `unfiled(owner)`, and not in the root. So each document shows in one kind of
  place only.
- **The read rule.** The rule of [ADR 0001](0001-record-documents.md) stays, and now it also
  applies to a folder in the trash:
  - A folder shows under the root when its parent is absent or in the trash.
  - In a loop of folders, the folder with the smallest id shows under the root.
  - A document is "not in a folder" when none of its folders is live.

  So each live entry always shows in one place or more. No state of the folders hides a document.

### The operations

```ts
storage.save(owner, handle, { id, name, folders }) // `folders` adds, and never takes out
storage.list(owner, folder) // the documents and the folders in one folder
storage.unfiled(owner) // the live documents that are in no live folder
storage.foldersOf(owner, id) // the live folders of a document
storage.addToFolder(owner, id, folder)
storage.removeFromFolder(owner, id, folder)
storage.move(owner, id, parent) // folders only
```

- **`save` takes `folders`, not `parent`.** The document goes into each of them, and it stays in
  the folders that it has. Only `removeFromFolder` takes a document out of a folder. So a save
  never undoes the work of a different person.
- **`move` is for a folder.** For a document it gives `wrong-type`. To move a document from one
  folder to a different one, call `addToFolder`, then `removeFromFolder`.
- **`addToFolder` and `removeFromFolder` can run again.** A document that is in the folder stays
  there one time. To take a document out of a folder that it is not in changes nothing.
- **`archiveMeeting` does not change.** The folder of the meeting has a parent. A new document
  goes into that folder. An entry that exists keeps its name and its folders.

### Delete a folder

| Operation | On a folder                                                                                                                     | On a document                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `remove`  | Puts only that folder into the trash. Its documents stay live. A document with no other live folder shows in `unfiled`.         | Puts the document into the trash. It keeps its versions and its folders. |
| `restore` | Takes the folder out of the trash. Its documents and its folders show in it again.                                              | Takes the document out of the trash. It shows in its folders again.      |
| `purge`   | Deletes only that folder. Its documents stay, with all their versions. The folders in it go to the root. No version is deleted. | Deletes the document, all its versions, and its place in each folder.    |

- **A folder in the trash changes no other row.** The read rule moves the documents to `unfiled`,
  so `restore` can bring each one back.
- **`list` of a folder in the trash gives its documents**, so an app can show what a restore
  brings back.
- **A folder in a deleted folder shows under the root.** It keeps its documents. So a delete of
  one folder never breaks the order of the folders in it.
- **A new folder with the id of a purged folder is empty.**

### The files

- **`meta.json` of a document has `folders`.** It is one file, so a change of the folders of a
  document is one write.
- **Old data loads with no migration step.** A `meta.json` of a document with a `parent` and no
  `folders` gives `folders: [parent]`, or `[]` for `null`. A read does not write the file. The
  next change of the entry writes the new form.
- **The new form also has `parent`**: the folder of a document that is in one folder, and null for
  each other document. During a deploy, an old version of the package can run on the same target,
  and a host can go back to the old version. The old version shows no document that has no
  `parent`, and its `purge` of a folder deletes each document with that `parent`. So a document in
  two folders never names one of them. The old version drops `folders` when it writes. So when a
  file has `folders`, a new version wrote it, and `folders` is correct. A document in many folders
  that the old version saves goes to "Not in a folder". It is not lost.
- **The old version can still delete a document that is in one folder only.** The file names that
  folder, so a `purge` of the folder by the old version deletes the document. Do not purge a folder
  until each process has the new version. The relay never purges a folder.
- **`purge` of a folder** deletes the `meta.json` of the folder first. From then, the read rule
  gives the correct result. Then it takes the id of the folder out of the other files. When it
  stops between the two steps, no document is lost, and a second `purge` completes the work.

### The tables

- **Two tables.** `inlay_storage_entries` has one row for each entry, with the key
  `(owner, id)`. `inlay_storage_members` has one row for each document in a folder, with the key
  `(owner, folder, document)`. `migrateCatalog(db)` makes them, and it can run again. It has a lock,
  so two processes can start at the same time.
- **No table for the versions.** They stay the keys of the target, as in ADR 0008.
- **The names have no schema.** The host puts the tables in its own schema with the
  `search_path` of its connection. Each name starts with `inlay_storage_`. The tests run in a
  schema that is not `public`.
- **The database keeps the owners apart.** Each statement has the owner. The two foreign keys of
  `inlay_storage_members` use one `owner` column, so the database refuses a row that joins two
  owners.
- **The database deletes the members.** The foreign keys have `on delete cascade`: a purge of a
  folder deletes its member rows, and never a document.
- **A list of one folder is one query.** An index has the folders by their parent, and the key
  of `inlay_storage_members` has the documents by their folder.
- **One statement for each change.** `Queryable` stays as it is: one statement for each call. A
  change of more than one row is one statement with `with`, and PostgreSQL runs one statement
  fully or not at all. A transaction of many calls needs one connection. A `pg` `Pool` gives a
  different connection for each call, and a `pg` client and PGlite have different functions for
  a transaction. So an extended type would need an adapter from each host, with no gain here.
- **`addToFolder` and `save` lock the folder row** (`for key share`). A purge of the folder at the
  same time runs before or after them. The document stays in each case.
- **The refusal of a loop is not a lock.** `createStorage` reads the live folders and then moves
  one. Two people who move two folders at the same time can make a loop, and a restore can also
  close one. The read rule opens it, as in ADR 0008.

### The order of the writes

The bytes and the entries can be in two systems, so no transaction has both.

- `save` writes the version first, then the entry. When the second step fails, the target has a
  version that no entry names. The next save of the document makes the entry.
- When the catalog refuses the entry, because a different person made an entry with that id and a
  different kind at the same time, `save` deletes the version that it wrote. In the other case, that
  version would be the newest version of the other document.
- After the entry, `save` deletes the old versions, and never its own version. A newer version can
  be of a save that the catalog refuses, and that save deletes it.
- `purge` of a document deletes the versions first, then the entry. When a delete fails, the
  entry stays, and the person can purge it again.

## What changes in ADR 0008

| The rule of ADR 0008                                                                                                           | The rule now                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `purge` deletes the keys of the entry, and of each entry in a folder.                                                          | `purge` of a folder deletes only the folder. It deletes no document.                       |
| Each entry has a `parent`.                                                                                                     | A folder has a `parent`. A document has `folders`.                                         |
| The package has one catalog, and each target uses it. A store port with one implementation for each target is refused for now. | The catalog has a port with two adapters. The rules stay in one place, in `createStorage`. |

All the other decisions of ADR 0008 stay: the owner, the keys, the versions, the bytes and the
structural types.

## Alternatives

- **Extend `BlobTarget` with an optional index.** ADR 0008 has this idea. But the index and the
  files can then disagree, and the port of the bytes then knows about folders. Refused.
- **Extend `Queryable` with a transaction.** See "One statement for each change". Refused.
- **An array column with the folders of a document.** One table is then sufficient. But the
  database cannot check the folders, and a purge of a folder must write each of its documents.
  Refused.
- **`remove` of a folder also removes the folders in it.** One delete then puts the documents of
  the full tree into "Not in a folder". The person loses the order of these documents, and gets
  it back only with a restore. Refused for now: it is a question for the owner.
- **`remove` of a folder deletes the member rows.** `restore` then gives an empty folder. Refused.
- **The root shows the documents that are not in a folder.** `list(owner)` would then be as
  before. But a document in one deleted folder would show between the folders of the root.
  Refused: "Not in a folder" is a place of its own.

## Consequences

- `list(owner)` gives folders only. A host that showed the documents of the root must also call
  `unfiled(owner)`.
- The package is private, so no published API breaks.
- On the files, each list still reads one file for each entry of the owner. Two processes that
  change one `meta.json` at the same time still keep one of the two changes. The versions are never
  lost. A purge of a folder writes the file of each document in it, so it has the same limit.
- On PostgreSQL, a rename and a change of the folders at the same time keep both changes.
- A move of a document between two folders is two calls. When the second one fails, the document
  is in both folders.
- A host that changes from the files to the tables must copy its entries. The new catalog is
  empty at the start: it shows no document, but the target still has each version. No copy
  function exists yet.
- PostgreSQL cannot keep the character U+0000 in a text. The adapter writes U+FFFD in its place,
  so a title of a client cannot stop an archive.
- The tests of the gate run the tables on PGlite, which has one connection.

## Work items

| #    | Item                                                                      | Status               |
| ---- | ------------------------------------------------------------------------- | -------------------- |
| SC-1 | The port, `blobCatalog`, and the behaviour suite                          | In this change       |
| SC-2 | `PostgresCatalog` and `migrateCatalog`                                    | In this change       |
| SC-3 | The operations on many folders, the guide pages and the conformance suite | In this change       |
| SC-4 | The HTTP part ([ADR 0009](0009-drive.md), DR-6)                           | A later pull request |
| SC-5 | The components                                                            | A later pull request |
