# 0019: A code document has files

Status: proposed (2026-12-26). The maintainer approved the design of the code document (finding 1 of
`doc-code`) and the dependency on `@lezer/highlight`. The form of the data below is for his review.

## Context

A code document was one text with the name `code`. The demo of the guide had a second text,
`file:math.js`, with a list of the two files in the code of the page. So a person saw an import of a
file that the meet page did not show, and nobody could add a file.

## Decisions

- **A file is a record in `records:files`.** A record has a `name` and the name of its `text`. Two
  people who add a file at the same time have two records, and a new name changes one field (ADR
  0013), so it merges with a move of the file. The order of the records is the order of the tabs.
- **The content is a text of the document**, `file:<id>`. It merges character by character, as
  before. The id is unique, so two files with the same name have two contents.
- **The first text is always a file.** The text `code` shows as `main.js`, or as `untitled` when it
  is empty. A document from an older version opens with no write: the app adds the record only when a
  person gives the file a new name. The second file of the old demo shows in the same way.
- **A peer is not trusted.** A record can point only to `code` or to a text whose name starts with
  `file:`, so it cannot open a different part of the document as code.
- **The version of the kind stays the same.** An older version opens a new document and shows its
  first file. It does not show the other files, and it does not change them.
- **The awareness has the file of each person** in the field `view`, so a tab shows who is in a file.
- **No delete.** A delete of a file also takes the text that a different person writes at that time.
  The design has no control for it, so this decision waits.

## Consequences

- `CodeFiles` of `@inlay-ts/core` reads and writes the files. `codeLook` of
  `@inlay-ts/codemirror/look` has the line numbers, the active line and the four colours.
- `@inlay-ts/codemirror` gets the dependencies `@codemirror/language`, `@codemirror/lang-javascript`
  and `@lezer/highlight`. An app that does not import `./look` does not load them.

## Confirmation

- `packages/conformance/suite/code-files.ts`: two documents add and rename files at the same time,
  an older document opens with no write, and a bad record of a peer does not show.
- `docs-app/tests/integration/code-app-test.gts` and `docs-app/e2e/code-app.spec.ts`: the tabs, the
  initials, the line numbers and the contrast of the colours.
