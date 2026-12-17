# Meeting Setup

The setup page of a meeting, `<MeetingSetup>`, makes a meeting before the first person joins. The
host gives the name, the time, the agenda with minutes, the documents and the livery. "Open the
room" writes them into the [meeting](meeting.md) document. The guest then opens a room that has
the title, the time, the agenda and the documents, in the colours of the host.

**This page is a preview.** The components are on the meeting branch, not in a release on npm.

The page has three columns:

| Column               | What it has                                                               |
| -------------------- | ------------------------------------------------------------------------- |
| Interview            | The questions of an agent and the answers. "By hand" hides it.            |
| This meeting, Livery | The form: name, date, start, length, time zone, agenda, documents, livery |
| What the guest sees  | A preview of the room, and the theme file of the livery                   |

The interview and the form write one draft, a `SetupDraft`. A change in one shows in the other at
once.

The agent is optional. Without `@agent`, the page has no interview and no mode switch: the host
fills the form and the livery card by hand. With `@library`, the documents part of the form has
a control that links an existing document of the host, as the agent does; without it, the form
only makes new, empty documents. With an agent, "With the agent" and "By hand" switch
between the two. The livery card works the same in each mode: the brand name, pasted hex codes,
a colour input for each colour, the corners, the font, and "Reset to the default".

## Render the page

`ScriptedSetupAgent` asks five questions. It reads the answers with fixed rules. It calls no model
and needs no network. `library` is the list of the Inlay documents that the meeting can link.

```gts
const library: LibraryDocument[] = [
  { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
]
const draft = new SetupDraft()
const agent = new ScriptedSetupAgent({ library, today: '2026-12-17' })
await render(
  <template><MeetingSetup @draft={{draft}} @agent={{agent}} @library={{library}} /></template>,
)
```

`MeetingSetupHarness` of `@inlay-ts/test-support` drives the page. An answer goes in the box
under the interview. A new line in an answer (Shift and Enter) separates the agenda items:

```ts
const setup = new MeetingSetupHarness(ember())
await setup.answer('Q1 planning')
await setup.answer('Thursday 14 January at 10, for 45 minutes. Eastern time.')
await setup.answer('Review of Q4 numbers, 10 min\nHiring plan, 15\nNext steps')
await setup.name.should.equal('Q1 planning')
await setup.date.should.equal('2027-01-14')
await setup.total.should.equal('30 of 45 min')
await setup.fit.should.equal('15 min free')
await setup.progress.should.equal('3 of 5 answered')
```

## The agent is a port

The interview is an interface, `SetupAgent`. An agent asks a question, takes an answer, fills
fields and proposes a livery from dropped colours. It fills the fields only through `SetupFill`:
the same functions that the form calls. So an agent can do nothing that the host cannot do in the
form.

This agent has one question:

```ts
/** An agent with one question. It fills the name, through the functions of the form. */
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
    this.transcript = [...this.transcript, { id: 2, from: 'person', text, filled: 'Filled: Name' }]
    return Promise.resolve()
  }

  drop(colours: readonly string[], fill: SetupFill) {
    fill.dropColours(colours)
    return Promise.resolve()
  }
}
```

An agent that calls a model is a different implementation of the same port. It is not in Inlay.

## The livery

A livery is the look and the texts of the meetings of one tenant (DEC-9), as data: `Livery` of
`@inlay-ts/core`. It has seven values: the accent, the text on the accent, the background, the
text, the video tile, the corners and the font. The livery has one accent only.

- `proposeLivery(colours, base)` gives each dropped colour a role. The accent is the first colour
  that passes with white text (4.5:1). A very light or a very dark colour is the background. A
  colour that is not used shows why: white text on it is under 4.5:1, or the livery has an accent.
- `contrast(a, b)` is the WCAG contrast ratio of two colours.
- `themeFile(livery)` writes the theme file, `livery/<tenant>.css`. The meeting components read
  its `--inlay-meeting-*` custom properties. A value that could end a declaration is refused.

```ts
const proposal = proposeLivery(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
const roles = proposal.drops.map(drop => `${drop.hex} ${drop.role}`)
const ratio = contrast('#ffffff', proposal.livery.accent).toFixed(1)
const file = themeFile(proposal.livery)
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
`@createDocument`. Then it calls `@onOpenRoom` with the preset.

## The room

Three components show what the setup page wrote:

- `<MeetingHeader>`: the mark and the brand of the livery, the title, the time, and the minutes
  left while the meeting runs.
- `<MeetingPrejoin @meeting>`: the title and the time above the camera check.
- `<MeetingPanel>`: the minutes of each agenda item, the total, and the mark "Now" on the first
  item that is not done.

`<MeetingCall @fill={{true}}>` takes the height of its container, so the tiles share the room.

## Try it

The [meeting setup demo](../demos/meeting-setup.md) is the page, live, with the room below it.
