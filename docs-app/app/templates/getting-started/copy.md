# Copy the source

Use the Inlay packages from npm, or copy their source into your app and own it. The `inlay` CLI
of `@inlay-ts/cli` copies a component or a binding, as the `add` command of shadcn/ui does.

```bash
npx @inlay-ts/cli add outline
```

```text
Created app/inlay/components/inlay/outline.gts
Created app/inlay/attach.ts
Created app/inlay/ink.ts
Created app/inlay/outline.css
```

The CLI writes the outline into `app/inlay/`. It also writes each file that the outline imports, for
example its styles. The copies keep the folders of the package,
so a relative import in a copy finds the other copies. Then the CLI installs the npm packages
that the copies import, with the package manager of your lockfile.

Import a copy from your app by its path, for example
`my-app/inlay/components/inlay/outline.gts`.

## The parts

`npx @inlay-ts/cli list` shows the names. `--all` copies all the parts.

| Part                | What it is                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| `outline`           | `<Outline>` of `@inlay-ts/ember` ([Outline](../kinds/outline.md)).                                   |
| `poll`              | `<Poll>` of `@inlay-ts/ember` ([Poll](../kinds/poll.md)).                                            |
| `slides`            | `<Slides>` and the follow statechart ([Slides](../kinds/slides.md)).                                 |
| `presence-ring`     | `<PresenceRing>` ([Presence](../kinds/presence.md)).                                                 |
| `meeting-prejoin`   | `<MeetingPrejoin>`, the check before a call ([Meeting Components](../kinds/meeting-components.md)).  |
| `meeting-call`      | `<MeetingCall>`, the call view ([Meeting Components](../kinds/meeting-components.md)).               |
| `meeting-panel`     | `<MeetingPanel>`, the side panel ([Meeting Components](../kinds/meeting-components.md)).             |
| `meeting-header`    | `<MeetingHeader>`, the top of a room ([Meeting Setup](../kinds/meeting-setup.md)).                   |
| `meeting-setup`     | `<MeetingSetup>`, the setup page of a meeting ([Meeting Setup](../kinds/meeting-setup.md)).          |
| `booking-page`      | `<BookingPage>`, the public booking page ([The public page](../booking/public-page.md)).             |
| `drive`             | `<Drive>`, the screen of the files, with `drive.css` ([The Drive](../storage/drive.md)).             |
| `code`              | `<Code>`, the frame of the code editor ([Code](../kinds/code.md)).                                   |
| `board-card`        | `<BoardCard>`, the content of a card of a board, with `board.css` ([Board](../kinds/board.md)).      |
| `board-lane-header` | `<BoardLaneHeader>`, the title of a lane of a board ([Board](../kinds/board.md)).                    |
| `map-follow`        | `<MapFollow>` and the follow statechart ([Map](../kinds/map.md)).                                    |
| `map-tools`         | `<MapTools>`, the draw tools and the features card. Use it in `map-follow` ([Map](../kinds/map.md)). |
| `lattice`           | The board binding, `@inlay-ts/lattice` ([Board](../kinds/board.md)).                                 |
| `lattice-sheet`     | The sheet binding, `@inlay-ts/lattice/sheet` ([Sheet](../kinds/sheet.md)).                           |
| `codemirror`        | The CodeMirror binding, `@inlay-ts/codemirror` ([Code](../kinds/code.md)).                           |
| `formwright`        | The form binding, `@inlay-ts/formwright` ([Form](../kinds/form.md)).                                 |
| `spline`            | The whiteboard binding, `@inlay-ts/spline` ([Whiteboard](../kinds/whiteboard.md)).                   |
| `meridian`          | The map binding, `@inlay-ts/meridian` ([Map](../kinds/map.md)).                                      |

The core (`@inlay-ts/core`) is not a part. The copies install it from npm, so that a copy reads
and writes the same records as the packages on npm.

## What you get

- **The source of this version.** Each release of Inlay publishes a release of the CLI with the
  same version. The CLI has the source of that release.
- **`inlay.json`.** The first `add` writes it: the folder of the copies, and a hash of each file
  that it wrote. Commit it with the copies.
- **TypeScript.** The copies are `.gts` and `.ts` files. Your app needs TypeScript and
  `@babel/plugin-transform-typescript`.
- **The CSS of Joinery.** The copies of the components use the components and the CSS tokens of
  Joinery. Import `@ember-joinery/ember/tokens.css`, a theme and
  `@ember-joinery/ember/joinery.css` one time in your app.
- **The same test selectors.** A copy keeps its `data-test-inlay-*` attributes, so the harnesses
  of `@inlay-ts/test-support` find your copies. See [Testing](testing.md).

A copy of `map-follow` imports `@inlay-ts/meridian` from npm. To use it with your copy of the
`meridian` binding, change that import to your copy.

## Update a copy

Run `add` again with the new version. The CLI updates each copy that you did not change. It
does not overwrite a copy that you changed: it asks, or it keeps your file and tells you.

```bash
npx @inlay-ts/cli@latest add outline --dry-run            # the files that change
npx @inlay-ts/cli@latest add outline --diff outline.gts   # the change to one file
npx @inlay-ts/cli@latest add outline --overwrite          # use the new version
```

| Option          | What it does                                                       |
| --------------- | ------------------------------------------------------------------ |
| `--path <path>` | The folder of the copies. The default is `app/inlay`.              |
| `--cwd <cwd>`   | The folder of your app. The default is the current folder.         |
| `--yes`         | Do not ask. Files that you changed stay as they are.               |
| `--overwrite`   | Overwrite the files that exist.                                    |
| `--dry-run`     | Show the changes, and write nothing.                               |
| `--diff [file]` | Show the diffs: the first five changed files, or the named file.   |
| `--view [file]` | Show the files of this version: the first five, or the named file. |
