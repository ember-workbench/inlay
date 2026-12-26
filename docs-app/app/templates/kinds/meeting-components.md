# Meeting Components

`@inlay-ts/ember` has three components for a [meeting](meeting.md): the check before a person
joins, the call view and the side panel.

| Component          | What it shows                                                     |
| ------------------ | ----------------------------------------------------------------- |
| `<MeetingPrejoin>` | The camera preview, two switches, the device menus and the name   |
| `<MeetingCall>`    | A tile for each person, the audio of the others, and the controls |
| `<MeetingPanel>`   | Six tabs: chat, hands, reactions, agenda, documents, transcript   |

**These components are a preview.** They are on the meeting branch, not in a release on npm.
Read [What is not built](#what-is-not-built) before you use them.

## The call: `CallLike`

`<MeetingCall>` takes a `CallLike`. It is the part of `Call` of `@dovetail-ts/call` that the
meeting uses. Its track, peer and link types come from `@dovetail-ts/call`, an optional peer
dependency of `@inlay-ts/ember`. A type test of the addon checks that each `Call` is a
`CallLike`. Give `meshCall(...)` of `@dovetail-ts/call` to `@call` for a real call.

`state.value` is `lobby`, `joining`, `connected`, `reconnecting` or `left`. `full` is true when
the call has more people than the transport takes. This call in memory is a `CallLike`, for
tests and stories:

```ts
/** A call in memory: a `CallLike` for tests and stories, with no network. */
class MemoryCall implements CallLike {
  state = { value: 'lobby' }
  error: string | undefined
  full = false
  peers: CallPeerLike[] = []
  remoteTracks: CallRemoteTrack[] = []
  #tracks = new Map<CallTrackKind, CallMediaTrack>()
  #listeners = new Set<() => void>()

  local(kind: CallTrackKind) {
    return this.#tracks.get(kind)
  }
  join() {
    this.#change(() => (this.state = { value: 'connected' }))
  }
  leave() {
    this.#change(() => (this.state = { value: 'left' }))
  }
  publish(kind: CallTrackKind, track: CallMediaTrack) {
    this.#change(() => this.#tracks.set(kind, track))
  }
  replace(kind: CallTrackKind, track: CallMediaTrack) {
    this.#change(() => this.#tracks.set(kind, track))
  }
  unpublish(kind: CallTrackKind) {
    this.#change(() => this.#tracks.delete(kind))
  }
  mute(kind: CallTrackKind, muted: boolean) {
    const track = this.#tracks.get(kind)
    if (track) this.#change(() => (track.enabled = !muted))
  }
  muted(kind: CallTrackKind) {
    return !(this.#tracks.get(kind)?.enabled ?? false)
  }
  subscribe(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
  #change(write: () => unknown) {
    write()
    for (const listener of [...this.#listeners]) listener()
  }
}
```

The view calls `subscribe`, and reads the call again at each change.

## The check before the call

`<MeetingPrejoin @devices @onJoin @name? @texts? @note? @colour?>` asks for the camera and the
microphone. It shows a preview, a switch and a menu for each device, and the name field. In a
narrow view, the preview is at the top and one control has each device menu. `@note` is a line
below the heading, for example who is in the meeting. `@devices` is
`navigator.mediaDevices` in an app, or a fake in a test. `@onJoin` gets a `PrejoinChoice`: the
name, the tracks and the device ids. The app publishes the tracks and joins the call:

```ts
const join = (choice: PrejoinChoice) => {
  if (choice.video) call.publish('video', choice.video)
  if (choice.audio) call.publish('audio', choice.audio)
  call.join()
}
await render(
  <template>
    <MeetingPrejoin @devices={{devices}} @name='Ana Lima' @onJoin={{join}} />
  </template>,
)
```

When the browser blocks the camera, the check says where to click, and the person can try again
or join without it.

## The call view

`<MeetingCall @call @name @nameOf? @devices? @meeting? @user? @layout? @onLeave? @texts?
@transcription? @now? @newId?>` shows
a tile for each person, in a grid or in the speaker view. It plays the audio of each other
person. The controls are mute, camera, screen share, speaker view and leave:

```ts
const nameOf = (peer: string) => NAMES[peer] ?? peer
await render(
  <template>
    <MeetingCall
      @call={{call}}
      @name='Ana Lima'
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user='ana'
    />
  </template>,
)
```

The mute and camera controls show when the call has a local track of that kind. The share
control needs `@devices` with `getDisplayMedia`. Without it, the view has no share control. The view does not start the call: the app calls `join()`.

The `:notice` block gives each notice of the view the look of the app: the block gets the `kind`
(for example `reconnecting` or `transcribing`), the `text`, `alert` and `retry`. The `:controls`
block does the same for the controls. Keep the text of `transcribing`: it says where the audio goes.

The view says when the call joins, reconnects or ends. A call is a mesh: each person connects to
each other person, peer to peer. **A meeting takes up to 4 people.** With more, the view says
that the meeting is full.

Each tile has its actions at the top, when the pointer or the keyboard is on the tile:

- **The tile of the user:** Background (with `@videoEffect`), Pin for me, and a menu with Hide self
  view.
- **The tile of an other person:** Pin for me. A host can also ask the person to mute.

A tile that is narrower than 360 px and a touch screen have one button for all the actions. An app
with its own controls gets the More menu of the call from `<MeetingMoreMenu @controls>`.

With `@meeting` and `@user`, the view shows a mute request of a host to the user:

```ts
meeting.request('ben', { id: 'r1', type: 'mute', target: 'ana', at: Date.now() })
await settled()
await view.muteRequest.should.equal('A host asks you to mute your microphone.')
```

The id of a peer in the call can be different from the id of the person in the meeting. Then give
`@userOf`, a function from the peer id to the person id. The host mark and the mute request use it.
An app that shows the mute request itself sets `@muteRequests={{false}}`.

The person can mute or dismiss the request. The request does not mute anyone by itself. The
server does not enforce it yet (WI-B3).

## The side panel

`<MeetingPanel @meeting @user @name @now? @newId? @texts? @origin? @onOpenDocument?
@onCopyTranscript?>` has six tabs: chat, hands, reactions, agenda, documents and transcript. The chat shows each message as text, never as markup. A reaction shows for
10 seconds:

```ts
await render(
  <template><MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' /></template>,
)
```

`@now` is the clock (`Date.now` without it). `@newId` makes the id of a new message or agenda
item (`crypto.randomUUID` without it).

A web address in a message is a link that opens in a new tab. `@unfurl` gets the preview of a
link: with it, the first link of a message has a card with the site, the title, the description
and the picture of the page. A browser cannot read an other site, so a server reads the page.
`remoteUnfurl(server)` of `@inlay-ts/ember` asks `GET <server>/unfurl?url=<address>` for the
preview. The setup agent server (`meet-agent/`) has that path. It reads only public addresses.
The panel checks each preview with `parseLinkPreview` of `@inlay-ts/core`.

### Documents and present mode

The Documents tab lists the documents of the meeting. Each document has a present button. With
`@onOpenDocument`, each document also has an open button. The app shows the document beside the
call:

```ts
const openDocument = (document: MeetingDocument) => opened.add(document.doc)
await render(
  <template>
    <p data-test-opened>{{opened.docs}}</p>
    <MeetingPanel
      @meeting={{meeting}}
      @user='ana'
      @name='Ana Lima'
      @onOpenDocument={{openDocument}}
    />
  </template>,
)
```

When a person presents, the live region of the panel says it, and the Documents tab marks the
presented document. The present button of that document is disabled:

```ts
const panel = new MeetingPanelHarness(ember())
meeting.present({ user: 'ben', name: 'Ben Okafor', document: 'd1', at: Date.now() })
await settled()
await panel.announcement.should.equal('Ben Okafor presents The plan.')
await panel.open('Documents')
await panel.presenting.should.deep.equal(['The plan'])
```

The panel has no presenter block and no follow control. The host app shows the presented
document to the other people, and it has the control that stops a presentation.

Without `@onPresent`, the present button writes the presentation of the user. With
`@onPresent`, the host app decides: it can ask a question first, and it writes the
presentation. `@openDisabled` disables each open button. A host app with a stage sets it while
a different person presents, as the meet page does:

```ts
const present = (document: MeetingDocument) => opened.add(`present ${document.title}`)
await render(
  <template>
    <p data-test-opened>{{opened.docs}}</p>
    <MeetingPanel
      @meeting={{meeting}}
      @user='ana'
      @name='Ana Lima'
      @tab='documents'
      @onOpenDocument={{openDocument}}
      @openDisabled={{onStage}}
      @onPresent={{present}}
    />
  </template>,
)
```

A host app that says the presenter in its own live region gives an empty `presenting` text.

The call view marks the tile of the presenter. `@presenter` is the tile: `local` for the user,
else the id of the peer. The tile gets a frame and the mark "Presenting" (the text
`presentingMark`):

```ts
await render(
  <template>
    <MeetingCall @call={{call}} @name='Ana Lima' @nameOf={{nameOf}} @presenter='ben' />
  </template>,
)
const view = new MeetingCallHarness(ember())
await view.presenting.should.deep.equal(['Ben Okafor'])
await view.presentingMark.should.equal('Presenting')
```

## The transcript

A host or a co-host turns the transcript on with "Record" in the Transcript tab of the panel,
and off with "Stop". Then each person has a notice on each tab, and the live region says the
change. The tab shows each line
with its speaker. "Copy the transcript" writes the lines to the clipboard, or gives the text to
`@onCopyTranscript`.

`<MeetingCall>` makes the lines. With `@transcription`, it runs a transcriber on the microphone
of the user. Each person transcribes only the own microphone. So each line has its speaker, and
no server must hear the call. The transcriber runs only while the transcript is on, the call is
connected and the microphone is not muted. Each final text of the engine becomes a line.

### Choose the engine in configuration

`@transcription` is data: the id of an engine, and its options. A deployment changes the engine
with no change of code.

| `engine`  | What hears the microphone                 | Where the audio goes               |
| --------- | ----------------------------------------- | ---------------------------------- |
| `remote`  | A server of the host, through a WebSocket | The host                           |
| `browser` | The speech recognition of the browser     | A third party (the browser vendor) |
| `whisper` | A Whisper model in the page               | Nowhere: it stays on the device    |
| Your id   | The engine that you register              | You say                            |

`@transcription` can be a list too. The call uses the first engine of the list that starts. An
engine that cannot start, or that ends, gives its place to the next one:

```ts
const transcription: TranscriptionConfig[] = [
  { engine: 'remote', options: { url: 'wss://meet.example.com/speech' } },
  { engine: 'browser', allowThirdParty: true },
  { engine: 'whisper' },
]
```

The notice of the call names the place of the audio of the engine that runs. When no engine of
the list starts, the call view says that the transcript did not start.

The `remote` engine takes the address of your server:

```ts
const remote: TranscriptionConfig = {
  engine: 'remote',
  language: 'en-US',
  options: { url: 'wss://meet.example.com/speech' },
}
transcriberAudio(remote) // 'host'
```

Your server can be a Whisper server, or a proxy to a paid service that keeps the key of the
service. The Inlay repo has a Whisper server in `transcribe/`, with a Dockerfile. The protocol has three parts:

1. The client sends one text frame:
   `{"type":"start","language":"en-US","mimeType":"audio/webm;codecs=opus"}`.
2. The client sends the audio as binary frames, one each 250 ms, in that type.
3. The server sends text frames: `{"text":"Hello","final":true}`. `final` is `false` for a text
   that can change.

The address must be `wss:`. A `ws:` address sends the microphone in clear text, so the engine
accepts it only for `localhost`. When the server closes the connection, the engine stops the
recorder, and the call view says that the transcript did not start.

**The privacy guard.** The meetings plan lets no data of a meeting go to a third party. So an
engine that sends the audio to a third party starts only when the configuration has
`allowThirdParty: true`. Without it, the call view says that the transcript did not start. If
your `remote` server sends the audio to a paid service, set `options.thirdParty` to `true`: the
guard then applies to it. The `browser` engine is always a third party:

```ts
const browser: TranscriptionConfig = { engine: 'browser', allowThirdParty: true }
transcriberAudio(browser) // 'third-party'
```

The `browser` engine does not work in Firefox, which has no speech recognition. Some Chromium
browsers have the interface and no speech service: the engine then gets no sign, and it ends
after 5 seconds, so the next engine of the list can start. It listens to the default microphone
of the browser, not to the microphone that the person chose in the check.

### Whisper on the device

`@inlay-ts/whisper` has the `whisper` engine. Register it one time:

```ts
import { registerWhisperTranscriber } from '@inlay-ts/whisper'

registerWhisperTranscriber()
transcriberAudio({ engine: 'whisper' }) // 'device'
```

The browser gets the model (40 MB or more) on the first use. The text of a sentence comes after
the sentence ends. A phone is slow with the model.

### Show what the engine hears

`<MeetingCall @onTranscriber>` gives the state of the engine of the user: the text that is not
final yet (`hearing`), and `failed` when no engine started. Give that state to
`<MeetingPanel @transcriber>`. The Transcript tab then shows the words while the person speaks,
and a message when the words of the person are not in the transcript.

`<MeetingPanel>` has a block `tabsEnd` for a control of your app at the end of the row of tabs,
for example a button that closes the panel on a phone.

### Write your own engine

An engine is an adapter with a place for the audio (`device`, `host` or `third-party`) and a
`create` function. The transcriber gets the microphone track and gives texts:

```ts
const remove = registerTranscriber('acme-speech', {
  audio: 'host',
  create: () => ({
    start(track, onText) {
      heard = onText
    },
    stop() {
      heard = undefined
    },
  }),
})
```

`start` gets a third argument, `onEnd`. Call it when your engine ends by itself, for example
after an error of its server. The call view then stops the engine and tells the user.

Then the configuration names it:

```ts
const transcription: TranscriptionConfig = { engine: 'acme-speech', language: 'en-US' }
await render(
  <template>
    <MeetingCall
      @call={{call}}
      @name='Ana Lima'
      @meeting={{meeting}}
      @user='ana'
      @transcription={{transcription}}
    />
    <MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' />
  </template>,
)
```

The call view tells the user where the audio goes, and the panel shows the lines:

```ts
const view = new MeetingCallHarness(ember())
const panel = new MeetingPanelHarness(ember())
await panel.open('Transcript')
await panel.toggleTranscript()
await view.transcribing.should.equal(
  'The meeting writes a transcript of your words. The audio goes to the server of the meeting.',
)
heard?.({ text: 'Hello all.', final: true })
await settled()
await panel.transcript.should.deep.equal(['Ana Lima: Hello all.'])
```

## The livery of a host

A host gives its own texts and look to the components, with no fork. `@texts` replaces each text
that it names. `DEFAULT_MEETING_TEXTS` has all the texts. These CSS custom properties change the
look. Each has a Joinery token as its default:

| Property                            | Default (Joinery token) |
| ----------------------------------- | ----------------------- |
| `--inlay-meeting-accent`            | `--primary`             |
| `--inlay-meeting-accent-foreground` | `--primary-foreground`  |
| `--inlay-meeting-radius`            | `--radius`              |
| `--inlay-meeting-font`              | `inherit`               |
| `--inlay-meeting-background`        | `--background`          |
| `--inlay-meeting-tile`              | `--muted`               |
| `--inlay-meeting-foreground`        | `--foreground`          |

```ts
const texts: Partial<MeetingTexts> = { chat: 'Discussion', send: 'Envoyer' }
await render(
  <template>
    <div style='--inlay-meeting-accent: rgb(10, 80, 40); --inlay-meeting-radius: 2px'>
      <MeetingPanel @meeting={{meeting}} @user='ana' @name='Ana Lima' @texts={{texts}} />
    </div>
  </template>,
)
```

A text can have values in braces, for example `{name}`. The component puts in each value as
text, never as markup.

## Accessibility

- Each control is a native button with a name. Enter and Space press it, and Tab goes through
  the controls.
- The switches of the check and of the call view have `aria-pressed`.
- The tabs of the panel are a tab list. The arrow keys move between the tabs.
- The chat is a log with a name. A live region says each new message and each new hand of an
  other person:

```ts
meeting.say({ id: 'b1', user: 'ben', name: 'Ben Okafor', text: 'Hi', at: Date.now() })
await settled()
await panel.announcement.should.equal('Message from Ben Okafor: Hi')
```

The render tests and the stories run axe in each state, in the light and the dark scheme.

## Test it

The tests and the stories use a fake call and fake devices. No test needs a camera or a person.
`MeetingPrejoinHarness` reads the check and joins:

```ts
const check = new MeetingPrejoinHarness(ember())
await check.state.should.equal('ready')
await check.cameras.should.deep.equal(['Front camera'])
await check.join()
```

`MeetingCallHarness` reads the tiles and the controls, and clicks the controls:

```ts
const view = new MeetingCallHarness(ember())
await view.state.should.equal('connected')
await view.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor'])
await view.controls.should.deep.equal([
  'Mute microphone',
  'Turn off camera',
  'Speaker view',
  'More',
  'Leave',
])
```

`MeetingPanelHarness` opens the tabs, sends messages and raises the hand:

```ts
const panel = new MeetingPanelHarness(ember())
await panel.tabs.should.deep.equal([
  'Chat',
  'Hands',
  'Reactions',
  'Agenda',
  'Documents',
  'Transcript',
])
await panel.send('Hello')
await panel.messages.should.deep.equal(['Ana Lima: Hello'])
await panel.open('Hands')
await panel.toggleHand()
await panel.hands.should.deep.equal(['Ana Lima'])
```

## What is not built

- **No real call in the guide yet.** The demo relay carries the signals of a call, but no page
  of the guide connects `meshCall` yet. Across two networks, a call needs a TURN server, which
  the host gives.
- **No server check of the host controls.** Admit, remove and mute are requests in the
  document. The server enforces them in work item WI-B3, which is not built.
- **No LiveKit.** A meeting of more than 4 people shows the full message. LiveKit, self-hosted,
  is planned for larger meetings (WI-B5).
- The panel lists the documents and marks the presented one (WI-B4). The app shows each
  document beside the call, and the presented document to each person. The components do not
  show the document in the call view.
- **The transcript has limits.** The server does not check who writes a line or who turns the
  transcript on (WI-B3). There are no live captions on the video: a text that can change is not
  in the document. The server of `transcribe/` checks only the origin of the page.
- No recording and no background blur.

Nothing in the components calls a third-party meeting service.
