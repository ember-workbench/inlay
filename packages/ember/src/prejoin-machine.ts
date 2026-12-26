// The join screen (WI-B2) as one Switchyard statechart: the devices, the microphone, the camera,
// the name and the join. `<MeetingPrejoin>` does the work of each emit, and sends each result
// of the browser as an event. Each state value and each event method has a JSDoc line.
import { Machine, State, region, transition } from '@switchyard-ts/core'
import { isImageChoice } from './background.ts'
import type { BackgroundChoice } from './background.ts'
import { Effect } from './call-machine.ts'

/** The camera and the microphone from the browser. */
export class Devices extends State {
  declare private readonly brand: never
  /** The page asked the browser for the camera and the microphone. */
  static Asking = Devices.of('asking')
  /** The browser gave the devices. The preview shows. */
  static Ready = Devices.of('ready')
  /** The browser gave no devices. The person can ask again, or join without them. */
  static Blocked = Devices.of('blocked')
  /** The person asked again. A fast answer shows no spinner, so the control does not flash. */
  static Retrying = Devices.of('retrying')
  /** The answer to the second request is slow, so the spinner shows. */
  static Slow = Devices.of('slow')
}

/** The microphone switch. */
export class Microphone extends State {
  declare private readonly brand: never
  /** The person joins with the microphone on. */
  static On = Microphone.of('on')
  /** The person joins muted. */
  static Off = Microphone.of('off')
}

/** The camera switch. */
export class Camera extends State {
  declare private readonly brand: never
  /** The preview shows, and the person joins with the camera on. */
  static On = Camera.of('on')
  /** The preview is off, and the person joins with the camera off. */
  static Off = Camera.of('off')
}

/** The name field. */
export class Name extends State {
  declare private readonly brand: never
  /** The name has no problem to show. */
  static Given = Name.of('given')
  /** The person clicked Join with no name. The field says so. */
  static Missing = Name.of('missing')
}

/** The join. */
export class Join extends State {
  declare private readonly brand: never
  /** The person did not join. The page stops the tracks when it goes. */
  static Waiting = Join.of('waiting')
  /** The person joined. The call has the tracks now. */
  static Joined = Join.of('joined')
}

/**
 * The join screen. The page asks for the devices when it opens; the machine starts in
 * `Devices.Asking`. It emits `askDevices` when the person asks again.
 */
export class PrejoinMachine extends Machine<{
  devices: Devices
  microphone: Microphone
  camera: Camera
  name: Name
  entry: Join
  effect: Effect
}> {
  @region(Devices) declare devices: Devices
  @region(Microphone) declare microphone: Microphone
  @region(Camera) declare camera: Camera
  @region(Name) declare name: Name
  @region(Join) declare entry: Join
  @region(Effect) declare effect: Effect

  /** The background that the person asked for last, or undefined for none. */
  wanted: BackgroundChoice | undefined = undefined

  /** The browser gave the devices. */
  @transition({ from: [Devices.Asking, Devices.Retrying, Devices.Slow], to: Devices.Ready })
  devicesReady() {}

  /** The browser gave no devices. */
  @transition({ from: [Devices.Asking, Devices.Retrying, Devices.Slow], to: Devices.Blocked })
  devicesBlocked() {}

  /** The person clicks the place of the preview: the page asks the browser again. */
  @transition({ from: Devices.Blocked, to: Devices.Retrying })
  askAgain() {
    this.emit(this.askDevices)
  }

  /** The browser did not answer the second request in 300 ms. */
  @transition({ from: Devices.Retrying, to: Devices.Slow })
  answerSlow() {}

  /** The page asks for the devices now, so the person cannot join yet. */
  get asking(): boolean {
    return (
      this.matches(Devices.Asking) || this.matches(Devices.Retrying) || this.matches(Devices.Slow)
    )
  }

  /** The person turns the microphone off. */
  @transition({ from: Microphone.On, to: Microphone.Off })
  muteMicrophone() {
    this.emit(this.setMicrophone, { on: false })
  }

  /** The person turns the microphone on. */
  @transition({ from: Microphone.Off, to: Microphone.On })
  unmuteMicrophone() {
    this.emit(this.setMicrophone, { on: true })
  }

  /** The person turns the camera off. */
  @transition({ from: Camera.On, to: Camera.Off })
  stopCamera() {
    this.emit(this.setCamera, { on: false })
  }

  /** The person turns the camera on. */
  @transition({ from: Camera.Off, to: Camera.On })
  startCamera() {
    this.emit(this.setCamera, { on: true })
  }

  /** The person clicked Join with no name: the field says so and takes the focus. */
  @transition({ from: [Name.Given, Name.Missing], to: Name.Missing })
  joinWithoutName() {
    this.emit(this.focusName)
  }

  /** The person typed a name that is not empty, so the problem goes. */
  @transition({ from: Name.Missing, to: Name.Given })
  nameGiven() {}

  /** The person joins with the devices that the browser gave, or without them. */
  @transition({
    from: Join.Waiting,
    to: Join.Joined,
    guard: (m: PrejoinMachine) => !m.asking,
  })
  join() {
    this.emit(this.joinCall)
  }

  /** The person asks for the background `level` (a blur or an image) on the preview. */
  @transition({
    from: [Effect.Off, Effect.Loading, Effect.Light, Effect.Strong, Effect.Image, Effect.Failed],
    to: Effect.Loading,
  })
  blur(level: BackgroundChoice) {
    this.wanted = level
    this.emit(this.askEffect, { level })
  }

  /** The preview has the background that the person asked for last. */
  @transition({
    from: Effect.Loading,
    to: Effect.Light,
    guard: (m: PrejoinMachine) => m.wanted === 'light',
  })
  @transition({
    from: Effect.Loading,
    to: Effect.Strong,
    guard: (m: PrejoinMachine) => m.wanted === 'strong',
  })
  @transition({
    from: Effect.Loading,
    to: Effect.Image,
    guard: (m: PrejoinMachine) => isImageChoice(m.wanted),
  })
  effectOn() {}

  /** The engine refused the blur. The preview has the plain camera. */
  @transition({ from: Effect.Loading, to: Effect.Failed })
  effectRefused() {}

  /** The person goes back to the plain camera, also while a blur loads. */
  @transition({
    from: [Effect.Loading, Effect.Light, Effect.Strong, Effect.Image, Effect.Failed],
    to: Effect.Off,
  })
  clearEffect() {
    this.wanted = undefined
    this.emit(this.stopEffect)
  }

  // ------------------------------------------------------------------ emitted events

  askDevices() {}
  setMicrophone() {}
  setCamera() {}
  focusName() {}
  joinCall() {}
  /** The view asks the engine for the blur of the preview. The event has its `level`. */
  askEffect() {}
  /** The view stops the blur of the preview. */
  stopEffect() {}
}
