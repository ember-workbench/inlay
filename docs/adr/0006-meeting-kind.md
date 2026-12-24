# 0006: The meeting kind

Status: accepted (2026-12-14). Proposed on 2026-12-12. Changed on 2026-12-14: the layout has `meeting:present` (WI-B4). Changed on 2026-12-17: `meeting:info` has the time, and an agenda item has minutes (the meeting setup page). Changed again on 2026-12-17: `meeting:info` can keep the livery of the room (the meet page). The owner accepted it on 2026-12-14. Work items WI-B1 and WI-B2 of the meetings plan
(`docs/prd/2026-12-11-calendar-and-meetings-plan.md` in the Biscuit repo, Track B). The maintainer
asked for the plan to be done. This ADR records the change to the closed kind registry of
[ADR 0004](0004-kind-registry.md), and the first slice of the meeting module.

## Context

The plan adds a `meeting` kind to Inlay (DEC-2): a call with audio, video and screen share, next
to the co-edited documents. Google Meet is a reference for the feature list only (DEC-3). Up to 4
people connect peer to peer; a larger meeting uses LiveKit (DEC-4). Nothing calls a Google service
(DEC-7). The host sets the texts and the look, and each record has a tenant id (DEC-9). The call
core comes from Dovetail (DEC-11): `@dovetail-ts/call` (Dovetail ADR 0033).

The kind registry of `@inlay-ts/core` is closed: `KINDS`, `KindModels` and `MODELS` in
`kinds.ts` name each kind. A new kind is a change of `@inlay-ts/core`.

`@dovetail-ts/call` exists only on an unpublished branch of Dovetail. Inlay takes Dovetail from
npm, so Inlay cannot depend on it yet.

## Decisions

- **The kind.** `meeting` is the 10th kind of the registry. `openDoc(handle, 'meeting')` gives a
  `Meeting` of `@inlay-ts/core`. It needs no engine capability. The change to the registry is
  three lines: `'meeting'` in `KINDS`, `meeting: Meeting` in `KindModels`, and
  `meeting: handle => new Meeting(handle)` in `MODELS`. `KIND_VERSION` stays 1: no model of an
  other kind changes.
- **The layout.** A meeting is a set of maps. Each name starts with `meeting:` (G13).
  - `meeting:info`: the keys `title` and `tenant`. The tenant id (DEC-9) is on the document, and
    each record of the document is of that tenant.
    **Changed on 2026-12-17 (the maintainer approved it):** `meeting:info` also has the keys
    `start`, `minutes` and `zone`. `start` is a date and a time on the wall clock of the time
    zone, in the form `YYYY-MM-DDTHH:MM`. `minutes` is the length, a whole number over 0. `zone`
    is an IANA time zone, for example `America/New_York`. `Meeting.setup` writes them when the
    setup has all three, and `Meeting.setTime` changes them. A reader ignores a value that is not
    valid. An old document has no time, and `info()` gives only the title and the tenant.
    **Added on 2026-12-17 (the maintainer approved it):** `meeting:info` can also have the key
    `livery`, one object with the livery of the room: `brand`, `accent`, `accentForeground`,
    `background`, `foreground`, `tile`, `radius` and `font`. `Meeting.setLivery` writes it and
    `Meeting.livery()` reads it. A page puts these values in a style, and each person can write
    the document, so a reader takes the livery only when each value is valid: a hex colour
    `#rrggbb`, corners of `ROOM_RADII`, a font of `ROOM_FONTS` (the lists of the setup page), and
    a brand of plain text with up to 60 characters and no control or format character. Else it
    reads no livery, and the page keeps its own look. One key with one object, so two writes
    converge to one livery. An old document has no livery. `info()` does not change.
  - `meeting:agenda`: ranked records (ADR 0001) with a `title` and `done`, all under the root.
    **Changed on 2026-12-17:** an item can also have `minutes`, a whole number over 0
    (`setAgendaMinutes`). An old item has no minutes, and a reader ignores minutes that are not
    valid. The setup page adds the minutes of the items and compares the total with the length.
  - `meeting:chat`: one key for each message: `{ id, user, name, text, at }`, and an
    optional `document` ([ADR 0015](0015-poll-creator.md)). Text only, with a
    limit of 2000 characters. The order is the time `at` of the writer, then the id. Two
    messages at the same time keep one order on each peer.
  - `meeting:hands`: the key is the user id, so a user has one hand also after two offline
    writes. The value has the name and the time.
  - `meeting:reactions`: the key is the user id. A new reaction replaces the old one. A reader
    shows a reaction for 10 s (`REACTION_MS`) from its time, on the clock of the reader. A
    reaction is an id of a fixed list (`REACTIONS`), so a peer cannot write markup. Only the user
    writes or clears its own key, so a clear never removes a newer reaction of a different user.
    So the map has at most one key for each person who reacted, and needs no clean-up job.
  - `meeting:documents`: ranked records with the id and the kind of an other Inlay document
    (`doc`, `kind`, `title`). A meeting cannot open in a meeting.
  - `meeting:present`: one key, `current`, with the presenter (`user`, `name`), the id of a
    record of `meeting:documents` and the time. A new presenter replaces the old one, so two
    presents at the same time converge to one. Only the presenter stops. A presentation of a
    closed document reads as none. To follow the presenter is local state of each client.
  - `meeting:roles`: the key is the user id, and the value is `host` or `cohost`.
  - `meeting:requests`: one key for each request of a host: `admit`, `remove` or `mute`, with
    the target, the host and the time.
