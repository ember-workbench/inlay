---
'@inlay-ts/ember': patch
---

- `<MeetingPrejoin>` stops the camera and the microphone when the browser gives no list of the
  devices, and the last one of two quick choices of a device wins.
- `<MeetingSetup>` takes four images in a message at most, also from two drops at one time, and
  releases the images that the person did not send.
- `<MeetingSetup>` does not send the message at an Enter that ends a word of an input method.
- `<MeetingCall>` uses a value of `@colourOf` only when it is one colour.
