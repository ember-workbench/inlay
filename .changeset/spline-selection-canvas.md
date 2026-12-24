---
'@inlay-ts/spline': patch
---

- The selection in the presence loses an element that the person or a peer removes.
- `toJsonCanvas` keeps the elements with a type of the app, and leaves out an edge to a node that
  is not there.
- `fromJsonCanvas` refuses a node with a size below 0. Before, it wrote a node that never showed.
