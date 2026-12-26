# @inlay-ts/effects

Effects for Inlay meetings: a background blur with two levels, and the
[removal of the keyboard sound](#the-keyboard-sound). They run in the browser of the person: no
picture and no sound goes to a server. MediaPipe sends usage
metrics to Google: see [Metrics that MediaPipe sends](#metrics-that-mediapipe-sends).

```sh
pnpm add @inlay-ts/effects @mediapipe/tasks-vision
```

## Use

The engine needs three files: the loader and the binary of MediaPipe, and the model. Your app
serves them, so the browser does not get them from a CDN. With Vite, `?url` gives their URLs:

```ts
import { blurEngine } from '@inlay-ts/effects'
import wasmLoaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import model from '@inlay-ts/effects/models/selfie_segmenter_landscape.tflite?url'

export const blur = blurEngine({ wasmLoaderPath, wasmBinaryPath, model })
```

Then give the engine to the call:

```hbs
<MeetingCall @call={{this.call}} @videoEffect={{this.blur}} @store={{this.store}} />
```

The More menu, the menu of the own tile and the menu of the camera then have the choices Off,
Light blur and Strong blur. The engine loads MediaPipe at the first choice of a blur, not
before.

## Metrics that MediaPipe sends

No picture leaves the browser. But MediaPipe sends usage metrics (counts and timings) to Google at
`https://odml.pa.googleapis.com/v1/log`, one time each minute, from the first blur until the page
closes. MediaPipe has no option to turn this off. Its `NOTICE` file says that your app must get the
consent of its users where the law requires it.

To block the metrics, wrap `fetch` before the first blur. After the first send fails, MediaPipe
sends nothing more. The Inlay Meet page does this (ADR 0014):

```ts
import { refuseMetrics } from '@inlay-ts/effects'

globalThis.fetch = refuseMetrics(globalThis.fetch)
```

A Content-Security-Policy with a `connect-src` that does not allow `odml.pa.googleapis.com` also
works, if your page has a full list of the origins that it connects to.

## Limits

- In a hidden tab, the browser slows the timer of the engine. Other people then see the blurred
  picture change about one time each second.
- The edge of the person is soft. Hair and fast movement can show the background at the edge.
- The size of the blurred picture is fixed when the blur starts. A later change of the camera size
  scales the picture to the first size.
- If MediaPipe fails during a run (for example, the GPU context is lost), the picture stops. Choose
  the blur again to start a new run.

## The keyboard sound

`keyboardEngine` makes a microphone track with no keyboard sound. It is a filter in the Web Audio of
the browser, with no model. It needs one file, which it loads at the first start:

```ts
import { keyboardEngine } from '@inlay-ts/effects'
import worklet from '@inlay-ts/effects/keyboard-worklet.js?url'

export const keyboard = keyboardEngine({ worklet })
```

```hbs
<MeetingCall @call={{this.call}} @soundEffect={{this.keyboard}} @store={{this.store}} />
```

The More menu then has "Remove keyboard sound", which is off until the person turns it on.

- The file is 2.8 KB with gzip. The filter uses near 3 percent of one core, and adds 43 ms to the
  delay of the microphone.
- It removes the keys in the pauses of the speech. A key that comes under a voice stays.
- A hard consonant after a pause can be less loud.

[ADR 0016](../../docs/adr/0016-keyboard-sound.md) has the measurements and the alternatives.

## The model

`models/selfie_segmenter_landscape.tflite` is the MediaPipe Selfie Segmenter (landscape,
144 × 256), from
<https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape>. Its license
is Apache-2.0: `models/LICENSE` has the text. SHA-256:
`490e9ea734313e0de10fa0cd9e3c6133e36ea4db2b7a49bde9ef019f72796b8e`.
