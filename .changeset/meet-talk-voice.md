---
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

"Talk" on the setup page: the bars around the big button follow the level of the microphone, and of the voice of the agent. The host chooses the microphone (`@microphoneId`, `@onChooseMicrophone`) and the voice of the replies (`@speakers`). The microphone is off while the agent works and speaks, and a new engine starts after the reply, so the agent does not hear itself. "Read replies aloud" shows when it is off. New: `serverSpeaker` (the voice of a transcript server, `POST /speak`), `bestVoice`, `sentences`, and a `level` for `SetupSpeaker`. `browserSpeaker` reads in the best voice of the browser. The harness has `microphones`, `chooseMicrophone`, `microphoneNote`, `voices`, `chooseVoice`, `voiceBarCount` and `voiceLevel`.
