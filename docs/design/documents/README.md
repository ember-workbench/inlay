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

The owner approves the design after run 1. After that, the build must match the design. One script
for all the kinds, `docs/design/documents/compare.mjs`, measures it (see "The design").

Runs 3 to 7 start after run 2 merges, and each one has its own files. Their pull requests merge one
at a time, because each one changes the pictures of CI.

# The design

`Design.dc.html` is the artboard of run 1: 8000 by 7926 px, with 75 states. It uses the markup of the
site and the CSS rules that the page needs. The rules below "New: the rules of this design" are new.
The class names that start with `doc-` are names of the artboard, and the build gives its own names.

- A desktop state is `.meet-doc` of the Meet page in a window of 1280 by 800, so it is 840 by 744.
- A phone state is the full page, 390 by 844. The document has 592 px of it (decision 5 asks for 588).
- The viewer is Ana Lima. On the stage, Ana presents, and a different person looks.

## The states

Each state is one element with its name in `data-state`. Its picture is `design/<state>.png`.

| Kind         | States                                                                                                                                                                                                                                                                                                                                |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared frame | `frame-tools`, `frame-tools-dark`, `frame-tab-rename`, `frame-people`, `frame-kinds`, `frame-follow`, `frame-follow-dark`, `frame-docs-rename`, `frame-rail`, `frame-colours`, `frame-colours-dark`, `frame-phone`, `frame-phone-eight`, `frame-phone-menu`, `frame-phone-menu-dark`, `frame-phone-follow`, `frame-phone-docs-rename` |
| Outline      | `outline-empty`, `outline-edit`, `outline-focus`, `outline-person`, `outline-closed`, `outline-undo`, `outline-stage`, `outline-dark`, `outline-phone`                                                                                                                                                                                |
| Form step 1  | `form-step1`, `form-step1-dark`, `form-step1-phone`                                                                                                                                                                                                                                                                                   |
| Form step 2  | `form-fill`, `form-edit`, `form-empty`, `form-required`, `form-stage`, `form-fill-phone`, `form-edit-phone`                                                                                                                                                                                                                           |
| Sheet        | `sheet-cell`, `sheet-format`, `sheet-colour`, `sheet-fill`, `sheet-empty`, `sheet-stage`, `sheet-dark`, `sheet-phone`                                                                                                                                                                                                                 |
| Code         | `code-main`, `code-math`, `code-caret`, `code-empty`, `code-stage`, `code-dark`, `code-phone`                                                                                                                                                                                                                                         |
| Slides       | `slides-menu`, `slides-last`, `slides-empty`, `slides-stage`, `slides-dark`, `slides-phone`                                                                                                                                                                                                                                           |
| Doc step 1   | `doc-empty`, `doc-closed`, `doc-comments-empty`, `doc-comments`, `doc-comments-phone`                                                                                                                                                                                                                                                 |
| Doc step 2   | `doc-selection`, `doc-new-comment`, `doc-mark`, `doc-text-deleted`, `doc-stage`                                                                                                                                                                                                                                                       |
| Board        | `board-delete`, `board-undo`, `board-assignees`, `board-empty-phone`                                                                                                                                                                                                                                                                  |
| Map          | `map-empty`, `map-selected`                                                                                                                                                                                                                                                                                                           |
| Whiteboard   | `whiteboard-empty`, `whiteboard-selection`                                                                                                                                                                                                                                                                                            |

`-stage` is the read-only view of the audience.

## Compare the build with the design

```bash
node docs/design/documents/compare.mjs                # all the states
node docs/design/documents/compare.mjs outline code   # the states whose names start so
node docs/design/documents/compare.mjs --check        # the names and the sizes only
```

The script writes `design/<state>.png` from the artboard. A build run adds one line to `BUILT` in the
script for each of its states: a Jig story, or a function that makes the state on the Meet page. Then
the script also writes `built/<state>.png` and `diff/<state>.png`, and prints the share of the
different pixels. A pixel is different when a channel is more than 8 of 255 apart. The head of the
script has the commands for the stories and for the Meet page. Run 1 has no build side: `BUILT` is
empty.

If the design changes, change `Design.dc.html`, format it with Prettier and run the script again.

## Choices that the owner must know

