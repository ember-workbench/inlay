# 0014: A background blur with MediaPipe in the browser, behind a seam in the call

Status: accepted (2026-12-21). The maintainer chose the blur, two levels and MediaPipe in the
browser in the plan of the Meet call UI (the ten questions of 2026-12-21), approved the design
canvas (board 5), and approved the new package and its dependency on 2026-12-21.

## Context

A person in a call wants to hide the room behind them. Other meeting apps blur the background.
The decision has three parts: where the model runs, how `<MeetingCall>` gets the effect, and where
the files of the model come from.

## Decisions

- **The model runs in the browser of the person.** The MediaPipe Image Segmenter with the Selfie
  Segmenter model (landscape, 144 × 256) finds the person in each frame. No picture goes to a
  server. A canvas draws the frame blurred, then the person sharp on top, and
  `canvas.captureStream()` gives the new track.
- **A seam in the call, an engine in a new package.** `<MeetingCall @videoEffect>` takes an object
  with `start(track, level)`, which gives a run (`track`, `stop()`). The call keeps the state in
  the `Effect` region of `CallMachine` (`Off`, `Loading`, `Light`, `Strong`, `Failed`).
  `@inlay-ts/ember` has no MediaPipe dependency. The engine is `@inlay-ts/effects`
  (`blurEngine(files)`), with `@mediapipe/tasks-vision` as its one runtime dependency.
- **The host app serves the files.** The engine takes the URLs of the MediaPipe loader, the
  MediaPipe binary and the model. The model file is in the package (`models/`). With Vite, `?url`
  imports give the URLs, so the browser does not get them from a CDN.
- **Lazy load.** The engine imports MediaPipe at the first `start`, not when the page loads. A
  failed load is not kept, so "Try again" loads it again.
- **GPU first.** The engine asks MediaPipe for the GPU delegate, and uses the CPU delegate when
  the GPU one does not start.
- **The camera continues.** A run never stops the camera track. When the engine refuses, the call
  keeps the plain camera and shows a note with "Try again". A new camera gets the blur before the
  call gets its picture.

- **The Meet page blocks the metrics of MediaPipe.** MediaPipe sends usage metrics (counts and
  timings, never pictures) to `odml.pa.googleapis.com` one time each minute, and has no option to
  turn this off. The maintainer chose on 2026-12-21 to block it on the Meet page. The page wraps
  `fetch` with `refuseMetrics` from `@inlay-ts/effects`, which refuses only that host. After the
  first send fails, MediaPipe sends nothing more. A `connect-src` policy was the first choice, but
  the Whisper engine gets its model from Hugging Face hosts that no build variable names, so a
  full list of origins could break captions. The README of the package tells other apps about the
  metrics.

## An image as the background (proposed on 2026-12-26)

The owner asked for a draft of this. It is not accepted yet.

- **The same engine.** `start(track, background)` takes a level of the blur or `{ image: url }`. The
  canvas draws the image, cut to the shape of the picture, and then the person. There is no new
  dependency and no new file: the 13.8 MB binary (3.8 MB with gzip), the 0.35 MB loader, the 0.17 MB
  bundle and the 0.25 MB model are the files of the blur. The licence of MediaPipe and of the model
  is Apache-2.0.
- **The processor.** The image is drawn one time at the size of the picture, so a frame costs one
  copy of a canvas in the place of the blur. On a machine with no GPU, the model takes one whole
  core at 1280 by 720, with the blur and with the image. We did not measure a machine with a GPU.
- **The host app gives the images.** `@backgrounds` of `<MeetingPrejoin>` and `<MeetingCall>` is a
  list of an id, a label and an address. Without it, the choices are as before. The address of a
  file of the person (`URL.createObjectURL`) works, and the file stays on the device.
- **The room does not show by accident.** The engine loads the image before a run starts. A kept
  image that the host app does not have now is the strong blur, not the plain camera.
- **State.** The `Effect` region has the state `Image`. The store keeps `image:` and the id.

## Consequences

- The site gets about 14 MB of MediaPipe binary and 250 KB of model. A browser loads them only
  when the person turns on a blur.
- In a hidden tab, the browser slows the timer of the engine to about one frame each second. The
  person sees the blur again when the tab is visible. A later change can move the work to a
  `MediaStreamTrackProcessor` in a worker (a `shortcut:` comment in the code marks it).
- The engine uses the canvas `filter` for the blur. A browser with no canvas filter gets a blur
  from a small copy of the frame, scaled up.

## The model

`selfie_segmenter_landscape.tflite`, from
<https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape>, license
Apache-2.0, SHA-256 `490e9ea734313e0de10fa0cd9e3c6133e36ea4db2b7a49bde9ef019f72796b8e`.

## Confirmation

- Unit tests of the arithmetic of the blur (`packages/effects/tests/blur.test.ts`).
- Render tests of the seam with a fake engine (`test-app/tests/ember/meeting-test.gts`).
- An end-to-end test on the built site with the fake camera of Chrome
  (`e2e/tests/meet-call.spec.ts`): the light blur starts, the call sends the canvas track, and the
  other person sees a picture.
