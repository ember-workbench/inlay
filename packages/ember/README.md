# @inlay-ts/ember

Inlay for Ember: the outline, poll, slides and presence components, on Joinery.

| Component          | What it shows                                                           |
| ------------------ | ----------------------------------------------------------------------- |
| `<PresenceRing>`   | A ring with the name of each other person who selects a record or field |
| `<Outline>`        | A tree of records, with a keyboard path for each move                   |
| `<Poll>`           | A poll with one vote for each user (not a secure ballot)                |
| `<Slides>`         | A deck of ranked slides, with a Tiptap field for each slide and follow  |
| `<MeetingPrejoin>` | The camera and microphone check before a person joins a meeting         |
| `<MeetingCall>`    | The call view of a meeting: the tiles, the audio and the controls       |
| `<MeetingPanel>`   | The chat, the hands, the reactions, the agenda and the documents        |
| `<BookingPage>`    | The public page of a booking page of `@inlay-ts/booking`                |

`FollowMachine` is the Switchyard statechart of follow mode (ADR 0002). Its states are `idle`
and `following`.

## Meetings (first slice)

The `meeting` kind is a call with audio, video and screen share, next to the co-edited
documents ([ADR 0006](../../docs/adr/0006-meeting-kind.md)). The model is `Meeting` of
`@inlay-ts/core`: the agenda, the chat, the raised hands, the reactions, the documents of the
meeting and the roles are records in the document. Media is never in the document.

- `<MeetingPrejoin @devices @onJoin @name? @texts?>` shows a preview of the camera, a picker for
  the camera and for the microphone, a switch for each, and the name field. `@devices` is
  `navigator.mediaDevices` or a fake. `@onJoin` gets a `PrejoinChoice`: the name, the tracks and
  the device ids. The app then publishes the tracks and joins the call.
  A note shows while a different tab or app holds the camera, because the picture quality then does
  not change; `cameraIsHeld(track, quality)` tells it to an app with its own quality choice.
- `<MeetingCall @call @name @nameOf? @devices? @meeting? @user? @layout? @onLeave? @texts?>`
  shows a tile for each person (a `<video>` for each video or screen track) in a grid or in the
  speaker view, plays the audio of each other person, and has the controls: mute, camera, screen
  share (with `@devices.getDisplayMedia`), speaker view and leave. It says when the call joins,
  reconnects, ends, or is full (more than 4 people). It shows a mute request of a host.
  `@userOf` gives the person id of a peer when the two ids are different, and
  `@muteRequests={{false}}` leaves the mute request to the app. Each tile has its actions: the
  background, the pin, a request to mute, and a menu.
- `<MeetingMoreMenu @controls>` is the More menu of the call, for an app with its own controls in
  the `:controls` block of the call. The app gives the button in the block of the menu.
- `<MeetingPanel @meeting @user @name @now? @newId? @texts? @origin? @onOpenDocument?>` has five
  tabs: chat (text only), hands, reactions (each shows for 10 seconds), agenda and documents. A
  live region says each new message, each new hand and each new presenter of an other person. A
  person can present a document, and the others can follow the presenter.

`@call` is a `CallLike`: the part of `Call` of `@dovetail-ts/call` that the meeting uses
(`join`, `leave`, `publish`, `replace`, `unpublish`, `mute`, `muted`, `local`, `state`,
`peers`, `remoteTracks`, `full`, `subscribe`). The track, peer and link types come from
`@dovetail-ts/call` 2.3.0, an optional peer dependency. Install it to use a real call.
`tests/call-like.test.ts` checks that each `Call` is a `CallLike`.

The livery of a host (DEC-9): `@texts` replaces each text (`DEFAULT_MEETING_TEXTS` has them
all), and these CSS custom properties change the look, each with a Joinery token as its default:
`--inlay-meeting-accent`, `--inlay-meeting-accent-foreground`, `--inlay-meeting-radius`,
`--inlay-meeting-font`, `--inlay-meeting-background` and `--inlay-meeting-foreground`.

What this slice does not have:

- No real call in this repo yet: the tests and the stories use a fake call and fake media
  (NFR-B1). An app gives `meshCall(...)` of `@dovetail-ts/call` to `@call` for a real call.
- No server check of the host controls. Admit, remove and mute are requests in the document. The
  server enforces them in work item WI-B3 (knock and admit, and the auth hook). Until then, a
  client can write each request.
- No LiveKit: a meeting of more than 4 people shows the full message (WI-B5).
- No recording, no captions and no background blur.
- The panel lists the documents of the meeting, and a person can present one and follow the
  presenter (WI-B4). The app shows each document beside the call: `@onOpenDocument` gives it.

## Booking

`<BookingPage>` takes a client with the shape of `createBookingClient` of `@inlay-ts/booking`.
This package does not depend on `@inlay-ts/booking`: it types the client structurally. The
README of `@inlay-ts/booking` tells its arguments, its texts and its look.

The guide (`docs-app`) shows each component. Work items I6, I8 and I9 of
[the plan](../../docs/plan.md) add the outline, the slides and the poll.

MIT licence.
