---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
---

A person has one colour in a meeting, and the call knows if a camera is off.

- `Meeting.join` gives a person a turn, and `Meeting.colourOf` gives the colour of that turn
  (`PERSON_COLOURS`).
- `<MeetingCall @mediaOf>` takes what a peer says about the camera and the microphone. A camera that
  is off gives the initials in place of a black picture.
- `<MeetingCall @colourOf>` also gives the colour of the user (the id is `local`).
