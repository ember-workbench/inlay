---
'@inlay-ts/core': minor
'@inlay-ts/lattice': minor
'@inlay-ts/ember': minor
---

A field write keeps the change of one field of a record when a different person moves the record or changes a different field at the same time (ADR 0013).

- `@inlay-ts/core`: `Records.setField(id, field, value)` writes one field in its own key of the map. `undefined` removes the field. `get`, `all`, `children` and `tree` show the records with their field writes. `move` writes only the rank and the parent, `patch` writes a field that has a field write with a field write, and `remove` deletes the field writes. `withFields`, `fieldKey` and `fieldKeyParts` let a binding read the field writes.
- `@inlay-ts/lattice`: `Board.setField(id, field, value)` writes one field of a card. `items` shows the cards with their field writes, and `move` keeps them.
- `@inlay-ts/core`: each `Records` keeps an index of the field keys, so `get` reads only the keys of its record, not all the entries of the map.
- `@inlay-ts/ember`: each tag of a card has its own field, `tag:<name>` (`true` or `false`), so two people who change two different tags of one card at the same time keep the two changes. `tagField(name)` gives the field of a tag, and `Board.setField(id, tagField(name), on)` writes it. `cardTags(card, order)` gives the tags of a card. `boardCardOf` shows the tags of the palette first, in the order of the palette. The `tags` list of an old card stays, and a tag field changes only its tag.

Compatibility cost (accepted by the owner on 2026-12-22): a client of version 0.8.x or earlier does not read the field writes and the tag fields. It shows the value of the record without them, for example an old title or the old `tags` list. Use the new version on all the clients of a document.
