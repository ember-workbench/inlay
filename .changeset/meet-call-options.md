---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<MeetingCall>` has a menu on each tile and a More menu in the controls. The user can hide the own tile (a note brings it back, and `@store` keeps the choice for the next call) and can pin one tile as the large tile. A view narrower than 480 px shows one large tile and a strip of small tiles. The large tile is the pinned tile, then a screen share, then the other person who spoke last.
