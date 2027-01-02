# @inlay-ts/codemirror

## 0.15.1

No changes in this release.

## 0.15.0

No changes in this release.

## 0.14.1

No changes in this release.

## 0.14.0

### Minor Changes

- ff66c78: A code document has files, and an editor has a look.

  - `CodeFiles` of `@inlay-ts/core` lists, adds and renames the files of a code document. A document
    from an older version opens with its text as `main.js`.
  - `codeLook` of the new entry `@inlay-ts/codemirror/look` has line numbers, the active line, four
    colours for JavaScript and TypeScript in the light and the dark scheme, and the first name of a
    person at the caret, which goes 2 seconds after the last key. The entry adds the dependencies
    `@codemirror/language`, `@codemirror/lang-javascript` and `@lezer/highlight`.
  - The styles of `<Inlay::Code>` are in the file of the component, and `CodeFilesHarness` reads the
    tabs of the files.

## 0.13.0

No changes in this release.

## 0.12.0

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

No changes in this release.

## 0.6.0

No changes in this release.

## 0.5.0

No changes in this release.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Minor Changes

- 192a4ef: Co-edited code (FR-4). `codeSync(handle)` of `@inlay-ts/codemirror` binds CodeMirror 6 to the
  text `code` of a Yjs document (`DocHandle.text` of Dovetail 2.0), with the remote cursors of the
  awareness. `mountCode(handle)` makes the editor for `<Code>` of `@inlay-ts/ember`, which shows
  the `CapabilityError` on Loro and Automerge. `CodeHarness` reads the editor.
  `pipeAwareness` of `@inlay-ts/conformance` sends the awareness states between two documents.
