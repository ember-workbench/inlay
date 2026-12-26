// The call controls of `<MeetingCall>` as one Switchyard statechart: the screen share, the
// transcript of the user, the own tile, the pin, the captions, the stage and the video effect. The component does the work of each emit, and sends each result of
// the browser and of the engine as an event. Each state value and each event method has a JSDoc
// line.
import { Machine, State, region, transition } from '@switchyard-ts/core'
import type { AudioPlace } from '@inlay-ts/core'
import type { BackgroundChoice } from './background.ts'

/** The screen share of the user. */
export class Share extends State {
  declare private readonly brand: never
  /** The user shares no screen. */
  static None = Share.of('none')
  /** The browser asks the user which screen to share. */
  static Asking = Share.of('asking')
  /** The user shares a screen. */
  static On = Share.of('on')
  /** The share did not start. The call says so until the next try. */
  static Failed = Share.of('failed')
}

/** The engine that writes the words of the user into the transcript. */
export class Transcript extends State {
  declare private readonly brand: never
  /** No engine runs: the transcript is off, or the user is muted. */
  static Off = Transcript.of('off')
  /** An engine writes the words of the user. */
  static On = Transcript.of('on')
  /** No engine started, or the last one ended. The call says so. */
  static Failed = Transcript.of('failed')
}

/** The tile of the user in the own view. Other people see the user in each state. */
export class SelfView extends State {
  declare private readonly brand: never
  /** The tile of the user is with the other tiles. */
  static Shown = SelfView.of('shown')
  /** The user hid the own tile. A note brings it back. */
  static Hidden = SelfView.of('hidden')
}

/** The pin of the user: one tile that stays the large tile, in the view of the user only. */
export class Pin extends State {
  declare private readonly brand: never
  /** No tile has a pin. */
  static None = Pin.of('none')
  /** One tile has the pin: `pinned` is its id. */
  static Pinned = Pin.of('pinned')
}

/** A change of the microphone or of the camera during the call. */
export class Device extends State {
  declare private readonly brand: never
  /** No change is in progress. */
  static Steady = Device.of('steady')
  /** The view asked the browser for the new device. */
  static Changing = Device.of('changing')
  /** The browser refused the device. The call continues with the device before it. */
  static Failed = Device.of('failed')
}

/** The video effect of the camera of the user: a blur of the background, or an image. */
export class Effect extends State {
  declare private readonly brand: never
  /** The call has the plain camera. */
  static Off = Effect.of('off')
  /** The view asked the engine for the background. The camera before it continues. */
  static Loading = Effect.of('loading')
  /** The call has the camera with a light blur. */
  static Light = Effect.of('light')
  /** The call has the camera with a strong blur. */
  static Strong = Effect.of('strong')
  /** The call has the camera with an image as the background. */
  static Image = Effect.of('image')
  /** The engine refused. The call has the plain camera, and says so. */
  static Failed = Effect.of('failed')
}

/** The captions: the last line of the transcript on the video, in the view of the user only. */
export class Captions extends State {
  declare private readonly brand: never
  /** The view shows no captions. */
  static Off = Captions.of('off')
  /** The view shows the captions while the meeting writes a transcript. */
  static On = Captions.of('on')
}

/** Where the browser shows the call. */
export class Stage extends State {
  declare private readonly brand: never
  /** The call is in the page. */
  static Window = Stage.of('window')
  /** The call fills the screen. */
  static Full = Stage.of('full')
  /** The large tile is in a floating window (picture-in-picture). */
  static Floating = Stage.of('floating')
}

/**
 * The call controls. It emits `askScreen`, `stopScreen`, `askDevice`, `askFull`, `askFloating`,
 * `askWindow`, `askEffect` and `stopEffect`.
 */
