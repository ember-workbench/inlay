# Meetings and booking: the plan of Track B

Status: agreed (2026-12-14) · Owner: Joe Gaudet

This file is Track B of the plan "Calendar, booking and meetings". The full plan has three
tracks, and it is in the Biscuit repo:
[docs/prd/2026-12-11-calendar-and-meetings-plan.md](https://github.com/ember-workbench/biscuit/blob/main/docs/prd/2026-12-11-calendar-and-meetings-plan.md).
That plan says that Track B belongs in the Inlay repo when the plan is agreed. This file is the
copy of Track B and of the shared parts that Track B uses: the decisions, the answers and the
risks. Track A (calendars in Biscuit) and Track C (WebRTC in Dovetail) stay in their repos.

The status of each work item comes from the three branches of this release:
`claude/office-suite-demos` (PR #31), `claude/meeting-module` (PR #32) and
`claude/booking-module` (PR #33). The Inlay decisions are in [plan.md](plan.md) (G18) and in
[ADR 0006](adr/0006-meeting-kind.md) and [ADR 0007](adr/0007-booking-module.md).

## The tracks

- **Track A (Biscuit).** An `event` shared type, a small iCalendar package, and calendar
  connectors: CalDAV with CardDAV, Microsoft Graph, Google Calendar and Exchange Web Services.
- **Track B (Inlay, this file).** A `meeting` kind: a call with audio, video and screen share,
  next to the co-edited documents of Inlay. A booking module that puts an Inlay meeting on each
  event. Google Meet is the reference for the feature list.
- **Track C (Dovetail).** WebRTC: signals, a call core, and data channels between peers.

## Decisions that Track B uses

- DEC-2 WebRTC meetings go in Inlay, the co-edited document library. (Decided by Joe,
  2026-12-11.)
- DEC-3 Google Meet is a reference for the feature list only. Inlay does not copy its look or
  its name, and nothing calls a Google service. (Decided by Joe, 2026-12-11.)
- DEC-4 No one writes a media server. Up to 4 people connect peer to peer. A larger meeting
  uses LiveKit, self-hosted. (Decided by Joe, 2026-12-11.)
- DEC-7 No Google in the meeting platform: no Meet links, no Google STUN servers, no Google
  fonts, analytics or sign-in. One limit to know: in Chrome, the WebRTC code of the browser is
  Google's. That is the browser, not a service, and no data goes to Google.
- DEC-8 A person can connect a Google calendar, and a booking can write to it. Only the meeting
  platform is free of Google (DEC-7). (Decided by Joe, 2026-12-11.)
- DEC-9 Livery is configuration, not a fork: one theme file and one set of texts. The first
  version has one brand for each deployment. Each record, room and theme has a tenant id from
  the start, so that many brands in one deployment can follow with no rewrite. (Decided by
  Joe.)
- DEC-10 One deployment unit: containers for the app server, Dovetail, LiveKit with TURN, and
  Postgres. It runs with one command on your own server or on a rented server that you control.
  There is no hosted service. (Decided by Joe.)
- DEC-11 Dovetail gets WebRTC support, in three parts: signaling, the call core, and data
  channels. (Decided by Joe, 2026-12-11.) Dovetail ADR 0033 (proposed) narrows the data channels
  to presence only.
- DEC-12 Booking is a module of Inlay, not an app: packages that a host app adds. It ships with
  the meeting module. It uses Biscuit through the host app. (Decided by Joe, 2026-12-11.)
- DEC-13 The tracks start together. (Decided by Joe, 2026-12-11.)

## Answers that change Track B (Joe, 2026-12-11, second round)

Where an answer and an older section differ, the answer wins.

- ANS-2 The booking module has two parts, in one module:
  - **Meeting bookings.** A user in the app picks people. The module finds a time that is free
    for all, reserves an Inlay meeting room, and makes the calendar event with the room link.
  - **Host bookings.** A public page where a guest takes a free slot of a host. It has team
    round-robin and payments in the first version.
- ANS-3 The signal frame works on four paths in the first version: the Node WebSocket server,
  Rails (Action Cable), Django (Channels) and the Vercel demo relay. The Vercel relay carries
  signals for peer-to-peer calls only. It cannot run a media server.
- ANS-4 The name of the product stays "Inlay".

## Design

- **A `meeting` kind.** As each Inlay kind, it is a set of records in a CRDT document: the
  agenda, the chat, raised hands, reactions, the documents that are open in the meeting, and
  who is the host. Media is not in the document.
- **The call comes from Dovetail.** Track C gives the call statechart, the mesh transport and
  signaling. Inlay adds the `meeting` kind, the LiveKit transport for larger meetings, and the
  components.
- **Booking.** A module: `@inlay-ts/booking`. A host app adds it, as it adds each Inlay kind.
  - Components: the owner pages (connect calendars, make booking pages with length, hours,
    buffers and notice) and the public page (open slots, a form for a name and an email).
  - A server part that the host app mounts next to its Biscuit handler. It reads free and busy
    time, checks the slot, writes the event with the connection of the owner, makes an Inlay
    meeting for it, and sends the invitation through the calendar service.
  - The visitor is not a Biscuit caller. The server part allows exactly one action for a valid
    slot, with rate limits. Nothing else is reachable from the public page.
- **Meetings are a module too.** The plan names the package `@inlay-ts/meeting`. The deployment
  unit (DEC-10) is a small reference host app that mounts both modules, for a company with no
  app of its own.
- **What makes it an Inlay meeting.** A board, a whiteboard, slides, a poll or a sheet opens
  beside the call for each person, co-edited. "Present" is follow mode: each person follows the
  view of the presenter.
- **Livery.** Each component reads design tokens (colours, type, radius, logo) and a text
  catalog. The host sets them in one theme file. The join page, the emails and the browser tab
  show the brand of the host. The default theme is plain, with no Workbench brand.
- **Hosting.** One compose file starts the app server, Dovetail, the media server with TURN, and
  Postgres. The guide has two recipes that someone ran: your own server, and a rented host. All
  the traffic, the recordings and the data stay on the servers of the host. No third-party
  script or font loads in a meeting.

## Features (Google Meet is the reference for the list)

| Feature                                    | First version                 | Later                        |
| ------------------------------------------ | ----------------------------- | ---------------------------- |
| Check camera and microphone before joining | Yes                           |                              |
| Grid view and speaker view                 | Yes                           |                              |
| Mute, camera off, pick a device            | Yes                           |                              |
| Screen share                               | Yes                           |                              |
| Chat, raised hand, reactions               | Yes (records in the document) |                              |
| Knock to enter, host admits                | Yes                           |                              |
| Host mutes or removes a person             | Yes                           |                              |
| Open an Inlay document in the meeting      | Yes                           |                              |
| Background blur                            |                               | Yes                          |
| Transcripts (text of each person)          | Yes (WI-B15)                  |                              |
| Live captions on the video                 |                               | Yes                          |
| Recording                                  |                               | Yes (needs the media server) |
| Breakout rooms, dial-in by phone           |                               | Not planned                  |

## Requirements

- FR-B1 Two people in one room see and hear each other in under 5 seconds on a normal network.
- FR-B2 A person who loses the network for 10 seconds returns to the call with no action.
- FR-B3 A person behind a firewall that blocks direct connections still connects, through TURN.
- FR-B4 A person who is not admitted gets no media and no document.
- FR-B5 Each control works with the keyboard and has a name for a screen reader.
- NFR-B1 Tests run with fake cameras and microphones in the browser. No test needs a person.
- NFR-B2 A 4-person mesh call works on a mid-range laptop. Measure it and record the numbers.
- NFR-B3 Tokens for the media server and for TURN live for minutes, and come from the backend
  of the app. No long-lived secret is in the browser.

The booking module also has these requirements of Track A:

- FR-A4 Two visitors cannot book the same slot: the second gets a clear message.
- FR-A5 A booking page never shows the title or the attendees of an existing event: only busy
  or free.

## Work items and their status (2026-12-14)

| Item   | Work                                                                                                                                                     | Status      | What the branches have                                                                                                                                                                                                                                                               |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WI-B1  | The meeting core: the `meeting` kind on the call core of Dovetail (WI-C3).                                                                               | In progress | The `meeting` kind is in `@inlay-ts/core`, with a conformance suite on Yjs, Loro and Automerge (ADR 0006). The call is typed as `CallLike`. The real `@dovetail-ts/call` is not connected, because it is not on npm yet.                                                             |
| WI-B2  | Ember components and harnesses: the pre-join check, the grid, the controls, chat, hands.                                                                 | Done        | `<MeetingPrejoin>`, `<MeetingCall>` and `<MeetingPanel>` in `@inlay-ts/ember`, their harnesses, and 8 Jig stories.                                                                                                                                                                   |
| WI-B3  | Knock and admit, host controls, and the auth hook that enforces them on the server.                                                                      | Not started | The host controls are requests that only the client checks. Do not make a meeting public before WI-B3.                                                                                                                                                                               |
| WI-B4  | Documents in a meeting, and present with follow mode.                                                                                                    | In progress | The panel lists the documents. A person can present one, and the others can follow (`meeting:present`). The call view does not show the document: the host app shows it.                                                                                                             |
| WI-B5  | LiveKit transport and the token endpoint.                                                                                                                | Not started | It needs a new dependency (`livekit-client`).                                                                                                                                                                                                                                        |
| WI-B6  | `@inlay-ts/booking`: the components, the server part, the policy, the emails, and the harnesses. Both parts of ANS-2.                                    | In progress | The host part with no round-robin and no payments: open slots, the booking service with an atomic claim, the public routes, a PostgreSQL store, `<Inlay::BookingPage>` and its harness (ADR 0007). No owner pages and no emails yet.                                                 |
| WI-B7  | Inlay as the meeting provider of the booking module, and a Biscuit connector for Inlay meetings.                                                         | Not started | The booking service has a port for a meeting provider. No provider uses the meeting kind yet.                                                                                                                                                                                        |
| WI-B8  | Livery for meetings and booking: tokens, the text catalog, the theme file, email templates, the tenant id on each record, and a test for a themed build. | In progress | The components take a text catalog and `--inlay-meeting-*` and booking CSS custom properties. A meeting has a tenant id. On 2026-12-17: the theme as data, the theme file, the contrast check and the proposal from dropped colours. No email template and no themed build test yet. |
| WI-B9  | The reference host app and the deployment unit (DEC-10), with two hosting recipes.                                                                       | Not started |                                                                                                                                                                                                                                                                                      |
| WI-B10 | A test that a meeting page makes no request to a host outside the deployment.                                                                            | Not started |                                                                                                                                                                                                                                                                                      |
| WI-B11 | Guide pages, demo and site updates, in the Inlay repo.                                                                                                   | In progress | The guide has the meeting pages, a meeting demo, six booking pages and a live booking demo. The landing page has a Meetings section and a Booking section. Later items add their pages.                                                                                              |
| WI-B12 | Meeting bookings: find a time for a set of people (on WI-A5), reserve the room, and write the event.                                                     | Not started | It needs WI-A5 of Biscuit.                                                                                                                                                                                                                                                           |
| WI-B13 | Round-robin for host bookings: a pool of hosts and a fair assignment rule.                                                                               | Not started |                                                                                                                                                                                                                                                                                      |
| WI-B14 | Payments for host bookings, behind a provider interface, with a slot hold that has a time limit.                                                         | Not started | The payment provider, the refund rule and the hold time need a decision first.                                                                                                                                                                                                       |
| WI-B15 | Transcripts: lines in the meeting document, a transcriber for each person, and the engine in configuration with a privacy guard.                         | In progress | The records, the registry, the `remote` and `browser` engines, the Transcript tab and the call view are built. No engine on the device, no live captions, no server check (WI-B3).                                                                                                   |

Order: B1 → B2 → B3 → B4, after WI-C3 of Dovetail. B5 follows. B6 needs WI-A5 and WI-A7 of
Biscuit. B7 to B11 come last.

## Changes

- **2026-12-17: the meeting setup page.** The maintainer approved the plan and the design
  (`docs/design/meeting-setup/`). The changes:
  - The model (WI-B1): `meeting:info` has the start, the length in minutes and the time zone,
    and an agenda item has minutes. Old documents still read. [ADR 0006](adr/0006-meeting-kind.md)
    records the change.
  - The livery (part of WI-B8): a theme as data for one tenant (`Livery` in `@inlay-ts/core`),
    the function that writes the theme file, a contrast check (4.5:1) and a function that
    proposes a livery from dropped colours. One accent only.
  - `<MeetingSetup>` in `@inlay-ts/ember`: an interview and a form that write the same draft,
    a preview of the room of the guest, and the theme file. The interview is a port
    (`SetupAgent`). The package ships a scripted agent; it calls no model and needs no network.
  - "Open the room" writes the title, the time, the agenda with minutes and the documents into
    the meeting before the first person joins. `<MeetingPrejoin>` shows the title and the time;
    `<MeetingPanel>` shows the minutes of each agenda item.
  - A document of the setup is an existing Inlay document or a new empty one. There is no import
    of outside files.

- **2026-12-17: the setup page on the meet page, and the livery of a room.** The maintainer
  approved it. The changes:
  - The meet page has "Set up a meeting" next to "Start a room". It shows `<MeetingSetup>` by
    hand only. "Open the room" makes a new room on the demo relay, makes each new document of the
    setup in the room, and writes the setup with `openRoom`. A setup has up to 15 documents
    (`@maxDocuments`), because the relay keeps 16 documents in a room with its meeting.
  - A livery for each room. This goes one step past DEC-9 ("one brand for each deployment"):
    `meeting:info` can keep the livery of the room, and the page of each guest applies it with
    `liveryStyle`. A reader takes only hex colours, the corners and the fonts of the setup page,
    and a brand of plain text; for any other value it reads no livery.
    [ADR 0006](adr/0006-meeting-kind.md) records the change.

- **2026-12-19: the conversation of the setup page, and the start screen of the meet page.** The
  maintainer asked for it: the agent must read text, and the conversation must not show the form.
  The design is the canvas "Inlay Meet: start screen and agent setup redesign". The changes:
  - `ScriptedSetupAgent` reads each message for all the fields (`readAnswer`): the name, the day
    (also with a typo in the month), the start, the length, the time zone, the agenda, the
    documents and the colours. It asks only for what is missing, and it takes a change after the
    interview ("make it an hour"). The `SetupAgent` port does not change. A transcript entry
    `{ from: 'summary' }` shows the meeting so far.
  - With the agent, `<MeetingSetup>` shows the conversation only, in one column. "Check the
    meeting" shows the summary and what the guest sees; "Change it by hand" shows the form.
    `@appearance` (`light`, `dark` or `auto`) sets the colours of the page.
  - The start screen of the meet page has "Start a room", "Set up a meeting" and a box: "Or tell
    the agent about the meeting". A message in the box is the first answer to the agent.

- **2026-12-19: a model-backed setup agent.** The maintainer approved it. The scripted agent
  failed on ordinary messages on the live meet page, and it cannot read a site. The changes:
  - A private app, `meet-agent/`, runs a Claude tool loop for the interview. It reads a free
    conversation, the address of a site (`inspect_site`, a headless Chromium) and dropped
    screenshots, and changes the draft only through the functions of the form.
  - The protocol is in `@inlay-ts/core`. `RemoteSetupAgent` of `@inlay-ts/ember` uses it. The
    meet page uses it when `VITE_MEET_AGENT` is set, and the scripted agent otherwise.
  - [ADR 0011](adr/0011-setup-agent.md) records the design, the limits and the safety rules.
- **2026-12-19: talk to the setup agent, and a conversation that scrolls.** The maintainer asked
  for it after the designs of boards 4 to 7. The changes:
  - Only the conversation scrolls; "New reply" goes to the end when the host scrolled up.
  - Each step of the agent shows, and "Stop" ends a turn.
  - "Talk": the engines of the transcript make the message, and the browser reads the reply.
  - [ADR 0012](adr/0012-setup-talk-and-chat.md) records the decisions.

## Where the tracks meet

- Track B builds on the call core of Track C (WI-C3), and on the connectors and tools of
  Track A (WI-A5, WI-A7).
- An Inlay meeting is an `event` in the mirror of Biscuit, through its Biscuit connector. An
  agent can then find the meeting, its chat and its documents.
- After Dovetail releases `@dovetail-ts/call`, Inlay depends on it and removes the copy of its
  types (`CallLike` in `packages/ember/src/call.ts`). Done on 2026-12-15: `@dovetail-ts/call`
  2.3.0 is an optional peer dependency of `@inlay-ts/ember`, and the demo relay carries signals.
  The call in the meeting demo waits for the maintainer: it changes `docs-app/package.json`.

## Risks of Track B

- **Networks.** WebRTC fails in ways that tests on one machine do not show. WI-B9 must include a
  call between two real networks.
- **Cost of TURN and the media server.** Relayed video uses much bandwidth. Record the numbers
  with WI-B9.
- **Public booking page.** It is an unauthenticated write path. Rate limits, slot checks and a
  narrow policy are part of WI-B6, not a later step.
- **Payments.** A public page with no login takes payments (WI-B14). The payment provider, the
  refund rule and the hold time need a decision before WI-B14.
- **Host controls in the client only.** Until WI-B3, a person can change the client and skip a
  host control.
- **Scope.** Tracks B and C together are far larger than Track A.
