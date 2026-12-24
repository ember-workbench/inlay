# Run 1

Design the documents of Inlay: this is run 1 of the work in `docs/design/documents/README.md` on the branch `docs/joe/document-design` of `ember-workbench/inlay`. Do all of it with no questions. This run makes design files only. Do NOT change the code of the packages or of the apps. Do NOT merge, release, publish or deploy.

Work at high effort. If you start a subagent, use the model opus and high effort for it.

# Read first

- Check out `docs/joe/document-design` (`git fetch origin && git checkout docs/joe/document-design`).
- `AGENTS.md`, `docs/AGENTS.md`, and `docs/design/documents/README.md`: the decisions of the owner, the UX rules, the faults of each kind and the runs. The decisions are final.
- `docs/design/documents/Main.dc.html` and `docs/design/documents/pictures/`: the audit artboard that the owner approved. Its proposals are the start of your design. Keep their look.
- `docs/design/poll/` (README, artboards, `compare.mjs`, `meet.mjs`) and `docs/design/meet-present/`: how this repo keeps a design and measures the build against it. The poll card is on `main` and is the newest part of the UX. Match its column, chips, option rows and buttons.
- The code that you draw: `docs-app/app/components/demo/` (`app-window.gts`, `meet.gts`, `meet.css`, `office.css`, `simple.gts`, `rich.gts`, `slides.gts`, `sheet-pane.gts`, `docs.gts`, `comments.gts`, `whiteboard.gts`) and `packages/ember/src/components/inlay/`.

# Work

Make ONE artboard, `docs/design/documents/Design.dc.html`, with every state that the build runs need. The owner asked for one artboard, not one for each kind. Put each state in its own element with `data-state="<kind>-<state>"`, so that a script can take a picture of that element only. Give each kind one row or block with a short heading. Each state has a short caption.

Build and open the real site first (`pnpm install`, `pnpm build`, `pnpm guide:build`, `pnpm site:build`; `e2e/serve.ts` and `docs-app/e2e/relay.ts` serve it, and the Meet page takes `?relay=ws://localhost:<port>`), join a room with three people with Playwright, and use the real markup and the real styles. Draw only what is new.

States to draw. Draw light on a desktop for each one, and add dark and phone (390 by 844) where the list says so.

1. Shared frame: the tool row and its parts; the tab with a file name, the tab in rename, and Rename in the Docs panel; a person that you follow (the avatar in the tool row, and how to stop); the tool row on a phone with the "⋯" menu open (people, Share, the tools that do not fit); Workspace on a phone with the speaker in the strip; the eight colours of the people, in light and dark, each one with its contrast for the text on it and for a ring on the page; the call rail with no tile edge above Present.
2. Outline: empty; an item in edit; an item with keyboard focus; an item that another person edits; a closed item with its count; read-only on the stage; dark; phone.
3. Form step 1: the two fields of today in the column, light, dark and phone. Form step 2: fill; edit the questions; empty (no question yet); a required question with no answer; read-only on the stage; phone for fill and for edit.
4. Sheet: a cell selected with the tool row; the number format list open; the colour menu open (use the colours that the design system has); empty; read-only on the stage; dark; phone.
5. Code: `main.js` and `math.js`; the caret of another person; empty; read-only on the stage with the file tabs; dark; phone.
6. Slides: the menu of a slide open; the last slide (what Delete does when there is one slide); empty; read-only on the stage; dark; phone with the row of thumbnails and the slide in view.
7. Doc step 1: comments closed; comments open and empty; comments open with cards; phone with the comments open. Doc step 2: text selected with the way to comment on it; a mark in the text with its card; the text of a comment was deleted.
8. Board: delete a card (in the card editor), the people of the room as assignees, and the empty board on a phone (today the hint covers the lanes).
9. Map: a row of the feature list that is selected, and its feature on the map.
10. Whiteboard: the selection bar with one frame.

For each new control, decide and draw: its accessible name, its keyboard use, its focus ring, and what it does in read-only. Write these in the README, in a short list for each kind. If a delete can lose the work of another person, use Undo if the kind has it. Say what you chose.

Also write `docs/design/documents/compare.mjs`, one script for all kinds, on the pattern of `docs/design/poll/compare.mjs`: it takes `design/<state>.png` from `Design.dc.html`, takes `built/<state>.png` from a Jig story or from the Meet page, and writes `diff/<state>.png` and the share of different pixels. In this run, only the design side can work: make the design pictures and commit them. The build runs add the built side for their states. Describe the use in the README, and change the README where it says that each kind has its own `compare.mjs`.

# Limits of the artboard

- One self-contained HTML file in the format of `Main.dc.html` (`<x-dc>`, `<helmet>`, the `DCLogic` script at the end). Put only the CSS rules that the page uses in it. No scripts of your own, and no `{{` in the text.
- Width and height 8000 px or less each. Check in the browser that nothing overflows or is cut.
- Pictures only for things that are not markup, in `docs/design/documents/pictures/`, with a relative path. Keep Poll as it is, and do not draw it again.
- No name of a real person. Use Ana Lima, Ben Okafor and Chidi Mensah, as the audit does.

# Check

- Look at each state yourself, at full size, in light and dark. Correct what is not aligned, not consistent or hard to read.
- Then ask one subagent (model opus, high effort) for a review with fresh eyes. Give it the README, the artboard and the pictures, and ask for: states that are missing, UX that is different from the poll card or the call menus, contrast below 4.5 to 1, targets below 44 px on a phone, and decisions of the owner that the design breaks. Fix what is correct.

# Rules

- Node 24. Run `pnpm format:check` and `pnpm lint` before each push. The full gate is not necessary, because no code changes.
- All text for people is in ASD-STE100 Simplified Technical English.
- No edits to shared files (`AGENTS.md` lists them) and no new dependency.
- Stage explicit paths, never `git add .`, never `--no-verify`. End each commit message with: Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
- Before each push, `git pull --rebase`. If you see a commit that is not yours and not in this brief, stop and report it.
- Open one draft pull request from `docs/joe/document-design` to `main` with the title "docs(design): the design of the documents, each state". Its text contains only text that you write, and its last line is exactly: 🤖 Generated with [Claude Code](https://claude.com/claude-code)
- If GitHub refuses a push with 403, stop and report the exact error.

# Report

End with: the link of the pull request, the last commit, the list of the states with their `data-state` names, the size of the artboard, each design choice that the owner must know (with the reason), what the review found and what you did, and each thing that you could not do with the exact error.
