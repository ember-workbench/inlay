# Slides demo

Two people edit one deck of slides, as in an office suite. Each pane is one person: Ana has the first window, and Ben has the second window. The slides demo uses the Yjs engine.

Each slide is a record of the deck, and the body of each slide is its own Tiptap field (`slide:<id>`) of the same document. The text of a slide merges character by character, so two people can type on the same slide.

## Try it in this page

1. Type on the slide of Ana. The text shows on the same slide of Ben.
2. Type a new title in the slide title field of Ana. The list of slides of Ben shows the new title.
3. Click **New slide**. The new slide shows at the end of the deck in both windows.
4. Choose a slide in the deck of Ana.
5. In the deck of Ben, follow Ana: the deck of Ben shows her slide.
6. Click **Full screen** to give each window more room. Press Escape to go back.

## Try it with a second person

1. Click **Start a room**. The page opens a room on the demo relay.
2. Click **Copy link**, then send the link to the second person.
3. The second person opens the link in a different browser.
4. Each person edits the document. The changes show on both screens.

The note above the panes tells you where the panes sync. When the relay cannot be reached, or
does not send the room in time, the panes sync in this page only.

## The demo

<SlidesDemo />
