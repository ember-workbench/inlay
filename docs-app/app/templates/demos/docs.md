# Docs demo

Two people write one document, as in an office suite. Each pane is one person: Ana has the first window, and Ben has the second window. The text merges character by character, so two people can type in the same paragraph. The docs demo uses the Yjs engine.

The document is the rich text of Dovetail: a Tiptap editor on the field `default` of the document, through `@dovetail-ts/tiptap`. The name of the file is a key of a map of the same document.

## Try it in this page

1. Type in the document of Ana.
2. The text shows in the document of Ben, and the caret of Ana shows where she types.
3. Select a word, then click **Bold** in the toolbar. The word is bold in both windows.
4. Type a new name in the file name field of Ana. The window of Ben shows the new name.
5. Select a word, then click **Comment** in the toolbar. Type the comment and press Enter. The word gets a mark in the colour of Ana, and the button tells the count of comments.
6. Click **1 comment** in the window of Ben. Ben can reply to the comment and resolve it. A person can show the resolved comments and open one again.
7. Click **Full screen** to give each window more room. Press Escape to go back.

## Try it with a second person

1. Click **Start a room**. The page opens a room on the demo relay.
2. Click **Copy link**, then send the link to the second person.
3. The second person opens the link in a different browser.
4. Each person edits the document. The changes show on both screens.

The note above the panes tells you where the panes sync. When the relay cannot be reached, or
does not send the room in time, the panes sync in this page only.

## The demo

<DocsDemo />