1. **The colours of the people are darker than in the audit.** The yellow, green and blue of the audit
   have a contrast of 1.67 to 2.14 to 1 as a ring on the white page. A ring needs 3 to 1. The new
   colours pass with one value in light and in dark, so a person has the same colour in each place.
   The text on them is white. No person has the green of the focus ring and of the main buttons.
2. **A delete has no question. It has Undo.** The item, the slide, the card or the question goes at
   once, and a message with Undo shows for 10 seconds. After that, Undo is in the tool row of each
   of these kinds, and in "⋯" on a phone. Undo also gives back the work of the other people in it.
   The poll asks before an edit, because the edit removes votes for all time. Here, nothing is lost.
   `handle.undoScope(origin)` of Dovetail gives the Undo of one person.
3. **One slide always stays.** With one slide, Delete is off, and its row says "A deck has one slide or
   more". A deck with no slide has no place to write.
4. **A new Code document has the two files, with no text.** New files are not in this work, so a
   document with one file cannot get the second one.
5. **Two of the kinds keep their tools on the canvas.** Map and Whiteboard have large tools on the
   canvas, and the audit keeps them. Their tool row shows the count, the people and Share. Form step 1
   does the same.
6. **The number format, the colours and the assignee are menus of the call,** not selects of the
   browser. Each row shows a value, a colour or a face, and a select of the browser cannot.
   The text style stays a select.
7. **The colours of the sheet have names, not free values.** Text: the default, grey, green, amber and
   red. Fill: the same four colours at 10%. Each text colour passes 4.5 to 1 on each fill. Each colour
   starts from a token of the design system, so there is no blue and no violet.
8. **The mark of the presenter has the colour of the person** on the stage (the face and the pointer).
   Today it is orange for each person, and decision 4 asks for one colour in each place.
9. **On a phone, a tile of the strip is the button of its menu.** The small buttons on a tile of 60 px
   would cover the face. The strip keeps the order of the joins, and the speaker has the green ring.
   A tile is 104 px wide or more, so from four people on the strip scrolls to the side.
10. **The status bar does not show in Meet,** as in the audit. So the number of words of a Doc does not
    show there. The guide keeps it.
11. **The tags of a board in a meeting are the tags that its cards have,** and "Add a tag". The tags of
    the demo (Docs, Site, Relay, Q/A) do not show in a real meeting.
12. **A comment with no selected text is a comment on the whole document,** in step 1 and in step 2. So
    the comments of today, and those of step 1, stay correct after step 2.

## The colours of the people

The order is the order of the joins. The meeting keeps the order, so a person who comes back has the
same colour. The avatar, the tile of the call, the ring, the caret, the mark, the card and the
presenter all use it.

| Person | Colour  | Value     | White text on it | Ring on the light page | Ring on the dark page |
| ------ | ------- | --------- | ---------------- | ---------------------- | --------------------- |
| 1      | Blue    | `#2563eb` | 5.16             | 5.16                   | 3.65                  |
| 2      | Orange  | `#c2410c` | 5.17             | 5.17                   | 3.64                  |
| 3      | Magenta | `#b52ad0` | 4.99             | 4.99                   | 3.78                  |
| 4      | Olive   | `#637809` | 4.97             | 4.97                   | 3.79                  |
| 5      | Cyan    | `#0b7a9e` | 4.89             | 4.89                   | 3.86                  |
| 6      | Pink    | `#d6206c` | 4.90             | 4.90                   | 3.85                  |
| 7      | Violet  | `#8250e0` | 5.03             | 5.03                   | 3.75                  |
| 8      | Gold    | `#96690a` | 4.85             | 4.85                   | 3.88                  |

On the lowest surface, a menu in the dark scheme (`--popover`), a ring has 3.06 to 1 or more. A colour
is never the only sign: a ring has a name tag, and an avatar has a letter and a name.

## The controls

These rules are for each kind:

- **Focus.** A button and a field have the ring of Joinery (`--ring`, 3 px at 50%, with a border of the
  full colour). A row, a card and a cell have a ring of 2 px in `--primary`, as a row of the poll. The
  ring of a different person always has a name tag, so it does not look like the focus.
- **The tool row** has three parts. First, the tabs of the kind, if it has them (a `tablist`: the files of
  Code, the modes of Form). Then the tools, which are one `toolbar`. Then the people and Share. The
  toolbar has one tab stop, and arrow left and right move in it. Each tool has its name as its label
  and its title. A tool that is on has `aria-pressed="true"`. A field (Find a card) is after the
  toolbar, because it needs the arrows.
