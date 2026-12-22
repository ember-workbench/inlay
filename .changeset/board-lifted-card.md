---
'@inlay-ts/ember': patch
---

The lifted card of `@inlay-ts/ember/board.css`:

- Its whole shadow shows. The preview of a drag is fixed to the window, and CSS anchor positioning puts it on the board, so the board and the elements around it that scroll or clip do not cut the shadow. The lanes scroll as before.
- A straight vertical drag does not tilt the card. The rest angle of 1.8deg comes only after a horizontal move, in the direction of the last horizontal move. The CSS reads only `--lt-board-drag-tilt` of Lattice.
