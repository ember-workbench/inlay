# 0003: A demo relay on Vercel Functions

Status: accepted (2026-12-08). The maintainer chose the relay in the demos program of
2026-12-08 (`~/dev/inlay-demos-plan.md`, branch 6). This ADR records the design.

## Context

Work item I14 adds a demo page for each kind. Each page has a "Start a room" button and a link
to copy, so a second person can open the room in a different browser. Two browsers need a server
between them. The demos must not need an account.

A public relay takes input from anyone. A room is not trusted: a client can send any document
name, any update and any awareness state. The relay must keep its cost and its storage small, and
it must not keep data for a long time.

Dovetail 2.0 has the parts: `createDovetailServer` with `authenticate`, `authorize`,
`validateUpdate` and limits, `nodeServer` for a Node HTTP server, and
`@dovetail-ts/server/postgres` with `PostgresDocPersistence`, `PostgresServerBus` (LISTEN and
NOTIFY) and `migrate`. Lumberyard runs a Dovetail server as one Vercel Function with a Postgres
bus (Lumberyard ADR-0007).

## Decisions

- **Where.** The relay is the private workspace app `relay/` (`inlay-relay`). It is not a
  package, and it is not published. It is one Vercel Function, `relay/api/index.ts`, which
  exports the Node HTTP server of `createRelay`.
- **Build.** `relay/scripts/vercel-build.ts` bundles `api/index.ts` with esbuild into the Build
  Output API (`.vercel/output`), as Lumberyard does. Its `.vc-config.json` sets `maxDuration`
  300, and its `config.json` has the route of each path and the cron. `relay/vercel.json` sets
  only the install and the build command. A test builds the output and loads the bundle.
- **Plan and duration.** The Vercel team is on the Hobby plan. The function runs for 300 s or
  less (`maxDuration` 300, the Hobby limit). The daily cron is in the Hobby limits.
- **Reconnect.** A WebSocket closes when its function stops at 300 s. The Dovetail client then
  connects again by itself (`Connection` of `@dovetail-ts/core` 2.0: a dropped connection goes
  to `Reconnecting`, then connects after a backoff, and joins its rooms again). At each join,
  `DocSession` sends sync step 1 and its stored updates. So the two documents get each change
  that they did not get while the socket was closed.
- **Bus and storage.** The instances share Postgres: `PostgresDocPersistence` keeps the updates,
  and `PostgresServerBus` on the channel `inlay_relay` carries the live changes. LISTEN needs a
  direct connection (`DATABASE_LISTEN_URL`), because a pooler in transaction mode drops it.
- **Users.** `authenticate` gives each connection a new anonymous user id
  (`crypto.randomUUID()`). The relay does not read the token of the client.
- **Rooms.** `authorize` allows a join and a write only for a room name that matches
  `^inlay-demo:[a-z0-9-]{8,64}$`, for 24 hours after its first join. The table
  `inlay_relay_rooms` keeps the time of the first join. After 24 hours, the relay refuses the room
  on each join and each write, also on a connection that is open, and deletes its documents. The
  row of the room stays for 48 hours, so the name stays refused. Each instance keeps the time of
  a room in memory while the room has members, so a write does not read the database.
  The relay makes 10,000 new rooms or fewer in 24 hours, for all the instances. The count is in
  the insert statement.
- **Purge.** Vercel Cron calls `GET /api/cron/purge` one time each day. The route needs the
  header `Authorization: Bearer $CRON_SECRET`. It deletes the documents of each room that is older
  than 24 hours, and the rows of the rooms older than 48 hours.
- **Content.** The relay keeps CRDT documents only, and it does not read them, but it merges their
  updates for a person who opens one (see "One message for a document"):
  - `handleWrite` refuses each store write with 403.
  - `validateUpdate` and the store refuse a document name that does not match
    `^[a-z0-9-]{1,40}$`.
  - A room keeps 16 documents or fewer. The store counts them in the database, so the limit
    applies to all the instances together.
  - A doc sync of a room older than 24 hours gives nothing.
  - A document keeps 1 MiB or less, as `PostgresDocPersistence` counts it: the bytes of the
    base64 text of its updates (about 768 KiB of binary updates). An update over the limit gets
    an error, and the document does not change.
  - A frame has 256 KiB or less.
  - An awareness state has 2 KiB or less, its room must be younger than 24 hours, and the colour
    of its user must be a hex colour, because a client can put the colour into a style. The
    relay sets `state.user.id` to the anonymous id of the connection.