- **Media is never in the document.** The call carries the audio, the video and the screen.
- **Host controls are requests.** `setRole` and `request` check the role of the writer in the
  client only, as a poll does. A client can write each value. The server enforces the host
  controls in WI-B3 (knock and admit, and the auth hook). Until WI-B3, a request does nothing by
  itself, and a client of the target can show it (the call view shows a mute request).
- **The call is structural.** `@inlay-ts/ember` types the subset of `Call` of `@dovetail-ts/call`
  that the meeting uses as `CallLike` (`call.ts`), as `@inlay-ts/core` types the map of
  Dovetail. A type test (`packages/ember/tests/call-like.test.ts`) copies the public shape of
  `Call` and checks that it fits `CallLike`. It cannot import the real package. When Dovetail
  publishes `@dovetail-ts/call`, a later slice adds it and checks the real class.
  **Changed on 2026-12-15 (the owner asked for it):** Dovetail published `@dovetail-ts/call`
  2.3.0. `@inlay-ts/ember` takes it as an optional peer dependency, for types only. The track,
  peer and link types of `call.ts` are now the types of the package. `CallLike` stays, so a test
  can give a call in memory. The type test checks the real `Call`.
- **No new package now.** The plan names `@inlay-ts/meeting`. A new package changes the root
  `tsconfig.json`, which is a shared file, and the lockfile. So the model is in `@inlay-ts/core`
  and the components are in `@inlay-ts/ember`, as for the poll. The move to a package of its own
  needs the maintainer.
- **The components.** `<MeetingPrejoin>`, `<MeetingCall>` and `<MeetingPanel>` in
  `@inlay-ts/ember`. Each takes a text catalog (`@texts`) and reads CSS custom properties with
  Joinery tokens as defaults (`--inlay-meeting-*`), as the booking page does. The devices
  (`getUserMedia`, `enumerateDevices`, `getDisplayMedia`) are an argument, so the tests and the
  stories give fakes (NFR-B1). A full mesh (more than 4 people) shows a message.

- **The setup page (2026-12-17).** `<MeetingSetup>` writes a draft (`SetupDraft`) from a form
  and from an interview. The interview is a port, `SetupAgent`; the package ships
  `ScriptedSetupAgent`, which calls no model. `openRoom` writes the title, the tenant, the host,
  the time, the agenda with minutes and the documents with `Meeting.setup` and the record
  functions. A document is an existing Inlay document or a new empty one; nothing reads an
  outside file. The livery is data (`Livery` of `@inlay-ts/core`), and `themeFile` writes its
  theme file. `<MeetingHeader>` shows the brand, the title, the time and the minutes left.
  `<MeetingPrejoin @meeting>` shows the title and the time. `<MeetingPanel>` shows the minutes of
  each agenda item. `<MeetingCall @fill>` takes the height of its container.

## Not in this slice

- The real call: no `@dovetail-ts/call`, no signaling, no TURN tokens (NFR-B3).
- WI-B3: knock and admit, and the server that enforces the host controls.
- In WI-B4, the call view itself. The panel lists the documents, and a person presents and
  follows (added on 2026-12-14). The host app shows the document beside the call.
- WI-B5: LiveKit. WI-B8: the theme file and the emails. No recording.

## The transcript (added on 2026-12-16, the owner asked for it)

- The meeting has a ninth map, `meeting:transcript`: one key for each line, with the fields of a
  chat message. The key `transcribing` of `meeting:info` is the switch. A host or a co-host
  turns it on (a client check, as each host control).
- Each person runs a transcriber on the own microphone, and the call view writes each final
  text as a line. So a line has its speaker, and no server must hear the call (the call is a
  mesh).
- The engine is configuration of the host app: `{ engine, language, allowThirdParty, options }`.
  `@inlay-ts/core` has the port, the registry and the `remote` engine (a WebSocket to a server
  of the host). `@inlay-ts/ember` has the `browser` engine.
- Each engine says where the audio goes. An engine that sends it to a third party starts only
  with `allowThirdParty`, because the plan keeps the data of a meeting on the servers of the
  host.
- A text that can change is not in the document, so the document gets one record for each
  sentence.

## Alternatives

- **One record map for all parts, with a `type` field.** One map is simpler to open, but a hand
  and a reaction need one key for each user, and a message needs no rank. Separate maps keep each
  rule simple.
- **Reactions as messages that each peer deletes after 10 s.** A delete of a different user's
  key can remove a newer reaction of that user after a merge. Refused.
- **A server that hears the call and writes the transcript.** It needs a media server, which the
  mesh does not have. A later slice with LiveKit (WI-B5) can write the same records.
- **One fixed engine.** No engine fits each host: the browser engine sends the audio to a third
  party, and an engine on the device needs a large model. Refused: the host app chooses.
- **Chat with a fractional rank.** A message never moves, so the time of the writer is the order.

## Consequences

- An app that switches on each kind must add `meeting`.
- A peer with a clock that is wrong puts its messages in a wrong place, and its reactions show
  for less or more time. The meeting is not a record of truth for time.
- A host check that the client does is not security. WI-B3 must add it on the server before a
  meeting is public.
