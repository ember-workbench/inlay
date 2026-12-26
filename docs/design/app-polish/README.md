# Inlay: the polish of the app

This folder has the approved design and the plan of the work. It comes from the design audit of 2026-12-26. The owner approved the artboards. The plan of the four apps is the tab "App changes" of the Ember Workbench unslop plan.

This branch (`design/app-polish`) is for reading. Do not merge it, and do not base work on it.

The meeting app, the ten documents and the guide are one Ember app, `docs-app`. Two agents work here at the same time. Each one stays in its own files.

## The meeting agent: steps 0 to 8, one stack

| Step | Branch | Closes | What |
| --- | --- | --- | --- |
| 0 | `polish/0-meeting-tests` | none | Repair the Playwright tests of `docs-app/e2e` and run them in the gate and in CI. See "The tests" below. |
| 1 | `polish/1-phone-call-bar` | `meet-stage` 1, 5 | Six labelled controls that share 390 px: Mute, Camera, Hand, Chat, More, Leave. Present, React and Devices go into More. |
| 2 | `polish/2-setup-data` | `meet-setup` 1, 2, 4, 5, 6 | The time zone starts from the browser, and each IANA zone is there with a search. The first document opens when the call starts. One date format. Keep the name Inlay until the host names a brand. |
| 3 | `polish/3-call-state` | `workspace` 2, 5, 6; `meet-stage` 2; `doc-poll` 1 | Send the camera state with the call, and draw the initials from it. One colour for each person, in the tile and in each document. The name of the meeting in the header. "Transcript on" or "Transcript off" in each layout. |
| 4 | `polish/4-workspace-and-stage` | `workspace` 1, 3, 4, 7, 8, 9, 10; `meet-stage` 3, 4, 6, 7 | Each person shows in the side column. Green means speaking and nothing else. |
| 5 | `polish/5-present` | `meet-present` 1 to 5 | On a phone, the people are an 88 px strip and the document gets the rest. |
| 6 | `polish/6-join-and-invite` | `meet-join` 1 to 7; `meet-setup` 3, 7 | The picture, the name and Join on one phone screen. |
| 7 | `polish/7-leave-and-trouble` | `meet-end` 1 to 4 | One pattern for each problem. Do not build the list of documents after the call: the owner has not decided how long a room keeps them. Name the meeting, and say this in the pull request. |
| 8 | `polish/8-document-frame` | `doc-doc` 3, 4, 5; `doc-board` 4; `doc-whiteboard` 2, 3, 4 | The tab has the name of the file. One 48 px tool row with the people and Share. A new document starts empty, with the icon beside its text. |

Files of this agent: `meet*.gts`, `meet*.css`, `office.css`, `app-window.gts`, `docs-app/machines/`, `docs-app/e2e/meet*.spec.ts`, the meeting components of `packages/ember`, `packages/core/src/setup-agent.ts` and `meeting.ts`, `relay/`, `scripts/gate.mjs`.

## The document agent: steps 9 to 13, one branch each, all based on `main`

| Step | Branch | Closes | What |
| --- | --- | --- | --- |
| 9 | `polish/9-board-and-slides` | `doc-board` 1, 2, 3, 5; `doc-slides` 1 to 5 | Delete a card with undo, the editor beside the card, own tags. Duplicate, move and delete a slide; a new slide opens. |
| 10 | `polish/10-sheet-and-outline` | `doc-sheet` 1 to 5; `doc-outline` 1 to 4 | A tool row that uses `setStyle` and `setFormat`. An outline that people can write in. |
| 11 | `polish/11-code` | `doc-code` 1 to 5 | Files, line numbers, syntax colours, a name at each caret. The owner approved `@lezer/highlight`. |
| 12 | `polish/12-form` | `doc-form` 1 to 4 | People write their own questions. |
| 13 | `polish/13-doc-map-whiteboard-poll` | `doc-doc` 1, 2; `doc-map` 1 to 4; `doc-whiteboard` 1; `doc-poll` 2, 3 | Comments on text, a feature list that works, one frame for the bar of a note, neutral poll bars. |

