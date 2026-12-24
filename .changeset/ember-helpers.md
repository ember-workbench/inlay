---
'@inlay-ts/ember': patch
---

- The scripted setup agent takes no date that the calendar does not have, for example 31 February.
- An agenda item of the draft with 0 minutes gets the default minutes, so the room opens.
- `RemoteSetupAgent` sends a turn that the server takes, also with a large library, long names and
  a document with no title.
- Talk listens when the meter of the microphone cannot start, and stops a stream with no sound.
- Talk continues when the voice of the server and the fallback voice both fail.
- The initials of a name and the mark of a brand are whole characters, for example an emoji.
- `isCameraQuality` takes only the qualities of the list.
- A choice of the view in a store that is full or blocked throws no error.
- The `.ics` file escapes a carriage return in a text.