- **Rate.** A connection can send 150 frames each second, and join 4 rooms. A drag sends one
  update and one awareness frame for each pointer move, so a drag at 60 Hz sends 120 frames. An instance keeps 500
  connections or fewer.
- **Paths.** Only two paths are open: the WebSocket upgrade on `/ws` and the purge. Each other
  request and upgrade gets 404, so the HTTP routes of Dovetail (`/sse`, the notifications) stay
  closed. A client can forge an `Origin` header, so the Origin check does not protect them.
- **Origin.** Only `https://joegaudet.com`, `https://ember-workbench.dev`,
  `https://meet.inlay.ember-workbench.dev` (the meet page, see below) and
  `http://localhost:<port>` can open the WebSocket. An upgrade with no `Origin` or a different
  one gets 403. The purge has no Origin check, because Vercel Cron sends none, and it needs the
  secret.
- **The relay of a page (added on 2026-12-16, the owner asked for it).** A demo page uses the
  relay `wss://inlay-relay.ember-workbench.dev`. The query parameter `relay` gives a different
  one only when it is a `ws:` or `wss:` address on `localhost`, `127.0.0.1` or `[::1]`, for a
  local relay. The page ignores each other value. A link can come from anyone, and the relay
  of a page gets the documents and the call signals of its room.
- **Settings.** The function does not start without `DATABASE_URL` and `DATABASE_LISTEN_URL`.
- **Calls (added on 2026-12-15, the owner asked for it).** The relay turns on `signals` of
  `createDovetailServer` (`@dovetail-ts/server` 2.3.0, protocol version 2). It relays the WebRTC
  signals of the meeting demo to one peer in the same room, and the Postgres bus carries them to
  the other instances. A signal does not go into the database. `INLAY_ICE_SERVERS` is an
  optional JSON list of STUN and TURN servers, for `welcome.iceServers`. The default is no
  server: a call then works on one network only. A bad value stops the start, with the name of
  the variable. TURN credentials in this variable are static, and each client can read them.
- **Archive of a meeting room (added on 2026-12-17, ADR 0009, D5).** Before the purge deletes
  the documents of a room that has a `meeting` document, the relay saves the meeting and its
  documents into `@inlay-ts/storage`, in the table `inlay_storage_blobs` of the same database.
  The owner is the room id. `INLAY_ARCHIVE_RETENTION_DAYS` (7 by default) is the time that an
  archive stays after its room ends; the row of the room stays as long, so the name stays
  refused. `INLAY_ARCHIVE_MAX_BYTES` (200 MB by default) limits all archives together, and one
  room keeps 5 MB. When an archive fails, the documents of the room stay for the next purge.
- **A bucket for the archives (added on 2026-12-17, the owner asked for it).** With
  `INLAY_ARCHIVE_BUCKET`, the archives go into a bucket of S3 or of an S3-compatible service, and
  not into Postgres. See the section "The bucket of the archives".
- **A room with documents keeps its row (added on 2026-12-17).** The purge deletes the row of a
  room only when the room has no documents. Before, an archive that failed until the row went left
  documents that no purge found, and a client could open the room again.
- **Tests.** The tests use PGlite for Postgres, and a real HTTP server on a free port. They run
  with `node --test` (`pnpm --filter inlay-relay test`). They were not in `pnpm gate`, because the
  gate script is a shared file. `pnpm gate` type-checked the relay only. Since 2026-12-31 the step
  `servers` of the gate runs them (the owner asked for it), with the tests of `transcribe` and
  `meet-agent`.

## Railway (added on 2026-12-15, the owner asked for it)

The relay can also run as one Node server, so that a call keeps its WebSocket. On Vercel, the
function stops after 300 s, and a call then loses its signal path. The owner wants to try the
call on Railway first. The Vercel relay and its domain do not change for now.

- `src/start.ts` makes the pool, the tables, the `LISTEN` connection and the relay. The Vercel
  entry (`api/index.ts`) and the Node server (`src/main.ts`) both use it.
- `src/main.ts` listens on `PORT` (default 8080). On `SIGTERM` it closes the relay and the pool,
  and it stops after 10 s at the latest.
- `GET /healthz` gives 200 and `ok`. It needs no Origin and no secret, and it tells nothing
  about the rooms.
- `relay/Dockerfile` builds the server from the root of the repo with `node:24-slim`. It installs
  only the packages of the relay. The service `inlay-relay` of `.railway/railway.ts` uses it.
- On Railway, `DATABASE_URL` and `DATABASE_LISTEN_URL` are the same URL, because Railway Postgres
  has no pooler.
- The demo pages use a different relay with `?relay=wss://<host>`. So a trial needs no change of
  the domain.

