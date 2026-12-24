# Meeting

A meeting document keeps the shared parts of a call: the agenda, the chat, the transcript, the
raised hands, the reactions, the documents of the meeting, the roles and the requests of the hosts. The call
carries the audio, the video and the screen. **Media is never in the document.**

**This kind is a preview.** It is on the meeting branch, not in a release on npm. ADR 0006
(`docs/adr/0006-meeting-kind.md`) records it, and its status is "proposed". The page
[Meeting components](meeting-components.md) shows the call view, and what is not built yet.

## Make a meeting

`createDoc(handle, 'meeting')` gives the `Meeting` of a meeting document. `openDoc(handle,
'meeting')` gives the same model. The kind needs no capability of the engine:

```ts
const meeting = createDoc(handle, 'meeting')
meeting.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
```

`setup` writes the title and the tenant id into `meeting:info`, and makes `ana` the host. The
tenant id is on the document, and each record of the document is of that tenant. Each map name
starts with `meeting:`.

## The agenda

The agenda is a list of ranked records, as an outline with no children. Each item has a title
and a `done` flag:

```ts
meeting.addAgendaItem({ id: 'a1', title: 'News' })
meeting.addAgendaItem({ id: 'a2', title: 'Plans' })
meeting.setAgendaDone('a1', true)
meeting.agendaItems().map(item => item.title) // ['News', 'Plans']
```

`moveAgendaItem`, `renameAgendaItem` and `removeAgendaItem` change an item.

## The chat

The chat keeps one key for each message. A message is plain text, with a limit of 2000
characters (`CHAT_LIMIT`). `say` throws for an empty message:

```ts
meeting.say({ id: 'm1', user: 'ana', name: 'Ana Lima', text: 'Hello', at: 1000 })
meeting.messages() // [{ id: 'm1', user: 'ana', name: 'Ana Lima', text: 'Hello', at: 1000 }]
```

The order is the time `at` of the writer, then the id. So two messages at the same time keep one
order on each peer. A peer with a wrong clock puts its messages in a wrong place.

A message can have a `document`: the id of a document of the meeting. The panel shows that
message as a card, with a button that opens the document.

## The transcript

The transcript keeps one key for each line: a sentence of one person, as plain text. A line has
the fields of a chat message, and a limit of 2000 characters (`TRANSCRIPT_LIMIT`). A host or a
co-host turns the transcript on. `addLine` throws while it is off:

```ts
meeting.setTranscribing('ana', true)
meeting.addLine({ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Hello all.', at: 1500 })
meeting.transcript() // [{ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Hello all.', at: 1500 }]
```

`transcribing()` is the switch. It is in the document, so each person sees that the meeting
writes the words down. The lines stay when the transcript goes off. The switch is a client
check, as each host control is (WI-B3).

The document has the text only. A transcriber makes the text from the microphone of each
person: see [Meeting components](meeting-components.md).

## Raised hands

The key of a hand is the user id. So a user has one hand, also after two offline writes:

```ts
meeting.raiseHand({ user: 'ben', name: 'Ben Okafor', at: 2000 })
meeting.hasHand('ben') // true
meeting.lowerHand('ben')
```

## Reactions

A reaction is an id of a fixed list (`REACTIONS`): `thumbs-up`, `clap`, `laugh`, `heart`,
`party` and `surprise`. So a peer cannot write markup into a reaction. The key is the user id,
and a new reaction replaces the old one:

```ts
meeting.react({ user: 'ben', name: 'Ben Okafor', reaction: 'clap', at: 1000 })
meeting.reactions(5000) // [{ user: 'ben', name: 'Ben Okafor', reaction: 'clap', at: 1000 }]
meeting.reactions(11000) // []: a reaction shows for REACTION_MS (10 s)
```

`reactions(now)` uses the clock of the reader. Only the user writes or clears its own key
(`clearReaction`). So the map has one key at most for each person, and it needs no clean-up job.

## Documents in the meeting

The meeting keeps the id and the kind of each other Inlay document that is open in it:

```ts
meeting.openDocument({ id: 'd1', doc: 'plan-2027', kind: 'board', title: 'The plan' })
meeting.documents().map(document => document.kind) // ['board']
```

A meeting cannot open in a meeting. The host app shows a document beside the call.

### Present a document

A person can present an open document (work item WI-B4). The meeting keeps one presenter, in
the map `meeting:present`. The host app shows the presented document to the other people:

```ts
meeting.present({ user: 'ana', name: 'Ana Lima', document: 'd1', at: 2500 })
meeting.presentation() // { user: 'ana', name: 'Ana Lima', document: 'd1', at: 2500 }
meeting.stopPresenting('ana')
```

`document` is the id of the record in `meeting:documents`. A new presenter replaces the old one.
When two people present at the same time, each peer shows the same presenter. `stopPresenting`
takes the id of the presenter, and does nothing for a different person. When the document
closes, the presentation ends.

The meeting does not know who is in the call. A host app that sees that the presenter is no
longer in the call stops the presentation with the id of the presenter. The meet page does this.

On the meet page, a presentation puts each other person on a stage: the presented document
shows in the place of the workspace, and only the presenter can change it. A slides document
shows the slide and the pointer of the presenter. Each other kind shows its content, and each
person scrolls on their own.

## Roles and requests

A role is `host` or `cohost`. A person with no role is a guest. A host gives a role, and a host
or a co-host writes a request to `admit`, `remove` or `mute` a person:

```ts
meeting.setRole('ana', 'ben', 'cohost')
meeting.request('ben', { id: 'r1', type: 'mute', target: 'chi', at: 3000 })
meeting.requestsFor('chi') // [{ id: 'r1', type: 'mute', target: 'chi', by: 'ben', at: 3000 }]
```

The client refuses a request from a guest:

```ts
meeting.request('chi', { id: 'r2', type: 'remove', target: 'ben', at: 3000 }) // throws
```

**The host controls are advisory.** The role check is a check in the client only, as for a
poll. A client can write each value into the document. A request does nothing by itself: the
client of the target can show it, and the person decides. The server enforces the host controls
in work item WI-B3 (knock and admit, and the auth hook). WI-B3 is not built. Do not make a
meeting public before it is.

## Engines

The conformance suite of the meeting runs on Yjs, Loro and Automerge. `onChange(listener)` calls
the listener at each change of each map, local or merged.