- **Undo and Redo** are in the row of Outline, Form step 2, Sheet, Code, Slides, Doc and Board. They undo
  only the changes of this person. Ctrl Z and Ctrl Shift Z do the same (Command on a Mac).
- **A tool that cannot do its work is off,** for example Undo in a new document.
- **A row that is too narrow** moves its last tools to "⋯", as on a phone. The word of the Comments
  button goes first, and the name of the button does not change.
- **"⋯" on a phone** has the people, Share, and these tools. Outline: Redo, Delete the item. Form step 2,
  Code and Board: Undo, Redo. Sheet: Undo, Redo, Strikethrough and the three alignments. Slides and
  Doc: Undo, Redo, Strikethrough, Numbered list, Quote. The menu scrolls when it is too high.
- **A menu** has rows of 44 px. The arrows move, Enter chooses, and Esc closes it and gives the focus
  back to its button. A row that is off has `aria-disabled`, and the arrows still go to it. The active
  row of a delete has a red surface. `--destructive` on it has less than 4.5 to 1 in dark, so its
  text takes 20% of `--foreground`.
- **The message after a delete.** Its sentence is a `status`, and the Undo button is beside it, not in it.
  The 10 seconds stop while the pointer or the focus is on the message. A person with a keyboard does
  not need to go there: Ctrl Z does the same at any time.
- **Read-only.** The stage has no tool row, no fields and no menus that change the document. A person
  can still open and close, scroll, and select text to copy it.
- **A name tag on top of text** (Code, Doc, Sheet) shows while the person moves and for 2 seconds
  after that. Then the ring or the caret stays, and the pointer on it shows the name.
- **The empty line** is a placeholder. It is not in the document, and it goes at the first character or
  the first item. Doc: "Write here. Each person in the meeting sees the text." Map: "Choose Point, Line
  or Area, then click on the map." Whiteboard: "Choose a tool below, then click on the board." The
  other lines are in the empty state of each kind.

### Shared frame

- **Tab.** Name: the name of the file. A double-click or F2 opens the field "Name of the file". Enter or
  a click outside keeps the name, and Esc goes back. An empty name keeps the old name. A long name ends
  with "…" at 12 rem. A new document has the name of its kind. A second one has a number: "Outline 2".
- **Docs panel.** "Rename Team plan" (the pencil) opens "New name of Team plan", with Save and Cancel.
  After Save, the focus goes back to the pencil. In read-only, the pencil does not show.
- **People.** "Follow Ben Okafor", a button with `aria-pressed`. The own avatar is a picture, not a
  button. While you follow, the pane goes to the place of the person: the slide, the camera, the
  cell, the item or the caret.
- **More than four people.** The row shows three avatars and "+5". Its name is "5 more people", and it opens
  a menu with a row for each of them ("Follow Guest 4").
- **Stop.** The chip in the tool row, the avatar again, Esc, or an edit, a scroll or a choice of your own.
  The text is always "You follow Ben Okafor". The name of the chip is "You follow Ben Okafor. Stop", and
  the name of the button on a phone is "Stop: you follow Ben Okafor". A `status` says "You follow Ben
  Okafor", and at the end "You do not follow Ben Okafor now".
- **Share.** As today. **"⋯"** on a phone: "More tools, people and Share". A person you follow has a check
  mark in the menu.
- **The strip on a phone.** Each tile is a button, "Options for Ben Okafor", which opens the menu of the
  tile: Ask to mute, and for the own tile the options of today. Pin does not show, because Workspace
  has no large tile. A tile is 104 px wide or more. With more than three people the strip scrolls to
  the side, and a part of the next tile shows. When a person starts to speak, their tile scrolls into
  view, but not while a finger moves the strip.
- **The tabs on a phone** keep the order of the desktop, and scroll until the open tab is in view, as today.
- **The rail.** The strip of small tiles is not in the rail, and no edge of it shows above Present.

### Outline

- **Tree.** Up and down move the focus. Right opens an item, left closes it. Tab leaves the tree.
- **Item with focus.** Enter or F2 starts the edit. Alt up and Alt down move the item. Delete deletes it.
  This is a change: today Tab moves an item without an edit, and it traps the keyboard.
- **Item in edit.** "Text of the item". Enter adds an item below. Tab and Shift Tab change the level. Esc
  ends the edit, and the focus stays on the item. Backspace in an empty item deletes it. An item
  that is empty at the end of the edit goes away.
