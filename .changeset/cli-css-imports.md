---
'@inlay-ts/cli': patch
---

The registry reads the `@import` rules of each style sheet that an item copies. A bare specifier gives a package to install: `add board-card` and `add board-lane-header` now install `@fontsource-variable/inter`, which `board.css` imports. Before this change, the copy of `board.css` stopped the CSS build of the app.
