# The documents of Inlay: the design audit and the plan of the work

The owner approved this audit and its plan on 2026-12-23. The canvas is "Inlay document audit"
(<https://claude.ai/artifact/Dx7MHJLUCmP2w1us5PsV3t>). This file is the spec of each run that
designs, builds or ships the work.

`Main.dc.html` is the artboard: for each kind, the faults, the picture of today (`pictures/`) and the
proposal as live markup with the Joinery classes and the Inlay tokens. The Poll row is history: #119
merged the ballot card after the audit.

## Decisions of the owner

1. **One tool row for each kind.** It replaces the title bar in Meet. It has the tools of the kind on
   the left, and the people and Share on the right. A click on a person follows that person. Poll has
   no tools, so it has no tool row and keeps its design (`docs/design/poll/`).
2. **The tab shows the name of the file.** A double-click on the tab renames the file. The Docs panel
   has Rename too, for the keyboard and for a phone. The tab, the panel and the document always show
   the same name.
3. **A new document in a meeting starts empty,** with one line that tells the person how to start. The
   demos of the guide and of the landing page keep their first content.
4. **Eight colours for people,** in the order in which they join, so two people have the same colour
   only from the ninth person. The colour of a person is the same in each place.
5. **A phone, Workspace only:** the speaker goes in the strip of small tiles, and the document gets
   the space (588 px, not 359 px, on a 390 by 844 screen). Grid and Stage do not change.
6. **The edge of the tile strip** must not show above Present in the call rail.
7. **The stage stays read-only.** The edit tools do not show there. The file tabs of Code stay,
   because a person must be able to open each file.
8. **`@lezer/highlight`** is an approved dependency of `@inlay-ts/codemirror`. The `@codemirror/*`
   packages were approved before.
9. **The guide pages** of the kinds that change can change.

## The same UX in each kind

- Use the parts that Inlay has. The column, the chips and the option rows are those of the poll
  (`docs/design/poll/`). The menus are those of the call tiles (#116). The tools are Joinery buttons,
  selects and separators.
- Use Joinery components and tokens only. Do not add a colour or a control for one kind.
- Keep the features of today: Quote in the text tools, Follow, Share, and one avatar for each person.
- On a phone, the tool row is one row. The "⋯" menu has the people, Share and the tools that do not
  fit.
- A flow with steps or with async work is one Switchyard machine, with no status booleans.
- Text on a colour passes 4.5 to 1 in light and in dark. A target on a phone is 44 px or more.

## The kinds

| Kind       | Faults to fix                                                                          | Layer                                  |
| ---------- | -------------------------------------------------------------------------------------- | -------------------------------------- |
| Outline    | You cannot add, rename or delete an item. No open and close marks. A thin focus ring.  | `Inlay.Outline`                        |
| Form       | Step 1: the fields stretch over the pane. Step 2: the two questions are fixed in code. | Step 1: Meet and CSS. Step 2: data     |
| Sheet      | No tool row, no number formats, empty space at the right, no space in the formula bar. | Meet and CSS                           |
| Code       | No line numbers, colours or active line. `math.js` does not open in Meet.              | `@inlay-ts/codemirror` and Meet        |
| Slides     | No delete or duplicate. Thumbnails show only a title. On a phone the slide is hidden.  | `Inlay.Slides` and CSS                 |
| Doc        | Step 1: the comments touch the edge. Step 2: a comment does not point at the text.     | Step 1: Meet and CSS. Step 2: data     |
| Board      | You cannot delete a card. The people and the tags are demo names in a real meeting.    | Meet                                   |
| Map        | A click on a row of the feature list does nothing.                                     | Meet (draft #113 changes the map also) |
| Whiteboard | The selection bar has two frames.                                                      | CSS                                    |

Not in this work: new files and a language menu in Code, and changes to Lattice. If the grid does not
paint a change that the Sheet tool row makes through the session, stop and report it.

## The runs

| Run | Work                                                                    | Branch                             |
| --- | ----------------------------------------------------------------------- | ---------------------------------- |
| 1   | Design: each state that the build needs                                 | `docs/joe/document-design`         |
| 2   | The shared frame, decisions 1 to 7                                      | `feature/joe/document-frame`       |
| 3   | Outline                                                                 | `feature/joe/document-outline`     |
| 4   | Sheet                                                                   | `feature/joe/document-sheet`       |
| 5   | Code                                                                    | `feature/joe/document-code`        |
| 6   | Slides                                                                  | `feature/joe/document-slides`      |
| 7   | Form step 1, Doc step 1, and the small faults of Board, Map, Whiteboard | `feature/joe/document-small-fixes` |
| 8   | Merge and release 1                                                     | the version pull request           |
| 9   | Form step 2 and Doc step 2, then release 2                              | `feature/joe/document-questions`   |

The owner approves the design after run 1. After that, the build must match the design: a
`compare.mjs` in the folder of the kind measures it, as in `docs/design/poll/`.

Runs 3 to 7 start after run 2 merges, and each one has its own files. Their pull requests merge one
at a time, because each one changes the pictures of CI.