- **The line of the keys** shows only while an item has the focus or is in edit, and it shows the keys of
  that state. It does not show on a phone.
- **Tools.** "Add item", "Undo", "Redo", "Move the item out", "Move the item in", "Move the item up", "Move the
  item down", "Delete the item". The rules are those of `outline.gts`: In and Up need an item above with
  the same parent, Down needs one below, and Out needs a parent. With no item in focus, the four moves
  and Delete are off.
- **Chevron.** "Close Plan the release" or "Open Plan the release". It has no tab stop, because the
  arrows do the same. The count has the text "2 items inside" for a screen reader.
- **Delete** removes the item and the items inside it, in one Undo step. `Records.remove` leaves the
  items inside, and they then show at the root, so the component must remove them too.
- **Read-only.** No tools, no "Add an item", no grip. The chevrons and the arrows work.

### Form

- **Mode.** The tabs "Fill" and "Edit questions". Each person has their own mode.
- **Fill.** The label of a field is its question. A choice is a `radiogroup`, and the arrows move in it.
  The label of an option covers its row, as in the poll, so a click on each place of the row chooses it.
  A required question has `aria-required`, and the word "Required" shows.
- **No answer.** When a person leaves a required field empty, the field gets `aria-invalid` and the
  message "This question needs an answer", which `aria-describedby` ties to the field. Only that person
  sees it. There is no Send button: each answer saves, and the chip shows how many questions have an
  answer.
- **Edit.** A closed question is a button with `aria-expanded`: "Where do we eat?, Required, Short text". A click
  or Enter opens it, and Esc closes it. The open question has a dark border, and only the field in it
  has the focus ring. Alt up and Alt down move it, and so do "Move the question up" and "Move the
  question down". Also: "Duplicate the question", "Delete the question", "Remove Tuesday", "Add an
  option", "Required" (a switch with its word as the label) and "Type of the question".
- **Undo** covers a deleted question, a deleted option and a new type, because each of them can hide an
  answer. The answers stay in the document, so Undo shows them again.
- **Read-only.** The answers show in fields that are `readonly`. A question with no answer shows "No answer
  yet". There is no "Edit questions".

### Sheet

- **Number format.** "Number format: Currency", a menu of radio rows. Each row shows the value of the
  cell in that format: Automatic, Number, Currency, Percent, Date and Text.
- **Colours.** "Text colour" and "Fill colour", menus of radio rows, each with the name of the colour.
- **Keys.** Ctrl B, Ctrl I and Ctrl Z. The arrows move the cell, and Enter starts the edit, as today.
- **How to keep a colour.** The document gets the text of a variable and its light value. Lattice refuses
  `color-mix()` in a cell, but it accepts this form, so each scheme shows its own value, and a
  different app shows the value after the comma. The variables are CSS of the Sheet.

  | Name  | Text                          | Fill                               | Starts from                     |
  | ----- | ----------------------------- | ---------------------------------- | ------------------------------- |
  | Grey  | `var(--inlay-grey, #51606a)`  | `var(--inlay-grey-fill, #eeeff0)`  | `--muted-foreground`            |
  | Green | `var(--inlay-green, #047857)` | `var(--inlay-green-fill, #e6f2ee)` | `--g-accent`                    |
  | Amber | `var(--inlay-amber, #85550d)` | `var(--inlay-amber-fill, #f3eee7)` | `--g-amber`, 20% `--foreground` |
  | Red   | `var(--inlay-red, #b91c1c)`   | `var(--inlay-red-fill, #f8e8e8)`   | `--g-coral`                     |

  A fill is 10% of the text colour on `--background`. The dark values follow the dark tokens. Green is
  not `--primary`, because the livery of a room changes `--primary`.

- **Empty.** The line is the placeholder of the formula bar, only while the sheet has no value.
- **Read-only.** The cells, the cell of the presenter and the sheet tabs. No formula bar, no "Add sheet".

### Code

- **Files.** The tabs "main.js" and "math.js", with the arrows. Each file keeps its caret, its scroll and
  its Undo.
- **Editor.** Its name is the name of the file. Tab leaves the editor, as today, so it does not trap the
  keyboard. A screen reader does not read the line numbers.
