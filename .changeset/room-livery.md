---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The livery of one room. `Meeting.setLivery` writes the brand, the five colours, the corners and
the font into the key `livery` of `meeting:info`, and `Meeting.livery()` reads them. A reader
takes only hex colours, the corners of `ROOM_RADII` and the fonts of `ROOM_FONTS`, and a brand of
text up to `ROOM_BRAND_LIMIT` characters; for a value that is not valid, it gives no livery.
`roomLivery` and `roomLiveryValue` do the same checks. `openRoom` of `@inlay-ts/ember` writes the
livery of the preset. `<MeetingSetup @maxDocuments>` takes no more documents than a room keeps.
`MeetingSetupHarness` has `canAddDocument`, `documentLimit` and `canOpenRoom`.
