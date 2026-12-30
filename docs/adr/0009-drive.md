# 0009: The Drive, a storage overview

Status: proposed (2026-12-17). The owner asked for the design on 2026-12-17. The relay archive
(DR-8), the HTTP part (DR-6) and the first screen (DR-3) exist. The other work items have no code. On 2026-12-29 the owner
decided that a host app keeps the documents, and that Inlay gives the screens (see "The HTTP part
as built").

## Context

`@inlay-ts/storage` keeps documents for an owner, with folders, versions and a trash
([ADR 0008](0008-storage-module.md)). It has no screen. A person cannot see the stored
documents, and cannot bring a stored document into a meeting.

The owner wants a simple overview, as iCloud Drive or Google Drive has, on the blob storage. A
person must be able to add a stored document to a meeting.

Four facts shape the design:

- A browser must not hold the credentials of a bucket or a database. So a browser gets to a
  target through the server of the host, or it uses a target of its own.
- The meet page has anonymous users. The server has no owner that it can trust until the auth of
  the meeting server exists (WI-B3, decision S2 of ADR 0008).
- A meeting lists its documents in `meeting:documents`, each with the id of a document of the
  room ([ADR 0006](0006-meeting-kind.md)). `archiveMeeting` saves each one into the entry with
  the same id.
- The relay permits a document name of 40 characters or fewer, and 16 documents in a room
  ([ADR 0003](0003-demo-relay.md)).

The meet page is on `main` (the pull request 42, merged).

## Decisions

- **The name.** The screen is the Drive. The component is `<Inlay::Drive>`.
- **The component is in `@inlay-ts/ember`.** It uses Joinery components and tokens. It types its
  storage structurally (`DriveStorage`: the operations of `Storage` that it calls), as
  `<Inlay::BookingPage>` types its client. So the addon does not depend on `@inlay-ts/storage`.
  Its harness is `DriveHarness` in `@inlay-ts/test-support`.
- **The arguments.** `@storage`, `@owner` and a text catalog `@texts`. `@onOpen` and
  `@onAddToMeeting` are optional: a control shows only when its argument is there. `@pick` makes
  the Drive a picker, which gives one document and has no change operations.
- **The layout.** The Drive page is a list with a details pane. Each row shows the name, the
  kind and the time of the last save. The details pane shows the versions of the selected
  document, with "Restore", and the "Add to meeting" button. The picker (`@pick`) is a narrow
  panel: a search field, the recent documents with one "Add" button on each row, then the
  folders. On a narrow screen the details pane goes below the list. The owner chose this layout
  on 2026-12-17 from three mock-ups; a grid of tiles was the other option.
- **The places.** All documents, Meetings and Trash. Meetings shows the archive folders: the
  folders whose id ends with `-archive`.
- **The operations.** Open, new folder, rename, move, versions, move to trash, restore and
  delete forever. Delete forever asks the person first, because it has no undo. A person
  restores an old version with a save of that version as the newest one.
- **Bytes in the catalog.** `Storage` gets `put(owner, { id, type, engine, bytes, … })` and
  `get(owner, id, at?)`, which work on bytes. `save` and `load` call them with the bytes of a
  handle. A server can then keep a version with no CRDT engine.
- **An HTTP part.** `@inlay-ts/storage/http` has a handler on the Fetch API for the server, and
  a client for the browser, as `@inlay-ts/booking` has. The client has the `Storage` interface,
  so the Drive works the same on a client and on a storage in memory. The handler takes the owner
  from a function of the host that reads its auth. It never reads the owner from the request.
- **The HTTP part as built (2026-12-29).** It changes the two decisions above.
  - `Drive` is the storage of one owner. `driveOf(storage, owner, live)` binds the owner, so no
    operation of a screen names one. The client and `driveOf` have the same interface. `Drive`
    takes the place of `DriveStorage`, so `<Inlay::Drive>` has no `@owner`.
  - `LiveDocuments` is a port of the host: the state that the people in a room edit. It is the
    current state of a document. A version is a copy of it, which the server makes. So the handler
    has no route that takes the bytes of a document, and `Storage` gets `read` in place of
    `put` and `get`.
  - `purge` of a `Drive` refuses an entry that is not in the trash, and it also deletes the live
    state.
  - The host gives the drive for each request, or the answer that refuses the person. The handler
    tells it if the request writes.
  - To restore an old version into a live document is not there yet: a CRDT needs a change that
    takes the document back, and not a copy of the old state.
- **The screen as built (2026-12-29).** The first `<Inlay::Drive>` has the list, the folders, the
  trash, and the operations open, new, rename, move to trash, restore and delete forever.
  - `@kinds` gives the kinds that a person can make, because a host does not open each kind.
  - The details pane with the versions, the move, the place Meetings, `@onAddToMeeting` and
    `@pick` are not there yet.
  - The list does not follow the changes of other people: `Drive` has no feed of them.
- **A target in the browser.** `@inlay-ts/storage/idb` is a `BlobTarget` on IndexedDB. It is
  "the Drive on this device": it needs no server and no account. The behaviour suite of the
  targets runs on it in the browser tests.
- **The meet page uses the browser Drive first.** Its owner is the fixed text `me`. This does
  not need WI-B3. A Drive with an account on a server waits for WI-B3.
- **The relay keeps an archive of each room in its Postgres.** The owner chose this on
  2026-12-17 (D5). A person with the link of the room can already read its documents live, so
  the archive adds no new reader. The archive is in the table `inlay_storage_blobs` of
  `migrateStorage`, in the database of `DATABASE_URL`.
  - **The owner.** The owner is the id of the room: the part of the room name after
    `inlay-demo:`. It matches `checkId`. The relay sets it from the room that it serves, and
    never reads it from a client. The HTTP handler (DR-6) reads the room id from the path and
    checks it with `checkId`.
  - **The retention time.** The setting `INLAY_ARCHIVE_RETENTION_DAYS` of the relay. The default
    is 7 days, for the demo site. The cron purge (`/api/cron/purge`) also deletes each archive
    that is older. The row of the room in `inlay_relay_rooms` stays for the same time, so a room
    name cannot come back into an old archive.
  - **The limits of a room.** 16 documents (the meeting and 15 more), plus the folder, and 5 MB
    in all. When a document takes the archive over 5 MB, the relay skips that document, writes a log
    line, and lists it in `skipped`. The meeting record is saved first.
  - **The limit of the database.** The archive shares the database of the live documents. A
    full database stops the relay, so the relay needs a limit on the bytes of all archives
    before the deploy. The owner chose 200 MB on 2026-12-17 (D6), in the setting
    `INLAY_ARCHIVE_MAX_BYTES`. Over it, the relay archives nothing new and writes a log line.
  - **An engine in the relay.** The relay keeps only the updates of each document. To read
    `meeting:documents` and `inlay:meta`, it needs a CRDT engine. The owner approved `@dovetail-ts/crdt-yjs` for the relay on
    2026-12-17 (D7). The meet page makes each document with Yjs. When the `meeting` document of a room is not a Yjs meeting, the relay keeps
    nothing, writes a log line, and the purge deletes the room as before.
  - **A bucket in place of Postgres (added on 2026-12-24).** With `INLAY_ARCHIVE_BUCKET`, the
    relay keeps the archives in a bucket of S3, and not in Postgres (the pull request 58,
    [ADR 0003](0003-demo-relay.md), section "The bucket of the archives").
  - This archive is in addition to the browser Drive. It does not replace D1.
- **A finished meeting puts its documents in the Drive.** The meet page calls `archiveMeeting`
  when the host ends the meeting and when a person leaves. It also calls it on `pagehide`, so a
  closed tab saves what it can. The result is one folder for the meeting, with the meeting
  record (chat, agenda, transcript) and each document of the meeting.
  - A document that came from the Drive gets a new version in its entry. It stays in its folder.
  - A document that started in the meeting becomes a new entry in the folder of the meeting.
  - A second archive of the same meeting writes new versions and no second folder, because the
    ids are the same.
  - With the browser Drive, each person gets the archive in the Drive of that person. With a
    Drive on a server, the relay archives each room before the purge deletes its documents, with
    the room as the owner (ST-6 of ADR 0008, with D5 in place of WI-B3).
- **The meet page tells the person.** The end screen lists what the archive saved and what it
  skipped, with a link to the folder in the Drive.
- **The Drive shows the new archive.** Meetings lists the archive folders with the newest first,
  and shows a count of the folders that the person did not open. In a folder, a mark shows each
  entry that is new and each entry that got a new version. "Start a meeting with these" opens a
  new room and adds each document of the folder.
- **Add to meeting.** `addToMeeting(storage, owner, meeting, entry, open)` of
  `@inlay-ts/storage`:
  1. It refuses a folder, a meeting, and an entry with an id of more than 40 characters.
  2. It does nothing more when `meeting:documents` has the id: the document is open.
  3. `open(id)` gives the handle of the document of the room with the same id.
  4. It loads the newest version into the handle.
  5. It adds the document to `meeting:documents`, with the name of the entry as the title.
- **The same document.** The document of the room has the id of the entry. So the
  next archive writes a new version of the same entry. Two people who add one document at the
  same time apply the same bytes, and the engine merges them with no second copy. The Drive has
  a "Make a copy" operation for a person who wants a separate document.
- **In the meeting panel.** `<Inlay::MeetingPanel>` gets the optional argument
  `@onAddFromDrive`. With it, the Documents tab shows "Add from Drive". The host opens the Drive
  as a picker in a dialog.

## Open decisions

| #   | Decision                                     | Recommendation                                           |
| --- | -------------------------------------------- | -------------------------------------------------------- |
| D1  | The first Drive of the meet page             | The browser Drive (IndexedDB).                           |
| D2  | Add to meeting: the same document, or a copy | The same document, with "Make a copy" in the Drive.      |
| D4  | A test dependency for IndexedDB in Vitest    | None. The suite runs in the browser tests of `test-app`. |

## Work items

| #    | Item                                                                                                                       | Depends on   |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | ------------ |
| DR-1 | `put` and `get` with bytes in the catalog                                                                                  | This ADR     |
| DR-2 | The IndexedDB target, with the behaviour suite in the browser tests                                                        | This ADR     |
| DR-3 | `<Inlay::Drive>`, `DriveHarness`, the stories and the guide page                                                           | This ADR     |
| DR-4 | `addToMeeting`, and "Add from Drive" in the meeting panel                                                                  | DR-1, DR-3   |
| DR-5 | The meet page: the archive when a meeting ends, the end screen, and the Drive in the workspace                             | DR-2, DR-4   |
| DR-6 | The HTTP handler and client, with a security page in the guide                                                             | DR-1         |
| DR-7 | The site section and a Drive demo                                                                                          | DR-3         |
| DR-8 | The relay: `migrateStorage` at the start, the archive before the purge, the limits and the retention time, then the deploy | DR-1, D6, D7 |

DR-6 has the handler and the client, and no security page in the guide. The relay archive of DR-8
is on `main` (the pull requests 52 and 58). The deploy is not part of
that work.

## Alternatives

- **A Drive app of its own, with its own server.** Inlay is a set of modules for a host app
  (ADR 0007, ADR 0008). An app needs accounts, which Inlay does not have. Refused.
- **The Drive calls the blob service from the browser.** The browser then holds the credentials
  of the bucket, or the host must sign each request. Refused: the HTTP part is simpler and keeps
  the owner check on the server.
- **Add to meeting makes a copy with a new id.** Each meeting then leaves one more copy in the
  Drive, and a person must find the newest one. Refused as the default. It stays as "Make a
  copy".
- **A grid of tiles for the Drive page.** It is friendly with a few documents. But the versions
  are then behind a button, and the first goal is to get a document back after a meeting.
  Refused.
- **Wait for WI-B3 before the meet page gets a Drive.** The meet page then cannot give a meeting
  back for a long time. Refused: the browser Drive needs no account.

## Consequences

- The browser Drive is on one device. A person who clears the data of the site loses it, and a
  second device does not see it. The page must say this.
- An entry with an id of more than 40 characters cannot go into a meeting on the relay.
- A room has 16 documents, and one is the meeting. So a meeting takes 15 documents from the
  Drive.
- When two meetings have one document at the same time, the last archive is the newest version.
  The state of the other meeting stays in the versions.
- The HTTP part is a new public surface. The host must give it auth, a limit on the size of a
  body, and a rate limit before it is public.
- A browser that stops with no `pagehide` event saves nothing from that visit. The next person
  who leaves still saves the documents, into the Drive of that person.
- The "new" marks need a record of what the person opened. The Drive keeps it in the browser, so
  a second device shows the marks again.
- `DriveStorage` can drift from `Storage`. A type test checks that a `Storage` fits it.
