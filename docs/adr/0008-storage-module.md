# 0008: The storage module

Status: accepted (2026-12-17). Proposed on 2026-12-16. The owner asked for the design on
2026-12-16, and asked for the build on 2026-12-17. The package is private. The owner decides
when it goes to npm.

[ADR 0021](0021-storage-catalog.md) (proposed on 2026-12-29) changes three rules: the catalog has a
port, a document can be in many folders, and `purge` of a folder deletes no document.

## Context

A person wants to get the documents of a meeting back after the meeting ends. The relay deletes
the documents of a room after 24 hours, and it has no backups and no history
([ADR 0003](0003-demo-relay.md)). Inlay has no other place that keeps a document.

Each kind is one Dovetail document. The map `inlay:meta` has the kind and the version
([ADR 0004](0004-kind-registry.md)). A Dovetail `DocHandle` gives its full state as bytes
(`encodeUpdate()` with no argument), and a new handle of the same engine reads them
(`applyUpdate()`). So a store of these bytes keeps each kind with no code for the kind. This
includes the Tiptap fields of the slides and the many maps of a sheet.

A meeting lists its documents in `meeting:documents`, and has a tenant id in `meeting:info`
([ADR 0006](0006-meeting-kind.md)).

`@inlay-ts/booking` has the pattern for a module that needs a store: the host gives each port,
`/testing` has the ports in memory, and `/postgres` has the PostgreSQL store
([ADR 0007](0007-booking-module.md)).

## Decisions

- **A new package.** `@inlay-ts/storage` is a plain TypeScript package. Its only runtime
  dependency is `@inlay-ts/core`: the kinds, and the tree read rule of `Records`. It is private.
  The root `tsconfig.json` gets one reference, which is a change of a shared file.
- **One port for the targets.** A target keeps bytes at a key, and knows nothing about
  documents:

  ```ts
  interface BlobTarget {
    put(key: string, bytes: Uint8Array): Promise<void>
    get(key: string): Promise<Uint8Array | undefined>
    delete(key: string): Promise<void>
    /** The keys that start with `prefix`, in the order of the keys. */
    list(prefix: string): Promise<string[]>
  }
  ```

  A host can write its own target. One behaviour suite runs on each target of the package.

- **The targets.**

  | Entry                        | Target                                     | New dependency                         |
  | ---------------------------- | ------------------------------------------ | -------------------------------------- |
  | `@inlay-ts/storage`          | Memory, for tests, stories and the guide   | None                                   |
  | `@inlay-ts/storage/fs`       | A folder on a disk (`node:fs`)             | None                                   |
  | `@inlay-ts/storage/postgres` | One table with a `bytea` column            | None: the lockfile has `pg`            |
  | `@inlay-ts/storage/s3`       | An S3-compatible service (S3, R2 or MinIO) | `@aws-sdk/client-s3`, an optional peer |

- **The catalog.** `createStorage(target)` adds the owner, the folders and the versions on top of
  the port. The package has one catalog, and each target uses it. An entry is a document or a
  folder. Its keys are:

  ```
  <owner>/e/<id>/meta.json             the name, the parent, the type, the engine, the kind
                                       version and `deletedAt`
  <owner>/e/<id>/v/<time>-<random>.bin one version of a document
  ```

- **The owner.** The owner is a string that the host gives: a client, a tenant or a user. Each
  operation needs it, and it is the first part of each key. It must match `^[a-z0-9-]{1,64}$`,
  and so must each entry id. So an owner cannot make a key of a different owner.
- **The owner comes from the host.** The tenant id of `meeting:info` comes from a client, and a
  client can write each value. The host takes the owner from its own auth, never from a
  document.
- **Folders.** A folder is an entry with the type `folder`. Each entry has a `parent`: the id of
  a folder, or null for the root. The path is not in the key, so a move writes one `meta.json`.
  The tree read rule of [ADR 0001](0001-record-documents.md) applies: an entry whose parent is
  deleted shows under the root, and in a parent loop the entry with the smallest id shows under
  the root.
- **Versions.** Each save writes a new version, and never changes an old one. The versions of a
  document are the keys under its `v/` prefix, so two saves at the same time keep two versions.
  The time in the key is from the clock of the saver, which is a port. A new version is always
  newer than each version that exists: with a clock that is behind, it gets the time of the
  newest version plus 1 ms. A save keeps the last 20
  versions of the document and deletes the older ones.
- **The bytes.** A version is the bytes of `encodeUpdate()` with no argument. `meta.json` has the
  name of the engine, because the bytes of one engine do not load into a different engine.
- **Structural types.** A save takes a `StorableHandle`: the `KindHandle` of `@inlay-ts/core`
  with `encodeUpdate` and `applyUpdate`. A Dovetail `DocHandle` fits it with no import, so the
  package does not depend on Dovetail.
