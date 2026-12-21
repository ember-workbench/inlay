---
'@inlay-ts/ember': patch
---

"Talk": when the speech recognition of the browser gives no word for 2 s while the microphone hears speech, the page takes the next engine and asks the person to say it again (`SetupVoice.notice`). Mute stops the engine too, so it also stops the speech recognition of the browser, which hears the microphone on its own.
