---
'@inlay-ts/core': patch
---

The remote transcriber records at once, and sends the audio when the socket opens: a server that
answers slowly does not lose the first words.
