---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`MeetingPrejoin` asks the camera for a picture of 1280 by 720, so the call is not 640 by 480. The
Raise hand control of `MeetingPanel` has a hand icon. On the join screen, a microphone or a camera
that is off is red.

`MeetingPrejoin` has a Picture quality control (360p, 720p, 1080p), and `PrejoinChoice` has the
`quality`. New exports: `CAMERA_QUALITIES`, `DEFAULT_CAMERA_QUALITY`, `cameraSize` and
`isCameraQuality`. `MeetingPrejoinHarness` has `quality` and `chooseQuality`.