- **Load.** `load` takes a new handle from the host and applies a version to it. It refuses a
  handle of a different engine. It reads the kind from `inlay:meta` after the load, and refuses
  a kind that is not the kind of the entry.
- **Trash.** `remove` writes `deletedAt` into `meta.json`, and `list` then leaves the entry out.
  `restore` clears it. `purge` deletes the keys of the entry, and of each entry in a folder.
- **The operations.**

  ```ts
  storage.save(owner, handle, { id, name, parent }) // writes one version
  storage.load(owner, id, handle, at?) // the newest version, or the version at `at`
  storage.entry(owner, id) // one entry, in the trash or not
  storage.list(owner, parent) // the live entries of one folder
  storage.trash(owner) // the entries in the trash
  storage.versions(owner, id)
  storage.folder(owner, { id, name, parent })
  storage.move(owner, id, parent)
  storage.rename(owner, id, name)
  storage.remove(owner, id)
  storage.restore(owner, id)
  storage.purge(owner, id)
  ```

- **The archive of a meeting.** `archiveMeeting(storage, owner, handle, { id, open })` makes
  one folder for the meeting, with the id `<id>-archive`. It saves the meeting document, with its
  agenda, chat and transcript, into the folder. It then saves each document of
  `meeting:documents`: `open(doc)` gives the handle of the document. A second archive of the same
  meeting writes a new version of each entry. It makes no second folder, and it does not move an
  entry that a person moved.
- **A client writes the list of documents.** The archive gives only a valid id to `open`, and
  saves each document one time. An entry that exists keeps its name and its folder. The host
  gives a handle only for a document that the owner can read.
- **One document that fails does not stop the archive.** The result lists each document that
  the function did not save, with the reason.
- **Two callers.** The function works on handles, so a server and a client use the same code. A
  server calls it when a room becomes empty, and makes each handle from the stored updates. A
  client calls it from a control of the host app. The server is the reliable caller, because it
  needs no open tab.

## Closed decisions

The owner asked for the build on 2026-12-17, so each decision has its recommendation.

| #   | Decision                             | Answer                                                                                               |
| --- | ------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| S1  | The dependency `@aws-sdk/client-s3`  | A dev dependency and an optional peer dependency of `@inlay-ts/storage`, for the `/s3` entry only.   |
| S2  | The owner on the meet page           | It waits for WI-B3. The meet page has anonymous users, so it has no owner that the server can trust. |
| S3  | The number of versions of a document | 20. The option `keep` changes it.                                                                    |

## Work items

| #    | Item                                                                                                                                      | Status                                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| ST-1 | The package, the `BlobTarget` port, the memory target and the behaviour suite                                                             | Done                                            |
| ST-2 | `createStorage`: save, load, folders, trash and versions. A round trip of each kind on Yjs, Loro and Automerge in `@inlay-ts/conformance` | Done                                            |
| ST-3 | `archiveMeeting`, and the load of a meeting folder                                                                                        | Done                                            |
| ST-4 | The `/fs` and `/postgres` targets                                                                                                         | Done. The PostgreSQL tests run on PGlite only.  |
| ST-5 | The `/s3` target                                                                                                                          | Done. Its tests run on a client in memory only. |
| ST-6 | The server hook of the relay, and a list of archived meetings on the meet page                                                            | Waits for WI-B3 (S2)                            |

## Alternatives

- **A module in `@inlay-ts/core`.** The port and the memory target fit there, but the disk and
  the PostgreSQL targets need Node, and `core` also runs in a browser. Refused.
- **A store port with one implementation for each target.** This is the booking pattern, and
  PostgreSQL can then list a folder in one query. But each target then writes the folders, the
  trash and the versions again. Refused for now: see the first consequence.
- **The folder path in the key.** A list of a folder is then one `list` call. But a move of a
  folder changes each key below it, and S3 has no rename. Refused.
- **The catalog of an owner as one Inlay document.** Two server processes that save at the same
  time write the same key, and one write is lost. Refused.
- **Keep the documents longer on the relay.** The relay is public and has anonymous users
  (ADR 0003). It has no owner to give the documents to. Refused.

## Consequences

- `list` reads one `meta.json` for each entry of the owner. This is slow for an owner with
  thousands of entries. A target can later give an optional index, as `DocPersistence` of
  Dovetail has an optional `compact`.
- Two writers that change one `meta.json` at the same time keep one of the two changes, for
  example a rename and a move. The versions are never lost.
- The module has no search, no share between owners, no quota and no encryption. The host
  encrypts in its target or in the service.
- A version is the full state of a document. A large document that a person saves often uses
  20 times its size.
- `encodeUpdate()` with no argument loads into a new handle on Yjs, Loro and Automerge. The
  storage suite of `@inlay-ts/conformance` checks it for each kind.
- The disk target cannot keep a key that is also the start of a different key (`a` and `a/b`).
  The catalog makes no such keys.
- An archive is the state at one time. A change after the archive is not in it until the next
  archive.
