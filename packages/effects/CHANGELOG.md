# @inlay-ts/effects

## 0.15.1

No changes in this release.

## 0.15.0

No changes in this release.

## 0.14.1

No changes in this release.

## 0.14.0

### Patch Changes

- 08b3a88: A blur run ends when the camera ended while the model loaded, and a blur that fails at its first
  frame leaves no timer and frees the camera.

## 0.13.0

No changes in this release.

## 0.12.0

No changes in this release.

## 0.11.0

### Minor Changes

- c39b773: The new package `@inlay-ts/effects` has `blurEngine(files)`: a background blur for `<MeetingCall @videoEffect>`. The MediaPipe Selfie Segmenter finds the person in the browser of the person, and the engine gives the call a track with the background blurred, light or strong. The host app serves the MediaPipe files and the model. MediaPipe sends usage metrics (never pictures) to Google: `refuseMetrics(fetch)` blocks them, and the Meet page uses it. See ADR 0014.

  `<MeetingPrejoin @videoEffect @store>` has the background choice too: the preview shows the blur, and the call starts with it. In the tile menu of an other person, a host has "Ask to mute".
