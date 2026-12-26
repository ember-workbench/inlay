# Outline

`<Outline>` shows the records of an outline document as a tree. It uses the `tree` and
`treeitem` roles, and each move has a keyboard path.

## The records

An outline document gives its records: `openDoc(handle, 'outline')`. Each record has a `title`.
In a test or a story, records on a `MemoryMap` do the same with no CRDT engine:

```ts
const items = records(new MemoryMap())
items.put({ id: 'plan', title: 'Plan the release' })
items.put({ id: 'prd', title: 'Write the PRD' })
```

## Show the outline

```ts
await render(<template><Outline @records={{items}} @label='Release plan' /></template>)
```

`@label` is the accessible name of the tree. Give `@awareness` to write the selection of the
focused item, and to show a ring with the name of each other person who selects an item.

## The keyboard

| Key                        | What it does                                           |
| -------------------------- | ------------------------------------------------------ |
| Enter, F2                  | Starts the edit of the text.                           |
| Enter, in the text         | Adds an item below, and starts its edit.               |
| Escape, in the text        | Ends the edit.                                         |
| Delete                     | Deletes the item and the items in it.                  |
| ArrowUp, ArrowDown         | Moves the focus to the item above or below.            |
| ArrowRight                 | Opens a closed item, or moves the focus to its child.  |
| ArrowLeft                  | Closes an open item, or moves the focus to its parent. |
| Tab                        | Makes the item a child of the item above it.           |
| Shift+Tab                  | Moves the item after its parent.                       |
| Alt+ArrowUp, Alt+ArrowDown | Moves the item before or after its sibling.            |

A click on a text also starts its edit. An item with no text goes when its edit ends. In the text,
Tab and Shift+Tab move the item, and the edit goes on. With `@readOnly`, only the keys that move the
focus work.

An item with children has a button that opens and closes it. A closed item shows the number of the
items in it, for example "4 items". Which items are closed is local state: it is
not in the document.

## Concurrent moves

The tree reads the records with the read rule of `@inlay-ts/core`. A record with a deleted
parent shows under the root. When two people move two items under each other at the same time,
the item with the smallest id shows under the root. Each record shows one time.

## Test it

`OutlineHarness` reads the visible items and presses keys on an item:

```ts
const outline = new OutlineHarness(ember())
await outline.press('Write the PRD', 'Tab')
await outline.lines.should.deep.equal(['Plan the release', '  Write the PRD'])
```