## All of the meeting on Railway (added on 2026-12-19, the owner asked for it)

`.railway/railway.ts` describes the Railway project `workbench`: the relay, the meet page, the
setup agent, the transcription and Postgres. `railway config plan` shows the changes, and
`railway config apply` makes them. Each service deploys from main through Railway's own GitHub
connection, when a file of its watch paths changes. The GitHub workflow `meet.yml` and its token
are gone.

- The service `inlay-relay-purge` calls the purge once a day (`17 3 * * *`) over the private
  network, in place of Vercel Cron.
- The domain `inlay-relay.ember-workbench.dev` moves from the Vercel project to `inlay-relay`.
  The rooms in the Postgres of Vercel do not move: they are demo rooms.
- Secret values (`CRON_SECRET`, `ANTHROPIC_API_KEY`, `INLAY_ICE_SERVERS`) stay in Railway. The
  file keeps them with `preserve()`.

## The bucket of the archives (added on 2026-12-17, the owner asked for it)

The bytes of an archive do not have to be in Postgres. The relay uses the `s3Target` of
`@inlay-ts/storage` ([ADR 0008](0008-storage-module.md)). The owner approved the dependency
`@aws-sdk/client-s3` of `relay`.

| Variable                          | Value                                                                                                                               |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `INLAY_ARCHIVE_BUCKET`            | The name of the bucket. Without it, the archives are in Postgres.                                                                   |
| `INLAY_ARCHIVE_REGION`            | The region. The default is `us-east-1`.                                                                                             |
| `INLAY_ARCHIVE_ENDPOINT`          | The address of R2, MinIO or a different service. Leave it out for S3.                                                               |
| `INLAY_ARCHIVE_URL_STYLE`         | `virtual`: the bucket is in the host name. `path`: it is in the path. The default is `path` with an endpoint, and `virtual` for S3. |
| `INLAY_ARCHIVE_ACCESS_KEY_ID`     | The credentials. Set the two together, or none.                                                                                     |
| `INLAY_ARCHIVE_SECRET_ACCESS_KEY` | Without them, the AWS SDK finds the credentials, for example the role of AWS.                                                       |

- **Bad settings stop the start.** A setting of the bucket without `INLAY_ARCHIVE_BUCKET` is an
  error, so a wrong name of a variable does not send the archives to Postgres. The endpoint must be
  an `https:` address. Only an address of the same computer can use `http:`.
- **Postgres keeps a list of the objects.** The table `inlay_relay_archive_objects` has the key,
  the owner and the size of each object, and no bytes of a document. So the limit of all archives
  and the end of the retention time need no list of the bucket.
- **The row comes first and goes last.** The relay writes the row before the object, and deletes
  it after the object. So each object has a row, also after a stop between the two steps. A write
  that failed can leave a row with no object. It counts for the limit until the archive ends.
- **When the bucket fails,** the documents of the room stay in Postgres for the next purge. A
  delete that fails keeps the row of the room, and the next purge tries again. A request to the
  bucket stops after 30 s.
- **A change from Postgres to a bucket** needs no step. The relay still counts and deletes the
  archives that are in Postgres, and it does not move them.
- **A change from a bucket to Postgres, or to a different bucket,** leaves the objects in the old
  bucket. Delete them by hand, or wait for the retention time before the change.

The rules for the host:

- Keep the bucket private, and give the credentials only the permissions to put, get, delete and
  list objects in this bucket.
- Turn on the encryption of the bucket. Inlay does not encrypt the bytes.
- Keep the versioning of the bucket off, or add a lifecycle rule for old versions. With
  versioning, a delete of the relay keeps the old bytes.

**The bucket is on Railway (added on 2026-12-26, the owner chose it on 2026-12-25).**
`.railway/railway.ts` makes the bucket `inlay-archives` in the region `iad`, and gives its values to
`inlay-relay` as references. No secret value is in the file.

- A bucket of Railway is always private. Railway encrypts its objects at rest and keeps the keys.
- Railway has no versioning of objects, so a delete of the relay keeps no old version.
- A new bucket of Railway refuses an address with the bucket in the path. So the relay has
  `INLAY_ARCHIVE_URL_STYLE`, and the file sets it to `virtual`.

The live documents of a room stay in Postgres for 24 hours. A bucket for them is step 2 of
[ADR 0010](0010-short-ranks-and-snapshot-store.md), and it needs its own ADR.

## The meet page (added on 2026-12-15, the owner asked for it)

`https://meet.inlay.ember-workbench.dev` is a page where a person starts a room, sends its link,
and joins a call. One person uses each browser.

