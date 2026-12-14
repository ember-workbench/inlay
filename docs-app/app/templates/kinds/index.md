# Kinds

Each Inlay document has one kind: `board`, `outline`, `code`, `whiteboard`, `slides`, `poll`,
`form`, `map`, `sheet` or `meeting`. The `meeting` kind is a preview (see [Meeting](meeting.md)).
The map `inlay:meta` of the document keeps the kind and the version of the data model. Inlay does
not write names that start with `dovetail:`, because those names are for Dovetail.

## Make a document

`createDoc(handle, kind)` writes the kind into `inlay:meta`, and gives the model of the kind. A
record kind (outline, whiteboard, slides, map) gives the records of the map `records:<kind>`:

```ts
const outline = createDoc(handle, 'outline')
outline.put({ id: 'c1', title: 'Write the PRD' })
```

A board gives the map of its cards (`records:board`), for `board()` of `@inlay-ts/lattice`. A
form gives the map `answers`, for `formAnswers` of `@inlay-ts/formwright`. A poll gives its
`Poll`, and code gives the handle. On a document of the same kind, `createDoc` writes nothing.

`handle` is a Dovetail `DocHandle` on Yjs, Loro or Automerge, or any object with the same
`engine` and `map(name)`.

## Open a document

`openDoc(handle, kind)` checks the kind and the version, and gives the same model:

```ts
const same = openDoc(handle, 'outline')
same.get('c1') // { id: 'c1', title: 'Write the PRD', rank: 'V', parent: null }
```

It throws a `KindError` when the document has a different kind, no kind, or a newer version:

```ts
openDoc(pollHandle, 'board') // throws KindError: The document is a "poll", not a "board".
```

## Capabilities

Some kinds need a capability of the engine. Without it, `createDoc` and `openDoc` throw a
`CapabilityError` with the name of the engine and of the capability.

| Kind     | Capability | Engines            |
| -------- | ---------- | ------------------ |
| `slides` | `tiptap`   | Yjs and Loro       |
| `code`   | `code`     | Yjs (Dovetail 2.0) |

The `CapabilityError` of Inlay has the name and the fields of the Dovetail `CapabilityError`,
but it is a different class. Check `error.name`, not `instanceof`.
