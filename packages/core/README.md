# @inlay-ts/core

Records with a string rank and the tree read rule of Inlay. The package has no runtime
dependency.

```ts
import { records } from '@inlay-ts/core'

const items = records(handle.map('records:outline'))
items.put({ id: 'a', title: 'Plan' })
items.put({ id: 'b', title: 'Build' }, { after: 'a' })
items.move('b', { parent: 'a' })
items.children('a') // [{ id: 'b', title: 'Build', rank: 'V', parent: 'a' }]
```

- A record is a JSON object with an `id`, a `rank` and a `parent`, in one value of a map. The
  map is a `RecordMap`: `get`, `set`, `delete`, `entries` and `onChange`. A Dovetail
  `SharedMap` is a `RecordMap`.
- `rankBetween(before, after)` gives a string rank between two ranks. It does not run out.
- Records with the same parent sort by rank, then by id.
- A record with a deleted parent shows under the root. In a parent loop, the record with the
  smallest id shows under the root.

`slideField(id)` gives the Tiptap field `slide:<id>` of the body of a slide.

`Poll` keeps a question, its options and one vote for each user, in the maps `poll:<id>` and
`votes:<id>`. A poll is not a secure ballot: a client can write a vote with the id of a
different user.

`Meeting` is the model of the `meeting` kind ([ADR 0006](../../docs/adr/0006-meeting-kind.md)):
the title and the tenant id, a ranked agenda, the chat (text only, in the order of time), one
raised hand and one reaction for each user, the documents that are open in the meeting, the
person who presents one of them, the roles and the requests of the hosts. Media is never in the document. A host request (admit,
remove, mute) is only a request: the server does not enforce it yet (work item WI-B3).

`MemoryMap` and `MemoryAwareness` are a map and an awareness in memory, with no CRDT engine, for
tests, stories and documents that only one client edits.

[ADR 0001](../../docs/adr/0001-record-documents.md) records the decisions.

MIT licence.
