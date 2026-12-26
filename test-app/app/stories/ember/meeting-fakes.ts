// Fake media for the meeting stories and tests (NFR-B1): no real camera, microphone or call.
// A camera is a canvas stream with a colour and a name. A microphone is the stream of a silent
// Web Audio node. The call is a `CallLike` in memory.
import { tracked } from '@glimmer/tracking'
import { Meeting, MemoryMap, registerTranscriber } from '@inlay-ts/core'
import type { AudioPlace, RecordMap, TranscriptText } from '@inlay-ts/core'
import type {
  CallLike,
  CallMediaTrack,
  CallPeerLike,
  CallRemoteTrack,
  CallTrackKind,
  MeetingDeviceInfo,
  MeetingDevices,
} from '@inlay-ts/ember'

/** Each track that the fakes made, so a test can stop them all. */
const made = new Set<MediaStreamTrack>()

/** Stops each fake track. */
export function stopFakeMedia(): void {
  for (const track of made) track.stop()
  made.clear()
}

/** A video track of a canvas that shows `label` on `colour`. */
export function fakeVideo(label: string, colour = '#1e3a8a'): MediaStreamTrack {
  const canvas = document.createElement('canvas')
  canvas.width = 320
  canvas.height = 180
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = colour
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.fillStyle = '#ffffff'
    context.font = '32px sans-serif'
    context.textAlign = 'center'
    context.fillText(label, canvas.width / 2, canvas.height / 2 + 12)
  }
  const [track] = canvas.captureStream(1).getVideoTracks()
  if (!track) throw new Error('The canvas gave no video track.')
  made.add(track)
  return track
}

/**
 * A track of a full HD camera, as Chrome gives it: it takes the size that the page asks for, and
 * stays at 640 by 480 while `held` gives true (a different tab has the camera).
 */
function sized(
  track: MediaStreamTrack,
  asked: MediaTrackConstraints,
  held: () => boolean,
): MediaStreamTrack {
  let size = { width: 640, height: 480 }
  const ideal = (value: ConstrainULong | undefined, fallback: number) =>
    typeof value === 'object' ? (value.ideal ?? fallback) : fallback
  const take = (constraints: MediaTrackConstraints = {}) => {
    const width = ideal(constraints.width, 640)
    const height = ideal(constraints.height, 480)
    size = held()
      ? { width: Math.min(width, 640), height: Math.min(height, 480) }
      : { width, height }
  }
  take(asked)
  return Object.assign(track, {
    getSettings: () => ({ ...size }),
    getCapabilities: () => ({ width: { min: 1, max: 1920 }, height: { min: 1, max: 1080 } }),
    applyConstraints: async (constraints?: MediaTrackConstraints) => take(constraints),
  })
}

let audio: AudioContext | undefined

/** A silent audio track. */
export function fakeAudio(): MediaStreamTrack {
  audio ??= new AudioContext()
  const [track] = audio.createMediaStreamDestination().stream.getAudioTracks()
  if (!track) throw new Error('Web Audio gave no audio track.')
  made.add(track)
  return track
}

const device = (deviceId: string, kind: string, label: string): MeetingDeviceInfo => ({
  deviceId,
  kind,
  label,
})

/** Two cameras and two microphones. The second camera has no label. */
export const FAKE_DEVICES: readonly MeetingDeviceInfo[] = [
  device('cam-front', 'videoinput', 'Front camera'),
  device('cam-usb', 'videoinput', ''),
  device('mic-built-in', 'audioinput', 'Built-in microphone'),
  device('mic-headset', 'audioinput', 'Headset'),
  device('speakers', 'audiooutput', 'Speakers'),
]

const COLOURS: Record<string, string> = { 'cam-front': '#1e3a8a', 'cam-usb': '#14532d' }

