---
'@inlay-ts/ember': patch
---

`@inlay-ts/ember/board.css` loads the font Inter of the design from the new dependency `@fontsource-variable/inter` (the files of the package, not a font service). Only the board (`.inlay-board`) uses the font: its first font is `Inter Variable`.