export class CallMachine extends Machine<{
  share: Share
  transcript: Transcript
  selfView: SelfView
  pin: Pin
  device: Device
  captions: Captions
  stage: Stage
  effect: Effect
}> {
  @region(Share) declare share: Share
  @region(Transcript) declare transcript: Transcript
  @region(SelfView) declare selfView: SelfView
  @region(Pin) declare pin: Pin
  @region(Device) declare device: Device
  @region(Captions) declare captions: Captions
  @region(Stage) declare stage: Stage
  @region(Effect) declare effect: Effect

  /** The background that the user asked for last, or undefined for none. */
  wanted: BackgroundChoice | undefined = undefined

  /** The id of the tile that has the pin: `local` for the user, else the peer id. */
  pinned: string | undefined = undefined

  /** Where the engine sends the audio of the user, while it runs. */
  place: AudioPlace | undefined = undefined

  /** The user shares a screen: the browser asks which one. */
  @transition({ from: [Share.None, Share.Failed], to: Share.Asking })
  shareScreen() {
    this.emit(this.askScreen)
  }

  /** The user chose a screen. The call has it. */
  @transition({ from: Share.Asking, to: Share.On })
  screenGranted() {}

  /** The user or the browser refused the share. */
  @transition({ from: Share.Asking, to: Share.Failed })
  screenRefused() {}

  /** The user stops the share, or closes the note of a failed share. */
  @transition({ from: [Share.On, Share.Failed], to: Share.None })
  stopShare() {
    this.emit(this.stopScreen)
  }

  /** The user stopped the share in the bar of the browser. */
  @transition({ from: Share.On, to: Share.None })
  screenEnded() {
    this.emit(this.stopScreen)
  }

  /** An engine started on the microphone of the user. */
  @transition({ from: [Transcript.Off, Transcript.On], to: Transcript.On })
  transcriberStarted(place: AudioPlace) {
    this.place = place
  }

  /** No engine is left: the transcript of the user failed. */
  @transition({ from: [Transcript.Off, Transcript.On], to: Transcript.Failed })
  transcriberFailed() {
    this.place = undefined
  }

  /** The engine stopped: the transcript is off, the user is muted, or the call ended. */
  @transition({ from: [Transcript.On, Transcript.Failed], to: Transcript.Off })
  transcriberStopped() {
    this.place = undefined
  }

  /** The user hides the own tile. */
  @transition({ from: SelfView.Shown, to: SelfView.Hidden })
  hideSelf() {}

  /** The user brings the own tile back. */
  @transition({ from: SelfView.Hidden, to: SelfView.Shown })
  showSelf() {}

  /** The user asks for the background `level` (a blur or an image): a first time, an other one, or
   * again after a refusal. A request while one loads replaces it. */
  @transition({
    from: [Effect.Off, Effect.Loading, Effect.Light, Effect.Strong, Effect.Image, Effect.Failed],
    to: Effect.Loading,
  })
  blur(level: BackgroundChoice) {
    this.wanted = level
    this.emit(this.askEffect, { level })
  }

  /** The call has the camera with the light blur. */
  @transition({ from: Effect.Loading, to: Effect.Light })
  effectLight() {}

  /** The call has the camera with the strong blur. */
  @transition({ from: Effect.Loading, to: Effect.Strong })
  effectStrong() {}

  /** The call has the camera with an image as the background. */
  @transition({ from: Effect.Loading, to: Effect.Image })
  effectImage() {}

  /** The engine refused the background. */
  @transition({ from: Effect.Loading, to: Effect.Failed })
  effectRefused() {}

  /** The user goes back to the plain camera, also while a blur loads. */
  @transition({
    from: [Effect.Loading, Effect.Light, Effect.Strong, Effect.Image, Effect.Failed],
    to: Effect.Off,
  })
  clearEffect() {
    this.wanted = undefined
    this.emit(this.stopEffect)
  }

  /** The user turns the captions on. */
  @transition({ from: Captions.Off, to: Captions.On })
  showCaptions() {}

  /** The user turns the captions off. */
  @transition({ from: Captions.On, to: Captions.Off })
  hideCaptions() {}

  /** The user asks for full screen. */
  @transition({ from: Stage.Window, to: Stage.Full })
  enterFull() {
    this.emit(this.askFull)
  }

  /** The user asks for the floating window. */
  @transition({ from: Stage.Window, to: Stage.Floating })
  enterFloating() {
    this.emit(this.askFloating)
  }

  /** The user asks for the call in the page again. */
  @transition({ from: [Stage.Full, Stage.Floating], to: Stage.Window })
  leaveStage() {
    this.emit(this.askWindow)
  }

  /** The browser ended the stage, or refused it: Escape, or the floating window closed. */
  @transition({ from: [Stage.Full, Stage.Floating], to: Stage.Window })
  stageEnded() {}

  /** The user pins the tile `id`. A pin on an other tile goes to this one. */
  @transition({ from: [Pin.None, Pin.Pinned], to: Pin.Pinned })
  pinTile(id: string) {
    this.pinned = id
  }

  /** The user removes the pin, or the person of the pinned tile left. */
  @transition({ from: Pin.Pinned, to: Pin.None })
  unpin() {
    this.pinned = undefined
  }

  /** The user chooses the device `id` for the microphone (`audio`) or the camera (`video`). */
  @transition({ from: [Device.Steady, Device.Failed], to: Device.Changing })
  changeDevice(kind: 'audio' | 'video', id: string) {
    this.emit(this.askDevice, { kind, id })
  }

  /** The call has the track of the new device. */
  @transition({ from: Device.Changing, to: Device.Steady })
  deviceChanged() {}

  /** The browser refused the new device. */
  @transition({ from: Device.Changing, to: Device.Failed })
  deviceRefused() {}

  // ------------------------------------------------------------------ emitted events

  askScreen() {}
  stopScreen() {}
  /** The view asks the browser for a device. The event has its `kind` and its `id`. */
  askDevice() {}
  /** The view asks the browser to fill the screen with the call. */
  askFull() {}
  /** The view asks the browser for a floating window with the large tile. */
  askFloating() {}
  /** The view asks the browser to end the full screen or the floating window. */
  askWindow() {}
  /** The view asks the engine for the background. The event has it as `level`. */
  askEffect() {}
  /** The view stops the engine, and gives the plain camera to the call. */
  stopEffect() {}
}
