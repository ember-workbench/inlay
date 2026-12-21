---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

A web address in a chat message of `<MeetingPanel>` is a link that opens in a new tab. With the
new `@unfurl` argument, the first link of a message has a preview card: the site, the title, the
description and the picture of the page. `remoteUnfurl(server)` asks a server for the preview
(`GET /unfurl?url=`); the setup agent server of the meet page has that path, with the guard for
public addresses. `@inlay-ts/core` has `linkParts`, `firstLink` and `parseLinkPreview`.
`MeetingPanelHarness` has `links`, `linkAddress` and `previews`.
