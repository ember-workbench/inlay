---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<MeetingCall @videoEffect>` takes the engine of a background blur from the host app. With it and a camera, the More menu, the menu of the own tile and the menu of the camera have the background choices: off, light blur and strong blur. The call gets the track of the engine in place of the camera. A new camera gets the blur before the call gets its picture. When the engine refuses, the call says so and the camera continues. `@store` keeps the choice for the next call.
