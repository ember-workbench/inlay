---
'@inlay-ts/ember': minor
---

"Talk" answers sooner. The page waits 0.4 s after a final text of the transcript server, which already waited for 0.7 s of silence. The voice reads the reply while the agent writes it (`SetupSpeaker.open`, `SpeechStream`, `sentenceFeed`), and the first piece ends at the first comma. `serverSpeaker` has a `speed`, and starts each piece at the end of the one before it, so there is no gap. `browserSpeaker` reads a little faster than normal.