Files of this agent: the demo component of each document kind and its CSS, the board, code, outline, slides, map and poll components of `packages/ember`, the matching files of `packages/core`, `docs-app/tests/examples/`, `docs-app/e2e/board.spec.ts` and `whiteboard.spec.ts`. Do not edit `meet.gts` or `meet.css`. The artboards show the frame of step 8 (the tabs, the people, Share): do not build that frame here.

## The tests

On 2026-12-26 on `f385f43`, `docs-app/e2e` had 11 failures in 61 tests (`transcript-engines.spec.ts` was not in the run). The gate runs only the `e2e/` package, so nobody saw them.

- Some tests expect old names or sizes: "Copy link", "Meeting ID", a control of 72 px, the rail label. Correct these.
- Some tests show a real fault: Join ends at 856 px of 844; the five tabs are on two rows; a control is 28 px high in a low window; a Workspace tile is 201 px high on a phone. Step 0 cannot merge with a red test, and a skipped test is not allowed. Thus put each of these tests in the step that corrects its fault, and list them in the pull request of step 0.
- After that, add a phone test for the call with the camera and the microphone on: each control is in the window, from x = 0 to x = 390.

## Decisions that the owner approved

- `docs-app/e2e` runs in the gate. Thus `scripts/gate.mjs`, its test, `docs/gate.md` and `ci.yml` can change for that, although they are shared files. `transcript-engines.spec.ts` needs a real model: keep it out of the gate if the download is too large, and say so.
- `@lezer/highlight` is approved. Ask for each other new dependency in the pull request.
- Write an ADR for: the questions of a form, the files of a code document, the camera state in the call, and the strip of people on a phone. An old document of one of these kinds must still open.

## Other work now

- A cloud session builds three Meet features (board card `inlay-meet-next`): a note when a different tab uses the camera, the removal of keyboard sound, and backgrounds. It started at 06:29Z on 2026-12-26 and it changes the device menus and `meet.gts`. Read its branches (`git ls-remote --heads origin`) before you change the device menus. Do not build these features, and do not push to its branches. Name each conflict that you see in the pull request.
- Drafts #113 (map) and #129 (the design of the documents) are open. Read them. Take from #113 what step 13 needs, and say so.

## Rules for each pull request

1. **Match the artboard.** The `.proposed.png` pictures show the target. The `.dc.html` file beside each picture has the exact sizes, colours and words: read the numbers from it. Use the tokens and the components of the repo. Do not paste the HTML.
2. **An icon goes beside its text.** In a tile, a row, an empty state or a card, the icon is at the left of the title and the description, and it spans the two lines. Never put the icon above the text. The owner gave this rule.
3. **Test first.** Write a test that fails for the finding, then write the code. Each High finding needs a test that measures it in a browser (a box, a computed colour, a count of controls in the window), not only a check of the markup. Do not weaken a test to make it pass. If a test expects an old name or an old size, correct the test and say why in the commit.
4. **Phone.** Check each changed screen at 390 x 844 CSS px. No control is cut, `document.documentElement.scrollWidth` is not more than 390, and each control is 44 px or more.
5. **Light and dark.** Check each changed screen in the two themes. Text has a contrast of 4.5:1 or more.
6. **The gate.** Run the full gate of the repo and the health gate (`npx -y @skillsaw/cli@0.26.0 quality gate`, after `pipx install lizard==1.26.2`). Do not lower a minimum of `.skillsaw/config.json`.
7. **Guide text.** When a change makes a sentence or a screenshot of the guide wrong, correct it in the same pull request. Do not change the landing page (`docs/site/index.html`, `docs/site/site.css`), the bar, the footer or the theme of the guide: a different session builds the new marketing sites (direction B).
8. **Changesets.** Add one for each published package that changes.
9. **Draft pull requests only.** Do not merge, release, publish, tag, close a pull request, or force-push a branch that you did not create. A merge to `main` deploys the live site.
10. **Stack.** One branch for each step, `polish/<n>-<short-name>`. The base of each pull request is the branch of the step before it; the first one is based on `main`. Title: what changes for the user. Body: the findings that it closes, before and after pictures (commit no pictures to the branch only for the body: describe them if you cannot attach them), the tests, the results of the gate with counts, and what is not checked.
11. All text is in ASD-STE100 Simplified Technical English.

