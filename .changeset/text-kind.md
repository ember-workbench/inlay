---
'@inlay-ts/core': minor
'@inlay-ts/ember': patch
---

`@inlay-ts/core` has a `text` kind for a rich text document: `createDoc(handle, 'text')` gives the
handle, and the engine must have the `tiptap` capability. A meeting can open a document of this
kind. In `MeetingPanel`, the label of the agenda form has more room above its field.
