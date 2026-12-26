---
'@inlay-ts/core': minor
---

`RecordHistory`: the undo and redo of one person on the records of a document. Give `history.map` to
`records` or to `board`, and put each action in `history.step`. An undo takes back only the writes
of this person: a value that a different person wrote after them stays. It works on each engine.