## The findings

### `workspace`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | In Workspace, everyone but one person shrinks to an 11 by 6px tile on top of Mute. These are the green specks in the corner. meet.css:1213 | Show every person in the side column: one large tile, the others below it. |
| 2 | High | When someone turns their camera off, they see their initials but everyone else sees a black tile. Tested in Chrome with its test camera. meeting-call.gts:984 | Send the camera state with the call and draw initials from it. The received track never reports itself as off. |
| 3 | High | Invite and Present share one icon. On a phone, Invite is only that icon, in green, above the real Present. meet.gts:1860, 2224 | A person-plus icon, with its label at every width. |
| 4 | Medium | Invite, Chat, Send, a sender’s name and ten document icons are all green, so the ring on the speaker is lost. | Green means speaking. Everything else is neutral, and open controls get a raised surface. |
| 5 | Medium | The header names the room “b310-1327” while its link says “vre-yuvm-xyz”. meet.gts:887 | Show the meeting name. Keep the code inside Invite. |
| 6 | Medium | A line appears when your words go into a transcript, but nothing confirms when they do not. | Say “Transcript off” or “Transcript on” in the header in every layout. It matters before health information is spoken. |
| 7 | Medium | On Stage the circle behind the initials stretches to 84 by 97px, and the letters touch its edge. meet.css:566 | aspect-ratio: 1, and size the letters from the circle. |
| 8 | Medium | Five tabs wrap in Workspace, with Transcript alone on a second row. | 18px gaps and no side padding fit all five in 360px. |
| 9 | Low | Three people in Grid leave a quarter of the screen empty. | Centre the last row. |
| 10 | Low | 720p holds a place in the header, and the text on the green Start card has 4.1:1 contrast in light mode. | Move quality into the Camera menu. Use #ffffff for that text. |

### `meet-setup`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | Time zone is always Eastern, and only four zones are offered. From Edmonton, the invite goes out two hours wrong. setup-agent.ts:33 | Start from the browser’s own zone. Offer every zone, with a search. |
| 2 | High | A document added here opens Workspace to a blank pane. Nothing is selected and the start menu is hidden. | Open the first document when the call starts. |
| 3 | Medium | Livery, hex codes, five colour pickers and a CSS theme file sit on the page for every meeting. | One line, “Look: Inlay default”, with Change. The CSS file moves to the guide. |
| 4 | Medium | With no brand set, the call header changes from “Inlay” to “Meetings”. | Keep Inlay until the host names a brand. |
| 5 | Low | “15 min free” is an amber warning, though spare time is fine. | Plain grey. Amber only when the agenda runs over. |
| 6 | Low | One date is written three ways: Tuesday, January 12; Tuesday 12 January; Tue 12 Jan. | One format: Tue Jan 12, 2:30 to 3:00 PM Mountain. |
| 7 | Low | On a phone, the two start cards stack an icon above the text, which leaves the agent box two cut-off lines. | Icon beside the title and description. Everything fits on one screen. |

### `meet-join`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | On a phone, Join sits below the fold, after the name, camera, quality, background and microphone. | Picture, name, Join on one screen. Devices behind one button. |
| 2 | Medium | The name is filled in as “Guest”, so people join as Guest. machine.ts:283 | Leave it empty and ask for it. Remember it for next time. |
| 3 | Medium | During a call, Invite opens “The room is ready” with a “Go to the room” button. You are already there. | “Invite to Restore drill review”, with the link and the calendars. |
| 4 | Medium | When the camera is blocked, the page says to turn it on but not how. | Name the place to click, and say you can join without it. |
| 5 | Medium | A full room shows one line and no way forward. | Say it holds four, and offer Try again. |
| 6 | Low | Two headings compete: the meeting name in the centre and “Ready to join?” on the right. | The meeting name is the heading. Drop the question. |
| 7 | Low | Nothing says whether anyone is already there. | “Joe is here”, under the name. |

