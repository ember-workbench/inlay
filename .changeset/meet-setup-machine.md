---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

The setup page runs on one statechart, `SetupMachine`: the step, the room, the mode and Talk.
Mute mutes the whole conversation: the microphone and the voice of the agent. A room that did
not open says so, and the next click opens it.