- The page is the route `meet` of the guide app, with no guide chrome. It uses the pre-join check
  and the call view of the meeting demo, and a room of the relay. It has no document, so it has
  no chat and no panel.
- A Railway service builds `docs-app/meet/Dockerfile`: the guide at `/`, served by Caddy. Caddy
  sends `/` to `/meet`.
- The build variable `VITE_INLAY_RELAY` gives the relay of the build. The meet page uses the
  Railway relay, because a call needs a WebSocket that stays open.
- Railway has no public UDP, so a TURN server stays outside Railway (`INLAY_ICE_SERVERS`).
  Without one, a call between two networks can fail.

### The modes of the meet page (added on 2026-12-16, the owner asked for it)

The page has three modes, and the route keeps the mode of each person (`/<code>/stage`). Before
[ADR 0022](0022-meet-routes.md), the hash kept it (`&mode=stage`).

- `grid`: the call. `stage`: the call and the meeting panel. `workspace`: a document of the
  meeting, with the call and the panel in a column.
- The page now has a `meeting` document of the room, so it has the chat, the hands, the agenda
  and the documents. The first person in the room writes the meeting and is the host. This
  replaces the earlier line "It has no document".
- A person makes a board or a deck of slides in the workspace. Each one is a document of the
  room, with the name `d-<id>`. The relay keeps 16 documents in a room.
- The page has the Inlay colours of the guide (the emerald of the gem), in the light and the dark
  scheme. `meet.css` gives the Joinery tokens the tokens of the guide.
- The page is in the Joinery `AppShell` (Joinery 2.4.0), so it has the layout of the device. The
  mode switch is a `RailTabs` in `ShellToolbarItems`: in place on a desktop, floating on a phone,
  and in the rail of the strip on the iPhone Duo.
- When a person joins with a camera or a microphone, the page calls `captureStarted` of the
  shell, and `captureStopped` when the person leaves. The shell then gives the controls room for
  the larger island. Joinery measured that room (52 px) only with the Duo open in landscape.
- The host controls are client checks only (WI-B3). Send a room link only to people that you
  trust.
- The call view reads its layout only at the start, and it draws its own controls. So a change
  of mode after the person joins keeps the layout of the call.

### The setup of a meeting on the meet page (added on 2026-12-17, the maintainer approved it)

- The start screen has "Set up a meeting" next to "Start a room". It shows the setup page of a
  meeting by hand (`<MeetingSetup>`, no agent).
- "Open the room" makes a new room, as "Start a room" does. Before the kind of the meeting
  document, the page makes each new document of the setup in the room (`d-<id>`, as the
  workspace does) and writes the name, the time, the livery, the agenda and the documents. So a
  guest of the link reads the full meeting.
- The relay keeps 16 documents in a room, with its meeting. So the setup page takes up to 15
  documents. The relay, its limits and its origin rules do not change.
- The room screens take the livery of the meeting (ADR 0006), and the header shows its brand. A
  livery that is not valid gives no style.

## Consequences

- The demos work across browsers with no account, and a room goes away after one day.
- The relay is not a product. It has no auth, no backups and no history.
- An attacker can open many rooms. The limits keep each room small, and the purge removes them
  after one day. Vercel and the database plan limit the total cost.
- A page that uses a different origin (for example a preview deploy) cannot use the relay. The
  demos then fall back to a sync in the page, and show a note.
- The deploy is a maintainer step. This repo does not deploy.

## One message for a document (added on 2026-12-28, the maintainer asked for it)

A person who opened a document got one message for each stored edit. The relay now merges the
updates of a Yjs document when it reads them, and sends one message. The stored rows do not change,
so the limit of 1 MiB still counts each edit. The snapshot in the store stays in
[ADR 0010](0010-short-ranks-and-snapshot-store.md), which is a proposal.

An anonymous client writes the updates, and a small document can need a long time to load: 62 KB
took 5 s. So the merge has limits, and the relay sends the updates as they are when one of them
applies:

- The merge runs in a process of its own, one at a time. It stops after 1 s, or when its heap has
  128 MB. After such a stop, the relay writes a line to its log and merges nothing for 10 s. A thread
  was not sufficient: a document of 107 KB filled its heap, and Node then stopped the full relay.
- The merged update is too large for the message limit of a client, which is 1 MiB.
- One of the updates is not a Yjs update, or the document is a Loro document.
- The host is Vercel. Its bundle does not have the file of the process.

The process gets no environment variable, so it has no secret of the relay. The relay does not try
such a document again while the room has a member on the instance.