- **Colours of the syntax.** Violet for a keyword, blue for a function, green for a text, amber for a
  number. Violet and blue are from the audit, for Code only. Green and amber are those of the sheet.
  Each one has 5.09 to 1 or more on the page and on the active line, in light and in dark.
- **Read-only.** The file tabs stay. The rule of `meet.css` that hides each `toolbar` on the stage hides
  Undo and Redo, and not the files, because the files are a `tablist` beside the toolbar in each place.

### Slides

- **Thumbnail.** "Slide 3: Ship", a button. The arrows move in the list. Alt up and Alt down move the
  slide. A face shows who looks at a slide.
- **"⋯" of a slide.** "Actions of slide 3". It shows on the open slide, and on a slide with the pointer or
  the focus. Duplicate, Move up, Move down and Delete. The Delete key does the same as Delete.
- **After Delete,** the next slide opens. After Duplicate, the copy opens.
- **Phone.** The button is in the line below the slide, because a thumbnail is too small for 44 px.
- **Read-only.** As today: the slide of the presenter, with no list and no tools.

### Doc

- **Comments.** "Comments, 2", a button with `aria-pressed`. The panel stays open or closed for each person.
- **Comment on the selected text.** "Comment on the selected text", or Ctrl Alt M (Command Option M on a
  Mac). The button is beside the line, so it covers no text. On a phone, and while the panel is open,
  a selection goes to the field of the panel, and the button does not show.
- **New comment.** The field has a label, "New comment" or "New comment on “Measure the latency”". "Add
  comment" is off while the field is empty, and Ctrl Enter does the same. With selected text, the
  comment is on that text. With no selected text, it is on the whole document, as each comment of
  step 1. Cancel and Esc give the focus back to the text.
- **Mark.** A click on a mark, or the caret in it, makes the card strong. Enter on a card moves the caret
  to the mark. The comments on the whole document are first, then the cards in the order of the text.
  Two marks on the same text both keep their line.
- **The text was deleted.** The card stays, after the other cards, with the old text. It keeps Resolve.
- **Resolve** removes the card and the mark. It shows the message with Undo.
- **Read-only.** The text, the marks and the cards. No Resolve and no field.

### Board

- **One rule for the selection:** the card with the focus is the selected card, as today, and the editor
  shows the selected card. The card keeps its ring while the focus is in the editor. With no selected card, the editor does not show. The hint of today goes.
- **Delete card.** In the editor of the card, or the Delete key on a card. The focus goes to the next card
  of the lane, so the editor shows that card. After the last card, the editor closes.
- **Assignee.** "Assignee: Ben Okafor", a menu with Nobody and the people of the meeting. A person who left
  stays in the list with "Not in the meeting now", while a card has the name.
- **Tags.** A checkbox for each tag that a card of the board has, in the order of the alphabet. A tag that
  no card has goes away. "Add a tag" opens the field "Name of the tag" in its place. Enter puts the tag
  on the card, and Esc closes the field. A name that the board has already checks that tag. The dot
  has one of the four tag colours of today. The letters of the name choose it, so each person sees
  the same colour.
- **Empty.** "Add the first card" in the first lane adds a card and opens its editor.
- **Read-only.** As today: the lanes and the cards, with no editor.

### Map

- **Feature.** Each row is a button with `aria-pressed`: "Venue area, Area · you edit it". Enter or a click
  selects the feature and moves the map to it. Esc clears the selection.
- **Read-only.** A click moves the map to the feature, and does not select it for an edit.

### Whiteboard

- **Selection bar.** The controls and the keys do not change. Only the frame of Spline
  (`.spline-node-toolbar`) goes, with its padding and its white surface.

## What run 1 checked

- The focus ring: its full colour has 5.09 to 1 or more in light, and 9.08 to 1 or more in dark.
- Each text of the 75 states, in light and in dark: the lowest contrast is 4.60 to 1. A control that is
  off, and the text in a thumbnail, are not in this measure.
- Each control of the phone states that is in view and on: its true touch area is 44 px or more in the
  two directions. The script walks from the centre of the control with `elementFromPoint`. The own
  parts of the page that are smaller (the modes, the scheme button) get a larger touch area.
- The tools of each outline state are on and off as `outline.gts` can do the moves.
- No part goes out of its state, except in a pane that scrolls: the tabs of the documents, the strip, the
  grid, the lanes, and the form on a phone.
- Run 1 did not open the artboard in the canvas app, and did not test Undo of Dovetail in these kinds.
