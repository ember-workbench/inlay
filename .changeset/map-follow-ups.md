---
'@inlay-ts/ember': patch
'@inlay-ts/test-support': patch
---

`<Inlay::MapFollow>` writes the pointer of the user at most one time in each frame. A chip says its
state in its name (`Follow Ben`, `Following Ben`) and has no `aria-pressed`. If you update from
0.8.0: a click on the chip of the followed person stops follow, so `MapHarness.follow` also stops
it. The button `Stop follow` is now `Stop`. The element of the component is a size container, so
its parent must give it a width.
