---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
'@inlay-ts/conformance': minor
---

Present a document in a meeting (WI-B4): `present`, `presentation` and `stopPresenting` of
`Meeting`, in the map `meeting:present`. `<MeetingPanel>` has a fifth tab, Documents, with an
open and a present button for each document. With `@onOpenDocument`, a person can follow the
presenter. `MeetingPanelHarness` reads the documents and the presenter, and follows.