### `meet-stage`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | On a phone, ten controls need 502px of a 390px screen. Leave starts exactly where the screen ends, and 56 of Mute’s 64px are cut off. | Six labelled controls that share the width. Present and React move into More. |
| 2 | Medium | Ana is brown on her tile, pink in the poll, yellow in one board. The same person looks like three. | One colour each, set when you join, used in every tile and document. |
| 3 | Medium | Chat stays lit in green while the side panel shows Agenda, Hands or Transcript. | Call it Panel. It opens on the tab you used last. |
| 4 | Medium | Each agenda row carries four controls, so a short title wraps to two lines. | Title and time. Move and remove appear on hover and in a menu. |
| 5 | Low | On a phone, the picture quality arrow prints on top of “2 people”. | Quality moves into Devices. |
| 6 | Low | The Hands tab repeats the Hand button from the bar. | Just the list, in the order people raised them. |
| 7 | Low | The bar shows the time of day, which every computer already shows. | How long the meeting has run. |

### `meet-present`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | On a phone, the document gets 359 of 844px, below a large picture of the presenter. | People become an 88px strip. The document gets the rest, about 600px. |
| 2 | Medium | The presenter has four rows above the document: tabs, banner, title and tools. | Two rows. The banner replaces the tool row until you need the tools. |
| 3 | Medium | Grid, Stage and Workspace turn grey for the audience, with no reason given. | Hide them. “Look around” lets you leave the presenter’s view and come back. |
| 4 | Medium | A black mat around the document looks like a video that has not loaded. | A 3px frame in the presenter’s colour, set flush. |
| 5 | Low | “View only” is a pill at the far right, away from the sentence it explains. | One sentence: Joe is presenting Actions. You can look, not edit. |

### `meet-end`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | Medium | The end screen does not name the meeting or mention the documents you made in it. | Name it, and list its documents with Open. This needs a rule for how long a room keeps them. |
| 2 | Medium | “The browser gives no camera or microphone” reads as a fault, with no way to fix it. | Say the browser is blocking it, where to tap, and offer to join without. |
| 3 | Low | Join again and Start a new room are joined like one switch, though one takes you back and one starts over. | Two separate buttons. |
| 4 | Low | Each kind of trouble has its own layout. | One pattern: icon beside a title and a line, with one action at the right. |

### `doc-doc`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | Medium | The comment box takes a quarter of the pane, even with no comments, and touches its right edge. | Open it from a button that shows the count. |
| 2 | Medium | A comment does not point at any text. | Select text, then comment. The text keeps a mark in that person’s colour. |
| 3 | Medium | Three names for one file: “Doc” on the tab, “Docs” beside it, “Team plan” in the title. | The tab carries the file name. Drop the other two. |
| 4 | Medium | It opens with “Plan for the quarter” in a real meeting. | Start with nothing in it. Give the tab the file name. |
| 5 | Low | The title and tools take two rows, 88px in all. | One 48px row for tools, people and Share. |

### `doc-board`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | There is no way to delete a card. | Delete in the card’s menu, with undo. |
| 2 | Medium | The editor opens at the bottom of the pane, more than 400px from the card you chose. | Open it beside the card. |
| 3 | Medium | Tags are fixed to Docs, Site, Relay and Q/A. | Let people add their own. |
| 4 | Medium | “Board” shows three times above the lanes. | Once, on the tab, as the file name. |
| 5 | Low | Lanes end under their last card, so there is little to drop onto. | Lanes run the full height, set flush with a hairline between them. |

