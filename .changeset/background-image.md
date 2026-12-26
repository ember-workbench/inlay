---
'@inlay-ts/effects': minor
'@inlay-ts/ember': minor
---

A person can choose an image as the background of the camera, next to the two levels of the blur.
Give the images to `<MeetingPrejoin @backgrounds>` and `<MeetingCall @backgrounds>`; `blurEngine`
of `@inlay-ts/effects` draws them. A `VideoEffect` of your own gets `{ image: url }` as the second
argument of `start` when the person chooses an image. The new texts are `imageStarting` and
`imageFailed` of `MeetingTexts`.
