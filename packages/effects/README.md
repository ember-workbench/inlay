# @inlay-ts/effects

Video effects for Inlay meetings. The first effect is a background blur with two levels. The
model runs in the browser of the person: no picture goes to a server.

```sh
pnpm add @inlay-ts/effects @mediapipe/tasks-vision
```

## Use

The engine needs three files: the loader and the binary of MediaPipe, and the model. Your app
serves them, so the browser asks no other site. With Vite, `?url` gives their URLs:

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

## Limits

- In a hidden tab, the browser slows the timer of the engine. Other people then see the blurred
  picture change about one time each second.
- The edge of the person is soft. Hair and fast movement can show the background at the edge.

## The model

`models/selfie_segmenter_landscape.tflite` is the MediaPipe Selfie Segmenter (landscape,
144 × 256), from
<https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Landscape>. Its license
is Apache-2.0. SHA-256:
`490e9ea734313e0de10fa0cd9e3c6133e36ea4db2b7a49bde9ef019f72796b8e`.