### `doc-slides`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | You cannot delete or duplicate a slide. | A menu on each thumbnail: duplicate, move, delete. |
| 2 | High | New slide adds slide 4 but leaves you on slide 1. | Go to the new slide, with the title ready to type. |
| 3 | Medium | Thumbnails show only a title, so slides look the same. | Draw the real slide at a small scale. |
| 4 | Medium | The slide sits at the top, with the empty space all below it. | Centre it. |
| 5 | Low | You can only reorder with a hidden shortcut. | Drag, or use the menu, which also shows the keys. |

### `doc-sheet`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | There are no tools: no number formats, bold, fill or alignment. | One tool row. The sheet’s session already has setStyle and setFormat. |
| 2 | Medium | Five columns stop at 548px of a 1,000px pane. | Fill the pane, then scroll. |
| 3 | Medium | Ana’s name covers the number in the cell she is editing. | Her initials sit at the left of the cell. Her full name goes in the foot. |
| 4 | Medium | Money shows as 1450, with no currency. | Currency is the first choice in the format menu. |
| 5 | Low | The cell name and the formula bar touch the edge of the pane. | 16px on the left, one line, a hairline below. |

### `doc-outline`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | You cannot add, rename or delete an item. Enter and typing do nothing. | Edit in place. Enter adds, Tab moves in, Esc ends. |
| 2 | Medium | Nothing shows which items have children or can close. | A chevron on parents. A closed one shows its count. |
| 3 | Medium | Moving items works only with a hidden shortcut. | Move buttons in the tool row, and the keys listed below the list. |
| 4 | Low | Your own item gets the browser’s thick black box. | A 2px ring that follows the row, like the one for other people. |

### `doc-whiteboard`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | Medium | The bar for a selected note has two frames and touches the main toolbar when the note is low on the page. | One frame, 44px tall. Flip it above the note near the bottom. |
| 2 | Medium | It opens with someone else’s drawing in a real meeting. | Start with nothing in it. Give the tab the file name. |
| 3 | Medium | It has no people and no Share, unlike Doc, Board, Slides and Map. | The same 48px row as every document. Zoom moves there too. |
| 4 | Low | The arrow from the frame starts in empty space, and the red loop cuts through its own text. | Gone once the sample goes. |

### `doc-code`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | The sample imports math.js, but you cannot open that file. | Files are tabs in the tool row. Initials show who is in each. |
| 2 | High | No line numbers, so nobody can say “look at line 6”. | Line numbers and an active line. |
| 3 | Medium | No syntax colours. | Four colours, each above 4.5:1. @lezer/highlight still needs your approval. |
| 4 | Medium | Ana’s caret shows no name. | Name it while she types, then fade it. |
| 5 | Low | Text touches the left edge. | The number gutter gives it 52px. |

### `doc-map`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | A row in the feature list looks like a button but selects nothing. | Each row selects its feature, moves the map to it and offers Delete. |
| 2 | Medium | The list and the tools float over the map and cover it. | List at the side, tools in the shared row. |
| 3 | Medium | When the map pictures cannot load, you get a silent grey field. That is what my test network showed. | Say “The map did not load” with Try again. Keep the shapes. |
| 4 | Low | Every shape is the same blue, whoever drew it or is moving it. | Dark lines for shapes. A person’s colour only while they edit. |

### `doc-poll`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | Medium | People have other colours here than on their video. Ana is pink in the poll and brown in her tile. | One colour for each person, in the call and in every document. |
| 2 | Low | The chosen answer is a full green bar, which reads as “correct”. | Neutral bars. A dark ring marks your own vote. |
| 3 | Low | Results show a percentage for two or three voters. | Show the count. Faces already say who. |

### `doc-form`

| # | Priority | Finding | Change |
| --- | --- | --- | --- |
| 1 | High | You cannot write your own questions. Every form is “Title” and “Place”. | Edit questions: short text, long text, number, choice, date. This changes the data of the document. |
| 2 | High | The two boxes stretch to fill the pane, 256px apart. | One 620px column with 28px between questions. This part is CSS only. |
| 3 | Medium | Nothing shows that Ana is typing in a box. | Her colour on the box, with her name. |
| 4 | Low | No sign of whether an answer is saved, or how many are left. | One line under the title says both. |
