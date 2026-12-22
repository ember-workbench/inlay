---
'@inlay-ts/effects': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The new package `@inlay-ts/effects` has `blurEngine(files)`: a background blur for `<MeetingCall @videoEffect>`. The MediaPipe Selfie Segmenter finds the person in the browser of the person, and the engine gives the call a track with the background blurred, light or strong. The host app serves the MediaPipe files and the model. MediaPipe sends usage metrics (never pictures) to Google: `refuseMetrics(fetch)` blocks them, and the Meet page uses it. See ADR 0014.

`<MeetingPrejoin @videoEffect @store>` has the background choice too: the preview shows the blur, and the call starts with it. In the tile menu of an other person, a host has "Ask to mute".
