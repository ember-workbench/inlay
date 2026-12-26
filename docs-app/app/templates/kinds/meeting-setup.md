# Meeting Setup

The setup page of a meeting, `<MeetingSetup>`, makes a meeting before the first person joins. The
host gives the name, the time, the agenda with minutes, the documents and the livery. "Open the
room" writes them into the [meeting](meeting.md) document. The guest then opens a room that has
the title, the time, the agenda and the documents, in the colours of the host.

**This page is a preview.** The components are on the meeting branch, not in a release on npm.

The page has two modes:

- **With the agent:** the conversation only, in one column. After an answer that fills a field,
  the interview shows the meeting so far. "Check the meeting" shows the summary and what the
  guest sees.
- **By hand:** the form (name, date, start, length, time zone, agenda, documents), what people see
  when they open the link, and the look in one line.

The interview and the form write one draft, a `SetupDraft`. A change in one shows in the other.

The agent is optional. Without `@agent`, the page has no interview and no mode switch: the host
fills the form by hand. With `@library`, the documents part of the form has
a control that links an existing document of the host, as the agent does; without it, the form
only makes new, empty documents. With an agent, "With the agent" and "By hand" switch
between the two.

The look is one line, for example "Inlay default". "Change" shows its fields: the brand name, the
three main colours, and a field for pasted hex codes. "More choices" has the text on the main
colour, the video tile, the corners, the font, and "Reset to the default".

## Render the page

`ScriptedSetupAgent` reads a message as a person writes it: the name, the day and the time, the
length, the time zone, the agenda, the documents and the colours, in any order. A typo in a month
name is accepted ("Janaury"). The agent asks only for what is missing. It reads with fixed rules,
calls no model and needs no network. `library` is the list of the Inlay documents that the meeting can link.
`zone` is the time zone at the start. Without it, the draft has the time zone of the browser.

```gts
const library: LibraryDocument[] = [
  { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
]
const draft = new SetupDraft({ zone: 'America/New_York' })
const agent = new ScriptedSetupAgent({ library, today: '2026-12-17' })
await render(
  <template><MeetingSetup @draft={{draft}} @agent={{agent}} @library={{library}} /></template>,
)
```

`MeetingSetupHarness` of `@inlay-ts/test-support` drives the page. An answer goes in the box
under the interview. Items of the agenda are separated by commas, semicolons or new lines (Shift
and Enter):

```ts
const setup = new MeetingSetupHarness(ember())
await setup.answer(
  'Q1 planning, Thursday 14 January at 10 for 45 minutes, Eastern time.\n' +
    'Agenda: review of Q4 numbers 10 min, hiring plan 15, next steps',
)
await setup.summary.should.contain('Name Q1 planning')
await setup.summaryItems.should.deep.equal([
  'Review of Q4 numbers 10 min',
  'Hiring plan 15 min',
  'Next steps 5 min',
])
await setup.progress.should.equal('Ready to check')
// The agent asks only for what is missing: the documents, then the colours.
await setup.answer('no')
await setup.answer('no')
await setup.checkMeeting()
await setup.step.should.equal('check')
```

## The agent is a port

The interview is an interface, `SetupAgent`. An agent takes each message of the host (with its
images, when the agent reads images), fills fields and proposes a livery from dropped colours.
Over the interview, the page shows what the meeting still needs: the name, the time and the
agenda. It fills the fields only through `SetupFill`:
the same functions that the form calls. So an agent can do nothing that the host cannot do in the
form.

This agent has one question:

```ts
/**
 * An agent with one question. It fills the name, through the functions of the form. A
 * `summary` entry shows the meeting so far in the interview.
 */
class NameAgent implements SetupAgent {
  readonly questions = 1
  @tracked answered = 0
  @tracked transcript: readonly SetupEntry[] = [
    { id: 1, from: 'agent', text: 'What is the name of the meeting?' },
  ]

  question() {
    return this.answered === 0 ? 'What is the name of the meeting?' : undefined
  }

  answer(text: string, fill: SetupFill) {
    fill.setName(text)
    this.answered = 1
    this.transcript = [
      ...this.transcript,
      { id: 2, from: 'person', text, filled: 'Filled: Name' },
      { id: 3, from: 'summary', text: '' },
    ]
    return Promise.resolve()
  }

  drop(colours: readonly string[], fill: SetupFill) {
    fill.dropColours(colours)
    return Promise.resolve()
  }
}
```

## An agent that calls a model

`RemoteSetupAgent` is the same port with a model. It sends each message to the setup agent server
(`meet-agent/` in the repo, ADR 0011), with the conversation, the draft and the images of the
message. The server runs a Claude tool loop and streams the reply and the changes. The page
applies each change through `SetupFill`, so the checks of the form apply, and the contrast check
of the livery too.

```ts
const agent = new RemoteSetupAgent({
  url: 'https://agent.example.com',
  library,
  // The page sends each turn with this function. The default is the fetch of the browser.
  fetch: agentServer,
})
```

The host can type in any order and in their own words, give the address of a site for the
livery, or drop, paste or add a screenshot. The page counts the main colours of an image and
sends them with the image. When the server is not there, refuses or fails, the agent says so and
continues with `ScriptedSetupAgent`. The server keeps the API key, so a page never has it.

## Talk to the agent

With `@transcription` and `@devices`, the composer has "Talk to the agent" (ADR 0012). The host
talks; the engines of the transcript make the text, as in the call, and after a pause of 1.2 s
the text goes to the agent as one message. The page reads the reply aloud with the speech of the
browser. `@speaker` replaces it, and `null` reads nothing.