/** The devices of the browser, with fake streams. `blocked` refuses each request. */
export class FakeDevices implements MeetingDevices {
  /** One line for each request, for example `video cam-usb`. */
  @tracked log: string[] = []
  blocked = false
  shareRefused = false
  /** True while a different tab has the camera: its picture stays at 640 by 480. */
  held = false
  /** The id of a device that the browser refuses, for example a camera that another app uses. */
  refuse: string | undefined
  devices: readonly MeetingDeviceInfo[] = FAKE_DEVICES
  #answer: () => void = () => undefined
  /** Settles when the first request for media is answered: the list of the devices, or a refusal. */
  readonly answered = new Promise<void>(resolve => (this.#answer = resolve))

  enumerateDevices = () => {
    this.#answer()
    return Promise.resolve(this.devices)
  }

  getUserMedia = async (constraints: MediaStreamConstraints): Promise<MediaStream> => {
    // A browser answers later, never in the same render.
    await Promise.resolve()
    const id = (value: boolean | MediaTrackConstraints | undefined) => {
      if (typeof value !== 'object') return 'default'
      const exact = value.deviceId
      return typeof exact === 'object' && !Array.isArray(exact) && typeof exact.exact === 'string'
        ? exact.exact
        : 'default'
    }
    const tracks: MediaStreamTrack[] = []
    if (this.blocked) {
      this.log = [...this.log, 'blocked']
      this.#answer()
      throw new DOMException('Denied', 'NotAllowedError')
    }
    for (const asked of [constraints.video, constraints.audio]) {
      if (this.refuse !== undefined && id(asked) === this.refuse) {
        throw new DOMException('In use', 'NotReadableError')
      }
    }
    if (constraints.video) {
      const camera = id(constraints.video)
      // The height that the page asked for, when it asked for one: `video cam-usb 720`.
      const height = typeof constraints.video === 'object' ? constraints.video.height : undefined
      const ideal = typeof height === 'object' ? ` ${height.ideal ?? ''}` : ''
      this.log = [...this.log, `video ${camera}${ideal}`]
      const label = camera === 'cam-usb' ? 'USB camera' : 'Front camera'
      const track = fakeVideo(label, COLOURS[camera] ?? '#1e3a8a')
      const size = typeof constraints.video === 'object' ? constraints.video : {}
      tracks.push(sized(track, size, () => this.held))
    }
    if (constraints.audio) {
      this.log = [...this.log, `audio ${id(constraints.audio)}`]
      tracks.push(fakeAudio())
    }
    return new MediaStream(tracks)
  }

  getDisplayMedia = async (): Promise<MediaStream> => {
    await Promise.resolve()
    this.log = [...this.log, 'screen']
    if (this.shareRefused) throw new DOMException('Denied', 'NotAllowedError')
    return new MediaStream([fakeVideo('Screen', '#7c2d12')])
  }
}

/** A call in memory. A test moves its state and adds peers; the log has each action. */
export class FakeCall implements CallLike {
  @tracked state = { value: 'lobby' }
  @tracked error: string | undefined
  @tracked full = false
  @tracked peers: readonly CallPeerLike[] = []
  @tracked remoteTracks: readonly CallRemoteTrack[] = []
  @tracked log: string[] = []
  readonly #local = new Map<CallTrackKind, CallMediaTrack>()
  readonly #listeners = new Set<() => void>()

  local(kind: CallTrackKind): CallMediaTrack | undefined {
    return this.#local.get(kind)
  }

  join(): void {
    this.#act('join')
    this.state = { value: 'connected' }
    this.#emit()
  }

  leave(): void {
    this.#act('leave')
    this.state = { value: 'left' }
    this.#emit()
  }

  publish(kind: CallTrackKind, track: CallMediaTrack): void {
    this.#act(`publish ${kind}`)
    this.#local.set(kind, track)
    this.#emit()
  }

  replace(kind: CallTrackKind, track: CallMediaTrack): void {
    this.#act(`replace ${kind}`)
    this.#local.set(kind, track)
    this.#emit()
  }

  unpublish(kind: CallTrackKind): void {
    this.#act(`unpublish ${kind}`)
    this.#local.delete(kind)
    this.#emit()
  }

  mute(kind: CallTrackKind, muted: boolean): void {
    const track = this.#local.get(kind)
    if (!track) return
    this.#act(`${muted ? 'mute' : 'unmute'} ${kind}`)
    track.enabled = !muted
    this.#emit()
  }

  muted(kind: CallTrackKind): boolean {
    return !(this.#local.get(kind)?.enabled ?? false)
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  /** Sets the state of the call, for example `reconnecting`. */
  setState(value: string): void {
    this.state = { value }
    this.#emit()
  }

  /** Sets the full flag of the mesh. */
  setFull(full: boolean): void {
    this.full = full
    this.#emit()
  }

  /** Adds an other peer with a camera, a microphone and, with `screen`, a screen share. */
  addPeer(peer: string, options: { camera?: boolean; screen?: boolean; colour?: string } = {}) {
    this.peers = [...this.peers, { peer, session: `session-${peer}`, state: 'connected' }]
    const tracks: CallRemoteTrack[] = [{ peer, kind: 'audio', track: fakeAudio() }]
    if (options.camera !== false) {
      tracks.push({ peer, kind: 'video', track: fakeVideo(peer, options.colour) })
    }
    if (options.screen) tracks.push({ peer, kind: 'screen', track: fakeVideo('Screen', '#7c2d12') })
    this.remoteTracks = [...this.remoteTracks, ...tracks]
    this.#emit()
  }

  /** Sets the state of the link to an other peer, for example `disconnected`. */
  setLink(peer: string, state: CallPeerLike['state']): void {
    this.peers = this.peers.map(entry => (entry.peer === peer ? { ...entry, state } : entry))
    this.#emit()
  }

  /** Removes an other peer and its tracks. */
  removePeer(peer: string): void {
    this.peers = this.peers.filter(entry => entry.peer !== peer)
    this.remoteTracks = this.remoteTracks.filter(entry => entry.peer !== peer)
    this.#emit()
  }

  #act(line: string) {
    this.log = [...this.log, line]
  }

  #emit() {
    for (const listener of [...this.#listeners]) listener()
  }
}

/**
 * A transcriber in memory, registered as the engine `id`. `say` gives a text, as an engine does
 * for the words of the user. `end` is an error of the engine. `log` has `start` and `stop`. `remove` takes the engine out of the
 * registry.
 */
export class FakeTranscriber {
  @tracked log: string[] = []
  readonly remove: () => void
  // A render can start the engine, and a render must not read a tracked field before it writes it.
  #log: string[] = []
  #onText: ((text: TranscriptText) => void) | undefined
  #onEnd: (() => void) | undefined

  constructor(id: string, audio: AudioPlace = 'device') {
    this.remove = registerTranscriber(id, {
      audio,
      create: () => ({
        start: (_track, onText, onEnd) => {
          this.#add('start')
          this.#onText = onText
          this.#onEnd = onEnd
        },
        stop: () => {
          this.#add('stop')
          this.#onText = undefined
        },
      }),
    })
  }

  #add(entry: string): void {
    this.#log.push(entry)
    this.log = [...this.#log]
  }

  /** The engine ends with an error, as when a server closes the connection. */
  end(): void {
    this.#onEnd?.()
  }

  say(text: string, final = true): void {
    this.#onText?.({ text, final })
  }
}

/** A meeting in memory: "Weekly" of the tenant "acme", with Ana as the host. */
export function memoryMeeting(): Meeting {
  const maps = new Map<string, RecordMap>()
  const meeting = new Meeting({
    map: name => {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  })
  meeting.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
  return meeting
}

/** The names of the people of the stories and the tests. */
export const NAMES: Record<string, string> = {
  ana: 'Ana Lima',
  ben: 'Ben Okafor',
  chi: 'Chi Nguyen',
  dan: 'Dan Ross',
  eve: 'Eve Stone',
}

export const nameOf = (peer: string): string => NAMES[peer] ?? peer
