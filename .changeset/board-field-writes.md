---
'@inlay-ts/core': minor
'@inlay-ts/lattice': minor
---

A field write keeps the change of one field of a record when a different person moves the record or changes a different field at the same time (ADR 0013).

- `@inlay-ts/core`: `Records.setField(id, field, value)` writes one field in its own key of the map. `undefined` removes the field. `get`, `all`, `children` and `tree` show the records with their field writes. `move` writes only the rank and the parent, `patch` writes a field that has a field write with a field write, and `remove` deletes the field writes. `withFields`, `fieldKey` and `fieldKeyParts` let a binding read the field writes.
- `@inlay-ts/lattice`: `Board.setField(id, field, value)` writes one field of a card. `items` shows the cards with their field writes, and `move` keeps them.