```gts
// The engines of the transcript, in order, as the call takes them.
const transcription = [
  { engine: 'remote', options: { url: 'wss://transcribe.example.com' } },
  { engine: 'browser', allowThirdParty: true },
]
// The microphone. A page passes `navigator.mediaDevices`.
const devices = navigator.mediaDevices
await render(
  <template>
    <MeetingSetup
      @draft={{draft}}
      @agent={{agent}}
      @transcription={{transcription}}
      @devices={{devices}}
    />
  </template>,
)
```

While the agent works or speaks, the page takes no speech, so the microphone does not send the
reply back. The big button mutes the microphone, stops the agent, or skips the rest of a reply.
The page says where the voice goes. "Type instead" ends Talk.

In the conversation only the conversation scrolls: the header and the composer stay. While the
agent works, each step shows with a spinner, and "Stop" ends the turn. When the host has scrolled
up, "New reply" goes to the end.

## The livery

A livery is the look and the texts of the meetings of one tenant (DEC-9), as data: `Livery` of
`@inlay-ts/core`. It has seven values: the accent, the text on the accent, the background, the
text, the video tile, the corners and the font. The livery has one accent only.

- `proposeLivery(colours, base)` gives each dropped colour a role. The accent is the first colour
  that passes with white text (4.5:1). A very light or a very dark colour is the background. A
  colour that is not used shows why: white text on it is under 4.5:1, or the livery has an accent.
- `contrast(a, b)` is the WCAG contrast ratio of two colours.
- `themeFile(livery)` writes the theme file, `livery/<tenant>.css`. The meeting components read
  its `--inlay-meeting-*` custom properties. A value that could end a declaration is refused. The
  setup page does not show the file: the host of one meeting does not need it. The
  [demo](../demos/meeting-setup.md) shows it below the page.

```ts
const proposal = proposeLivery(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
const roles = proposal.drops.map(drop => `${drop.hex} ${drop.role}`)
const ratio = contrast('#ffffff', proposal.livery.accent).toFixed(1)
const file = themeFile(proposal.livery)
```

This is a theme file:

```css
/* livery/acme-legal.css · tenant acme-legal */
:root {
  --inlay-meeting-accent: #1e3a5f;
  --inlay-meeting-accent-foreground: #ffffff;
  --inlay-meeting-background: #fbf8f3;
  --inlay-meeting-foreground: #1b2430;
  --inlay-meeting-tile: #ece6da;
  --inlay-meeting-radius: 3px;
  --inlay-meeting-font: Georgia, serif;
}
```

## Open the room

`openRoom` calls `Meeting.setup` with the title, the tenant, the host and the time. Then it writes
the agenda with minutes and the documents. A document is an Inlay document that exists, or a new
empty document that `createDocument` makes. The page does not read outside files.

```ts
const meeting = memoryMeeting()
await openRoom(meeting, draft.preset(), {
  host: 'ana',
  // Makes a new, empty Inlay document and gives its id. No outside file is read.
  createDocument: (kind, title) => Promise.resolve(`${kind}:${title}`),
})
```

`<MeetingSetup>` does this for "Open the room" when it has `@meeting`, `@user` and
`@createDocument`. Then it calls `@onOpenRoom` with the preset. Without `@meeting`, it only calls
`@onOpenRoom`, and the host app opens the room and calls `openRoom` itself.

`openRoom` also writes the livery of the preset into the meeting (`Meeting.setLivery`). It checks
the livery first: for a livery that a room does not keep, it throws before it makes a document.

A room on a relay keeps a limited number of documents. `@maxDocuments` is the most documents that
the setup can have. At that count, the form adds no more documents and says why. "Open the room"
waits while the meeting has more documents, for example from an agent.

## The livery of a room

The livery of a deployment is one theme file (DEC-9). A room can also keep its own livery, in the
key `livery` of `meeting:info`: the brand, the five colours, the corners and the font. The page of
each guest reads it with `Meeting.livery()` and puts it in a style with `liveryStyle`:

```ts
// The page of each guest: the livery of the room, or undefined.
const livery = meeting.livery()
const style = livery ? liveryStyle(livery) : ''
```

Each person can write the meeting document, and the page puts these values in a style. So
`Meeting.livery()` reads only:

- hex colours `#rrggbb`,
- the corners of the setup page (`ROOM_RADII`) and its fonts (`ROOM_FONTS`),
- a brand of plain text, up to `ROOM_BRAND_LIMIT` (60) characters, with no control character.

When one value is not valid, it gives no livery, and the page keeps its own look.
`Meeting.setLivery` refuses the same values. `roomLiveryValue` and `roomLivery` do the same checks
on a value with no meeting.

## On the meet page

The start screen of the meet page (`https://meet.inlay.ember-workbench.dev`) has two choices,
"Start now" and "Plan one", and a box: "Or describe it". A message
in the box opens `<MeetingSetup>` with that message as the first answer to `ScriptedSetupAgent`.
"By hand" shows the form. It has no library of documents, so the agent makes new documents only. "Open the
room" makes a new room on the demo relay and writes the setup into its meeting. A new document of
the setup is a document of the room, as the workspace makes it. The relay keeps 16 documents in a
room with its meeting, so the setup has up to 15 documents. Then the camera check shows, with the
name and the time of the meeting, in the livery of the setup. The link of the page is the link to
send: each guest sees the name, the time, the agenda, the documents and the livery.

## The room

Three components show what the setup page wrote:

- `<MeetingHeader>`: the mark and the brand of the livery, the title, the time, and the minutes
  left while the meeting runs.
- `<MeetingPrejoin @meeting>`: the title is the heading of the screen, and the time is below it.
- `<MeetingPanel>`: the minutes of each agenda item, the total, and the mark "Now" on the first
  item that is not done.

`<MeetingCall @fill={{true}}>` takes the height of its container, so the tiles share the room.

## Try it

The [meeting setup demo](../demos/meeting-setup.md) is the page, live, with the room below it.
