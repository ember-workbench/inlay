---
'@inlay-ts/lattice': patch
---

Fixes of `sheetCollab`:

- When a workbook refuses an op of an apply, the ops before it have an undo step.
- The undo of a new name such as `constructor` removes the name. Before, it threw.
- When the peers remove the last sheet again, the document gets a new empty sheet. Before, the
  workbook kept the removed sheet.
