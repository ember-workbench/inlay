# Board: the design reference

The design of the Inlay board: the lanes, the cards and the motion of a drag.

- `Main.dc.html`: the board. Its inline styles are the source of each size, colour and space.
  Its style sheet has the motion values, and its script shows the behavior.

The `.dc.html` file is from a design canvas. It does not run in this repo.

## Where the design is built

| Part                        | File                                                          |
| --------------------------- | ------------------------------------------------------------- |
| The gap and the drag states | `LatticeBoard` of `@ember-lattice/ember` (`@dropPlace='gap'`) |
| The look and the motion     | `packages/ember/src/board.css` (`@inlay-ts/ember/board.css`)  |
| The card                    | `<Inlay::BoardCard>` (`packages/ember`)                       |
| The lane title              | `<Inlay::BoardLaneHeader>` (`packages/ember`)                 |

All the boards use these files: the board demo and the Board app (`demo/rich.gts`), the board in
a meeting (`demo/meeting.gts`, `demo/meet-document.gts`), the live demo of the landing page and
the story "Inlay/Board/Two boards".

## The pictures

`compare.mjs` writes the markup of `Main.dc.html` with the sample of its script as plain HTML, so
the picture of the design is from the design file itself. It takes a picture of the first board
of the story at the same size, and it counts the pixels that are different. The story has the
sample of the design. The script needs the stories page and the guide, for example
`pnpm --filter test-app build:jig` with a file server on `test-app/dist-jig`, and
`pnpm --filter docs-app start`:

```bash
node docs/design/board/compare.mjs http://localhost:4310/jig/ http://localhost:5199
```

| Picture                             | What it shows                                              |
| ----------------------------------- | ---------------------------------------------------------- |
| `<size>-<scheme>.design.png`        | The lanes of the design. `desktop` is 1280 px wide (the    |
|                                     | artboard), `phone` is 390 px wide.                         |
| `<size>-<scheme>.built.png`         | The board of the story, at the same size.                  |
| `<size>-<scheme>.diff.png`          | The pixels that are different, in red.                     |
| `desktop-<scheme>-drag.design.png`  | The design with a drag in progress.                        |
| `desktop-<scheme>-drag.built.png`   | The story with the same drag, by a real pointer.           |
| `app-<size>-<scheme>.built.png`     | The Board app of the guide (`/demos/board`).               |
| `hero-<size>-<scheme>.built.png`    | The live demo of the landing page (`/#hero`).              |
| `meeting-<size>-<scheme>.built.png` | The board that a person presents in a meeting.             |
| `lifted-<board>.before.png`         | A card lifted straight down, before the fix of 2026-12-22: |
|                                     | the card tilts and its shadow stops at the board.          |
| `lifted-<board>.after.png`          | The same drag after the fix. `story` is the story, `app`   |
|                                     | is the Board app. `e2e/tests/board.spec.ts` takes them.    |

Playwright is not a dependency of the repo. The script uses the Playwright of the machine. The
design loads Inter from a font service, and the script does not use the network. So the script
gives the design page the font files of `@fontsource-variable/inter`, the files that the board
loads, as the font Inter. The two sides show the same Inter on each machine.

The result of the last run (a pixel is different when a channel is more than 8 apart):

| Pair          | Different pixels | Share |
| ------------- | ---------------- | ----- |
| desktop-light | 3567 of 683392   | 0.52% |
| desktop-dark  | 3864 of 683392   | 0.57% |
| phone-light   | 3561 of 189406   | 1.88% |
| phone-dark    | 4080 of 189406   | 2.15% |

The Playwright tests of the guide check the sizes, the colours and the motion values in a real
browser: `docs-app/e2e/board.spec.ts`. The end-to-end tests of the gate check the font, the angle
and the shadow of a lifted card on each board of the site: `e2e/tests/board.spec.ts`.

## The differences that are left

Each red pixel of the `diff` pictures is from the first or the second line of this list.

1. **No comment count.** The design shows a comment icon and a count on some cards. The cards of
   Inlay have no comments, so the card has no count (a decision of the owner, 2026-12-21).
2. **A card can be 1px higher or lower.** Lattice puts each card of a lane at a whole pixel. A
   card of the design has a height with a part of a pixel (the title has a line height of
   19.6px), so the cards after it are a part of a pixel lower. The difference is 1px or less,
   and it shows on the third card of a lane and on the bottom edge of a lane.
3. **The handle is not a button.** The keyboard model stays as Lattice has it (a decision of
   the owner, 2026-12-22). The design has a button with six dots on each card (it shows
   on hover) for the keyboard. In Lattice the card is a listbox option, and the card itself takes
   the keys: Space picks it up, the arrow keys move it, and Space drops it. A button in an option
   is not correct for a screen reader. The card shows the same six dots on hover and on focus, as
   a mark only.
4. **The keyboard move has a pickup step.** In the design each arrow key moves the card at once
   and the card lands. In Lattice the person picks the card up, moves it and drops it, and the
   card lands at the drop. The other cards slide in 240ms during the move, as in the design. The
   keyboard model stays as Lattice has it (a decision of the owner, 2026-12-22).
5. **The count of a lane changes at the drop.** In the design the count of a lane changes while
   the card is above the lane. In Inlay the count is from the document, so it changes when the
   card drops.
6. **The colours are from the tokens of Joinery.** Each colour is a token, or a mix of two
   tokens that gives the design value. `docs-app/e2e/board.spec.ts` checks the lane, the card and the text in
   the two schemes, and the border in the light scheme: each one is not more than 3 apart in a
   channel from the design value. No test checks the dark border (`#393a3c`, and `#33333b` in the
   design) and the dark muted text (`#a4a4ae`, and `#a9a9b3` in the design): they are 7 and 5
   apart. The accent values (`#047857` and `#34d399`, the tint of the target lane and the
   shadows) are the design values, and the test reads the alpha of the slot from the computed
   style.
7. **The page around the board.** The title "Launch plan", the row of people and the dark "New
   card" button of the design are the page of the artboard. Each Inlay page has its own frame:
   the Board app has "New card" in its toolbar and the people in its title bar.
8. **The lifted card is above the page.** The preview of a drag is fixed to the window, so its
   whole shadow shows, also over the parts of the page around the board (for example the
   inspector of the Board app). In the design the artboard clips it, 32px out from the lanes.
9. **The rest angle after a vertical move.** Lattice gives a tilt of 0 when the pointer stops and
   when it moves straight up or down, so the CSS cannot tell the two apart. After a horizontal
   move, the card shows the rest angle at once during a vertical move. The design shows 0 during
   that move, and the rest angle 90ms after the pointer stops. The rest angle has the direction
   of the last horizontal move (the design always tilts it to the right). A drag that only moves
   up or down has no tilt (a decision of the owner, 2026-12-22). The script of the design starts
   each drag at the rest angle, so the design file shows the rest angle after such a drag.
