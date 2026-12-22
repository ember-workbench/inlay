---
'@inlay-ts/ember': patch
---

The lifted card of `@inlay-ts/ember/board.css`:

- Its whole shadow shows. The preview of a drag is fixed to the window, and CSS anchor positioning puts it on the board, so the board and the elements around it that scroll or clip do not cut the shadow. The lanes scroll as before. These rules are in `@supports (position-anchor: --a) and (anchor-scope: all)`: a browser without anchor positioning or without `anchor-scope` keeps the preview where Lattice puts it, and the board can cut the shadow.
- A vertical drag does not tilt the card when the pointer stops. The rest angle of 1.8deg comes only after a clear horizontal move (more than 3px between two pointer events), in the direction of the last clear horizontal move. So the jitter of 1px of a real mouse or finger gives no rest angle. The CSS reads only `--lt-board-drag-tilt` of Lattice, and it uses only `calc()`, `max()` and `clamp()`: a browser without `abs()` or `sign()` keeps the transform and the transition.
