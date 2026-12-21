---
'@inlay-ts/ember': minor
---

Talk says a short word ("Okay") at once when the words of the person go to the agent. A server
voice loads the short words when Talk starts (`SetupSpeaker.prepare` and `acknowledge`). The first
piece of a long reply with no comma is its first 5 words, so the voice starts sooner.
