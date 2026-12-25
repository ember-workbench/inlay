---
'@inlay-ts/effects': patch
---

A blur run ends when the camera ended while the model loaded, and a blur that fails at its first
frame leaves no timer and frees the camera.
