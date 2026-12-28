# 0020: Close a document for one person, and open it again

Status: accepted (2026-12-28). The owner decided on 2026-12-27 that Close is for one person, and that
the person can open the document again. The code has CT-1 to CT-3. CT-4 is not built.

## Context

- A tab of the workspace can open and rename its document. It has no Close control, and the machine
  of the page has no event that goes back to `Document.None`.
- `Meeting.closeDocument(id)` of `@inlay-ts/core` removes the record from `meeting:documents`, for
  each person. No page calls it.
- `archiveMeeting` saves the documents of `meeting:documents` ([ADR 0008](0008-storage-module.md)).
  A document with no record is not in the archive.
- [ADR 0009](0009-drive.md) has a rewrite of 2026-12-21 that is not on `main`. In it, a document has
  an owner and a room of its own, and a meeting is one of the places that show it. A document that
  leaves `meeting:documents` loses its grant. The server saves a version when the last person leaves
  the document.

## Three different actions

| Action                  | For whom    | What it changes                         | Where             |
| ----------------------- | ----------- | --------------------------------------- | ----------------- |
| Close                   | This person | The tabs of this page                   | This ADR          |
| Remove from the meeting | Each person | `meeting:documents`, and the grant      | DR-14 of ADR 0009 |
| Delete                  | Each person | The document in the storage (the trash) | The Drive         |

## Decisions

- **Close writes nothing to the meeting or to the storage.** The record stays in
  `meeting:documents`. So the archive, the grant and the tabs of the other people do not change.
  This is correct with each version of ADR 0009.
- **The page keeps the closed documents.** It keeps a set of record ids for each room, in
  `sessionStorage`, as it keeps the id of the person. A reload keeps the tabs closed, and a new
  browser tab shows each document. When the browser blocks the store, the set ends with the page.
- **The set has the closed documents, and not the open ones.** So a document that a different person
  adds shows as a new tab, as today.
- **To open is to open again.** `#loadDocument` removes the id from the set. Each way to open a
  document goes through it: the Documents tab of the panel, a card in the chat, the Present menu and
  a link.
- **The tab row, the first document and the empty workspace use the open tabs.** The panel, the
  Present menu, Invite, the end screen and the archive continue to use all the documents.
- **`#openFirst` ignores a closed document.** It runs at each change of the meeting. Without this
  rule, one chat message opens the closed document again.

### The controls

- **Close.** One button, "Close <title>", is after the tabs and before New document. It closes the
  selected tab. When no document is open because one did not open, it closes that one. A tab is a `<button>`, so it cannot contain a Close button.
- **Fast ways.** Delete on a tab, and a middle click on a tab.
- **The next tab.** The tab to the right opens, or else the tab to the left. It gets the focus.
- **Open again.** The New document menu gets a list, "Closed documents", when there is one or more.
- **All tabs closed.** The workspace shows "Closed documents" above the kinds of a new document. The
  first closed document gets the focus.
- **A live document.** The presenter cannot close the document that they present. The button is
  disabled, and its hint is "Stop presenting to close this document". The sentence "The presenter
  closes the document" in the [design of present](../design/meet-present/README.md) is about Remove
  from the meeting.

### The machine

The region `Document` gets one event, `closeTab`. The name is different from `closeDocument` of the
meeting, which is for each person.

| From             | Event                   | Guard                                                     | To        | Effect                                         |
| ---------------- | ----------------------- | --------------------------------------------------------- | --------- | ---------------------------------------------- |
| `Open`, `Failed` | `closeTab`              | Not on the stage, and the document is not presented by me | `None`    | Clears `shownDocument` and `wantedDocument`    |
| `None`           | `openDocument` (exists) | `canOpenDocument`                                         | `Opening` | The page loads the next tab, or the closed one |

```mermaid
stateDiagram-v2
  [*] --> None
  None --> Opening: openDocument, newDocument
  Opening --> Opening: openDocument
  Opening --> Open: documentOpened
  Opening --> Failed: documentFailed
  Open --> Opening: openDocument, newDocument
  Failed --> Opening: openDocument, newDocument
  Open --> None: closeTab
  Failed --> None: closeTab
```

- The page sends `closeTab`, and then `openDocument` for the next tab. With no next tab, the machine
  stays in `None`.
- `Opening` permits `openDocument` for an other document (added on 2026-12-28): the newer click wins.
- `Opening` does not permit `closeTab`: a late answer of the relay would show the document in `None`.
- A stale `shownDocument` must not be possible in `None`. With it, Present of the closed document
  does not open the document, and the end of the stage opens the closed one.
- A middle click on a tab that is not selected changes only the set, and sends no event. The page
  refuses it for the document that this person presents.

## The connection of a closed document

| Step                       | The connection after Close                                                       |
| -------------------------- | -------------------------------------------------------------------------------- |
| 1. This ADR                | It stays until the person leaves the room, as it does today for each opened tab. |
| 2. With the rooms of DR-10 | It ends after the relay has each edit of the person.                             |

Step 2 is necessary for the storage: while a closed document has a connection, the person is still in
its room, and the server does not see that the last person left.

- `RoomDoc` gets a promise that resolves when `DocSession.synced` is true. The page then calls
  `stop()`. An earlier `stop()` loses the edits that the relay does not have, because the page keeps
  them only in memory.
- The page keeps the connection when the person opened the document again, or when the stage shows it.
- A poll keeps its connection: its turnout counts the people who are in the document.
- When a grant ends, the record leaves `meeting:documents`. The page then removes the tab with
  `closeTab`, and removes the id from the set, so a second share shows the document again.

## Work items

| #    | Item                                                                            | Depends on |
| ---- | ------------------------------------------------------------------------------- | ---------- |
| CT-1 | `closeTab` in `machine.ts`, with `design.ts`, `tours.ts` and `ui.html`          | This ADR   |
| CT-2 | The set of closed documents, the open tabs and `#openFirst` in `meet.gts`       | CT-1       |
| CT-3 | The Close control, the keys, the two "Closed documents" lists and the e2e tests | CT-2       |
| CT-4 | Step 2: the end of the connection                                               | DR-10      |

CT-1 to CT-3 change only `docs-app`. No package gets a new version.

## Alternatives

- **Remove the record for each person.** One click then takes the document from the other people, and
  the archive does not have it. Refused: the owner decided that Close is for one person.
- **Keep the closed documents in the meeting record.** A second device then has the same tabs. But
  each person writes view state into a shared document, and the id of a person is different in each
  browser tab. Refused. It can change with the accounts of DR-9.
- **A list of the open tabs.** A new document of a different person then does not show. Refused.
- **End the connection at once.** It can lose edits. Refused.

## Consequences

- A closed document still uses one of the 16 places of the room.
- Until step 2, the other people continue to see the person in the people of a closed document.
- When a document does not open while a different one shows, only a middle click or Delete closes it.
- Close is not a way to hide a document from other people.

## Confirmation

Unit tests of the machine: `closeTab` from `Open` and `Failed`; refused in `Opening`, on the stage and
for the document that this person presents.

Acceptance tests of the page:

1. Close the only document, then a chat message comes. The document stays closed.
2. Close a tab. The tab of the other person stays, and `meeting.documents()` still has the record.
3. Open a closed document from the panel, the menu, the empty workspace and a chat card.
4. Present a closed document. Its tab comes back.
5. A different person adds a document after all tabs are closed. It opens.
6. Load the page again. The closed tabs stay closed.
7. An edit just before Close is there after the document opens again.

An axe check covers the tab row with the Close control.
