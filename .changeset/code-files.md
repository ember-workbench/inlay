---
'@inlay-ts/core': minor
'@inlay-ts/codemirror': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

A code document has files, and an editor has a look.

- `CodeFiles` of `@inlay-ts/core` lists, adds and renames the files of a code document. A document
  from an older version opens with its text as `main.js`.
- `codeLook` of the new entry `@inlay-ts/codemirror/look` has line numbers, the active line, four
  colours for JavaScript and TypeScript in the light and the dark scheme, and the first name of a
  person at the caret, which goes 2 seconds after the last key. The entry adds the dependencies
  `@codemirror/language`, `@codemirror/lang-javascript` and `@lezer/highlight`.
- The styles of `<Inlay::Code>` are in the file of the component, and `CodeFilesHarness` reads the
  tabs of the files.
