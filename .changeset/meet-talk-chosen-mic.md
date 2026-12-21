---
'@inlay-ts/ember': patch
---

"Talk" skips the speech recognition of the browser when the host chooses a microphone other than the default. The browser hears only its default microphone, so the next engine hears the chosen one.
