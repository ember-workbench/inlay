---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The user changes the microphone, the camera and the speaker during the call. `<MeetingCall @devices>` shows a device menu at the side of the microphone and the camera control, gives the track of the new device to the call (`@onDevice` tells the host app), and says so when the browser refuses a device. A host app with its own controls uses `<MeetingDeviceMenu @menu={{controls.microphoneMenu}} />`.
