// The plain parts of the meeting components (ADR 0006): the devices that they use, their text
// catalog, and the tiles of the call view.
import type { CallLike, CallMediaTrack } from './call.ts'

/**
 * The media devices of the browser that the meeting uses. `navigator.mediaDevices` fits. The
 * tests and the stories give fakes (NFR-B1).
 */
export interface MeetingDevices {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>
  enumerateDevices(): Promise<readonly MeetingDeviceInfo[]>
  /** For screen share. Without it, the call view has no share control. */
  getDisplayMedia?(options: DisplayMediaStreamOptions): Promise<MediaStream>
}

/** A device, as `enumerateDevices` gives it. `MediaDeviceInfo` fits. */
export interface MeetingDeviceInfo {
  readonly deviceId: string
  readonly kind: string
  readonly label: string
}

/** A device in a picker. */
export interface DeviceOption {
  id: string
  label: string
}

/**
 * Each text that the meeting components show. A host gives its own texts to brand and translate
 * them (DEC-9). `{name}` in a text is a value that the component puts in, always as text.
 */
export interface MeetingTexts {
  // The pre-join check.
  prejoinTitle: string
  yourName: string
  nameProblem: string
  camera: string
  quality: string
  /** Under the picture quality, while a different tab or app holds the camera at a smaller size. */
  cameraHeld: string
  microphone: string
  /** `{number}`: the number of a camera that has no label. */
  cameraNumber: string
  /** `{number}`: the number of a microphone that has no label. */
  microphoneNumber: string
  noDevice: string
  preview: string
  cameraIsOff: string
  asking: string
  blocked: string
  /** The control in the place of the preview, when the browser gave no camera. */
  askAgain: string
  join: string
  // The call view.
  people: string
  controls: string
  mute: string
  cameraOff: string
  share: string
  shareFailed: string
  speakerView: string
  leave: string
  /** `{name}`: the name of the user. */
  you: string
  /** `{name}`: the name of the person who shares. */
  sharing: string
  micOff: string
  joining: string
  reconnecting: string
  left: string
  full: string
  muteRequest: string
  muteNow: string
  dismiss: string
  // The transcript of the words of the user (WI-B15). One text for each place of the audio.
  transcribingDevice: string
  transcribingHost: string
  transcribingThirdParty: string
  transcriptFailed: string
  // The side panel.
  panel: string
  chat: string
  hands: string
  reactions: string
  agenda: string
  chatLog: string
  /** The live region. `{name}`: the writer. `{text}`: the message. */
  newMessage: string
  /** The live region. `{name}`: the person. */
  handRaised: string
  /** The line of a message about a document. `{name}`: the person, `{kind}`: for example `poll`. */
  documentStarted: string
  /** The button of a message about a document. */
  openMessageDocument: string
  noMessages: string
  message: string
  /** The text in the empty message field. */
  writeMessage: string
  /** The name on the own messages of the user, for example `You`. Empty: the name of the user. */
  ownMessageName: string
  messageProblem: string
  send: string
  // The transcript (WI-B15).
  transcript: string
  transcriptLog: string
  noTranscript: string
  /** The notice on each tab. Also said in the live region. */
  transcriptOn: string
  /** Said in the live region. */
  transcriptOff: string
  /** The switch while the transcript is off. */
  writeTranscript: string
  /** The switch while the transcript is on. */
  stopTranscript: string
  copyTranscript: string
  raiseHand: string
  handsList: string
  noHands: string
  reactionsList: string
  noReactions: string
  /** `{name}`: the person. `{reaction}`: the name of the reaction. */
  reactionBy: string
  'thumbs-up': string
  clap: string
  laugh: string
  heart: string
  party: string
  surprise: string
  agendaList: string
  noAgenda: string
  newItem: string
  addItem: string
  /** `{title}`: the title of the item. */
  removeItem: string
  /** The setup page. `{title}`: the title of the agenda item. */
  removeAgendaItem: string
  /** The setup page. `{title}`: the title of the document. */
  removeDocument: string
  /** `{title}`: the title of the item. */
  moveUp: string
  /** `{title}`: the title of the item. */
  moveDown: string
  // The documents of the meeting (WI-B4).
  documents: string
  documentsList: string
  noDocuments: string
  /** `{title}`: the title of the document. */
  openDocument: string
  /** `{title}`: the title of the document. */
  presentDocument: string
  /** The visible text of each open button. Its name for a screen reader is `openDocument`. */
  open: string
  /** The visible text of each present button. Its name is `presentDocument`. */
  present: string
  /**
   * `{name}`: the presenter. `{title}`: the document. The panel says it in the live region. With
   * an empty text the panel says nothing: the host app says it.
   */
  presenting: string
  /** The mark on the tile of the person who presents (`<MeetingCall @presenter>`). */
  presentingMark: string
  // The time of the meeting (the setup page, 2026-12-17).
  /** `{minutes}`: the whole minutes left while the meeting runs. */
  minutesLeft: string
  /** `{count}`: the items of the agenda. `{minutes}`: their minutes together. */
  agendaSummary: string
  /** `{minutes}`: the minutes of one agenda item. */
  itemMinutes: string
  /** The mark of the first agenda item that is not done. */
  current: string
  /** The mark of a host in the caption of a tile. */
  hostMark: string
  /** The mark of a person with the microphone off, in the caption of a tile. */
  mutedMark: string
  /** The name of the mark of a person who speaks, in the caption of a tile. */
  speaksMark: string
  /** On the tile of a person whose link to the user reconnects. */
  reconnectingMark: string
  /** The mark of a person whose connection is poor, on the tile. */
  poorConnection: string
  /** The name of the menu button of a tile. `{name}`: the name of the tile. */
  tileMenu: string
  /** The tooltip of the menu button of a tile. */
  moreOptions: string
  /** The menu item and the More item that hide the tile of the user in the own view. */
  hideSelf: string
  /** The note while the tile of the user is hidden. */
  selfHidden: string
  /** The button of the note that brings the tile of the user back. */
  showSelf: string
  /** The menu item that pins a tile for the user. */
  pin: string
  /** The menu item that removes the pin of a tile. */
  unpin: string
  /** The item of a host in the tile menu of an other person. */
  askToMute: string
  /** The name of the mark of a pinned tile, in its caption. */
  pinnedMark: string
  /** The control that opens the menu with the options of the call. */
  more: string
  captions: string
  background: string
  backgroundOff: string
  blurLight: string
  blurStrong: string
  /** The short names of the join screen. */
  backgroundLight: string
  backgroundStrong: string
  /** On the own tile while the engine of the blur loads. */
  effectStarting: string
  effectFailed: string
  tryAgain: string
  fullScreen: string
  pictureInPicture: string
  /** The name of the control that opens the devices of the microphone and the speakers. */
  microphoneDevices: string
  /** The name of the control that opens the devices of the camera. */
  cameraDevices: string
  /** The heading of the speakers in the device menu. */
  speaker: string
  /** A speaker with no label. `{number}`: its number. */
  speakerFallback: string
  /** The message when the browser refused the device that the user chose. */
  deviceFailed: string
  /** After the name of the documents tab when documents are open. `{count}`: how many. */
  documentsCount: string
}

export const DEFAULT_MEETING_TEXTS: Readonly<MeetingTexts> = Object.freeze({
  prejoinTitle: 'Check your camera and microphone',
  yourName: 'Your name',
  nameProblem: 'Type your name.',
  camera: 'Camera',
  quality: 'Picture quality',
  cameraHeld:
    'A different tab or app uses the camera, so the picture quality does not change. Close it, then come back to this page.',
  microphone: 'Microphone',
  cameraNumber: 'Camera {number}',
  microphoneNumber: 'Microphone {number}',
  noDevice: 'None',
  preview: 'Your camera',
  cameraIsOff: 'Your camera is off.',
  asking: 'Asking for the camera and the microphone.',
  blocked: 'The browser gives no camera or microphone. You can join without them.',
  askAgain: 'Turn on the camera and the microphone',
  join: 'Join now',
  people: 'People in the meeting',
  controls: 'Meeting controls',
  mute: 'Mute microphone',
  cameraOff: 'Turn off camera',
  share: 'Share screen',
  shareFailed: 'The screen share did not start.',
  speakerView: 'Speaker view',
  leave: 'Leave',
  you: '{name} (you)',
  sharing: '{name} shares the screen',
  micOff: 'Microphone off',
  joining: 'Joining the meeting.',
  reconnecting: 'The connection dropped. Reconnecting.',
  left: 'You left the meeting.',
  full: 'This meeting is full. A meeting takes up to 4 people now.',
  muteRequest: 'A host asks you to mute your microphone.',
  muteNow: 'Mute',
  dismiss: 'Dismiss',
  transcribingDevice:
    'The meeting writes a transcript of your words. The audio stays on this device.',
  transcribingHost:
    'The meeting writes a transcript of your words. The audio goes to the server of the meeting.',
  transcribingThirdParty:
    'The meeting writes a transcript of your words. The audio goes to a service outside the meeting.',
  transcriptFailed: 'The transcript of your words did not start.',
  panel: 'Meeting panel',
  chat: 'Chat',
  hands: 'Hands',
  reactions: 'Reactions',
  agenda: 'Agenda',
  chatLog: 'Chat messages',
  newMessage: 'Message from {name}: {text}',
  handRaised: '{name} raised a hand.',
  documentStarted: '{name} started a {kind}',
  openMessageDocument: 'Open the {kind} →',
  noMessages: 'No messages yet.',
  message: 'Message',
  writeMessage: 'Write a message',
  ownMessageName: '',
  messageProblem: 'Type a message of no more than 2000 characters.',
  send: 'Send',
  transcript: 'Transcript',
  transcriptLog: 'Lines of the transcript',
  noTranscript: 'The transcript has no lines.',
  transcriptOn: 'This meeting writes a transcript.',
  transcriptOff: 'The transcript is off.',
  writeTranscript: 'Record',
  stopTranscript: 'Stop',
  copyTranscript: 'Copy the transcript',
  raiseHand: 'Raise hand',
  handsList: 'Raised hands',
  noHands: 'No raised hands.',
  reactionsList: 'Recent reactions',
  noReactions: 'No reactions now.',
  reactionBy: '{name}: {reaction}',
  'thumbs-up': 'Thumbs up',
  clap: 'Clap',
  laugh: 'Laugh',
  heart: 'Heart',
  party: 'Party',
  surprise: 'Surprise',
  agendaList: 'Agenda items',
  noAgenda: 'The agenda is empty.',
  newItem: 'New agenda item',
  addItem: 'Add',
  removeItem: 'Remove {title}',
  removeAgendaItem: 'Remove the agenda item {title}',
  removeDocument: 'Remove the document {title}',
  moveUp: 'Move {title} up',
  moveDown: 'Move {title} down',
  documents: 'Documents',
  documentsList: 'Documents in the meeting',
  noDocuments: 'No documents are open in the meeting.',
  openDocument: 'Open {title}',
  presentDocument: 'Present {title}',
  open: 'Open',
  present: 'Present',
  presenting: '{name} presents {title}.',
  presentingMark: 'Presenting',
  minutesLeft: '{minutes} min left',
  agendaSummary: '{count} items · {minutes} min',
  itemMinutes: '{minutes} min',
  current: 'Now',
  hostMark: 'host',
  mutedMark: 'muted',
  speaksMark: 'speaks',
  reconnectingMark: 'Reconnecting…',
  poorConnection: 'Poor connection',
  tileMenu: 'Options for {name}',
  moreOptions: 'More options',
  hideSelf: 'Hide self view',
  selfHidden: 'Your view is hidden',
  showSelf: 'Show',
  pin: 'Pin for me',
  unpin: 'Unpin',
  askToMute: 'Ask to mute',
  pinnedMark: 'pinned',
  more: 'More',
  captions: 'Captions',
  background: 'Background',
  backgroundOff: 'Off',
  blurLight: 'Light blur',
  blurStrong: 'Strong blur',
  backgroundLight: 'Light',
  backgroundStrong: 'Strong',
  effectStarting: 'The blur starts…',
  effectFailed: 'The blur did not start. Your camera continues without it.',
  tryAgain: 'Try again',
  fullScreen: 'Full screen',
  pictureInPicture: 'Picture-in-picture',
  microphoneDevices: 'Microphone and speaker devices',
  cameraDevices: 'Camera devices',
  speaker: 'Speaker',
  speakerFallback: 'Speaker {number}',
  deviceFailed: 'The device did not change.',
  documentsCount: '({count})',
})

/** The default texts, with the texts of the host in their place. */
export function meetingTexts(host: Partial<MeetingTexts> | undefined): MeetingTexts {
  return { ...DEFAULT_MEETING_TEXTS, ...host }
}

/** `template` with each `{name}` of `values` in its place. The result is text, not markup. */
export function fillText(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? (values[name] ?? whole) : whole,
  )
}

/** The symbol of each reaction. It is decoration: the name comes from the texts. */
export const REACTION_SYMBOLS = Object.freeze({
  'thumbs-up': '👍',
  clap: '👏',
  laugh: '😂',
  heart: '❤️',
  party: '🎉',
  surprise: '😮',
})

/** The status of the call view. `data-state` of the call view has it. */
export type CallStatus = 'lobby' | 'joining' | 'connected' | 'reconnecting' | 'left' | 'full'

const STATES: readonly string[] = ['lobby', 'joining', 'connected', 'reconnecting', 'left']
const isStatus = (value: string): value is CallStatus => STATES.includes(value)

/** `full` when the mesh is full, else the state of the call. An unknown state is `joining`. */
export function callStatus(call: CallLike): CallStatus {
  if (call.full) return 'full'
  const value = call.state.value
  return isStatus(value) ? value : 'joining'
}

/** One person in the call view. */
export interface CallTile {
  /** `local` for the user, else the peer id. */
  id: string
  name: string
  local: boolean
  video?: CallMediaTrack | undefined
  screen?: CallMediaTrack | undefined
  /** The audio of an other peer. The user does not hear the own microphone. */
  audio?: CallMediaTrack | undefined
}

/** The tile of the user, then one tile for each other peer, in the order of the call. */
export function callTiles(
  call: CallLike,
  options: { name: string; nameOf?: ((peer: string) => string) | undefined },
): CallTile[] {
  const camera = call.local('video')
  const tiles: CallTile[] = [
    {
      id: 'local',
      name: options.name,
      local: true,
      video: camera?.enabled ? camera : undefined,
      screen: call.local('screen'),
    },
  ]
  const byPeer = new Map<string, CallTile>()
  const tileOf = (peer: string) => {
    let tile = byPeer.get(peer)
    if (!tile) {
      tile = { id: peer, name: options.nameOf?.(peer) ?? peer, local: false }
      byPeer.set(peer, tile)
      tiles.push(tile)
    }
    return tile
  }
  for (const { peer } of call.peers) tileOf(peer)
  for (const { peer, kind, track } of call.remoteTracks) tileOf(peer)[kind] = track
  return tiles
}

/**
 * The large tile of the speaker view, in this order: the tile that the user pinned, a screen
 * share, the other person who spoke last, the first other person, the user.
 */
export function speakerTile(
  tiles: readonly CallTile[],
  options: { pinned?: string | undefined; speaker?: string | undefined } = {},
): CallTile | undefined {
  return (
    tiles.find(tile => tile.id === options.pinned) ??
    tiles.find(tile => tile.screen !== undefined) ??
    tiles.find(tile => !tile.local && tile.id === options.speaker) ??
    tiles.find(tile => !tile.local) ??
    tiles[0]
  )
}

/** The picture sizes that a person can choose for the camera, by their height. */
export const CAMERA_QUALITIES = Object.freeze({
  '360': { label: '360p', width: 640, height: 360 },
  '720': { label: '720p', width: 1280, height: 720 },
  '1080': { label: '1080p', width: 1920, height: 1080 },
} as const)

export type CameraQuality = keyof typeof CAMERA_QUALITIES

/** Without a choice, a browser gives 640 by 480, so the default is 720p. */
export const DEFAULT_CAMERA_QUALITY: CameraQuality = '720'

export const isCameraQuality = (value: unknown): value is CameraQuality =>
  typeof value === 'string' && Object.hasOwn(CAMERA_QUALITIES, value)

/**
 * The constraints of the camera for `quality`. The sizes are `ideal`, so a camera that cannot
 * give the size gives its nearest one.
 */
export function cameraSize(quality: CameraQuality): MediaTrackConstraints {
  const { width, height } = CAMERA_QUALITIES[quality]
  return { width: { ideal: width }, height: { ideal: height } }
}

/** The part of a camera track that says its size. `MediaStreamTrack` fits. */
export interface CameraSizeLike {
  getSettings(): { width?: number; height?: number }
  /** Not each browser has it. */
  getCapabilities?(): { width?: { max?: number }; height?: { max?: number } }
}

/**
 * True when the camera can give `quality` and gives a smaller picture: a different tab or app has
 * the camera at that size, and the browser does not change it for this page. A browser has no
 * event for this, so read it after each request for a size. False when the browser does not say
 * what the camera can give.
 */
export function cameraIsHeld(track: CameraSizeLike | undefined, quality: CameraQuality): boolean {
  const now = track?.getSettings()
  const most = track?.getCapabilities?.()
  // A phone that is upright gives the long side as the height, so compare side with side.
  const sides = (width = 0, height = 0) => [Math.max(width, height), Math.min(width, height)]
  const { width, height } = CAMERA_QUALITIES[quality]
  const [long = 0, short = 0] = sides(now?.width, now?.height)
  const [mostLong = 0, mostShort = 0] = sides(most?.width?.max, most?.height?.max)
  const canGive = mostLong >= width && mostShort >= height
  return canGive && long > 0 && (long < width || short < height)
}

/** The devices of `kind`. A device with no label gets `fallback` with its number. */
export function deviceOptions(
  devices: readonly MeetingDeviceInfo[],
  kind: 'audioinput' | 'videoinput' | 'audiooutput',
  fallback: string,
): DeviceOption[] {
  return devices
    .filter(device => device.kind === kind)
    .map((device, index) => ({
      id: device.deviceId,
      label: device.label || fillText(fallback, { number: String(index + 1) }),
    }))
}

/** Up to two letters of a name, for a tile with no video. */
export function initials(name: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(word => Array.from(word)[0]!.toUpperCase())
    .join('')
  return letters || '?'
}

/**
 * The state of the transcriber of the user. `<MeetingCall @onTranscriber>` gives it, and
 * `<MeetingPanel @transcriber>` shows it.
 */
export interface TranscriberState {
  /** The text that the engine hears now. It can change, and it is not a line yet. */
  readonly hearing: string | undefined
  /** No engine of the configuration started, or the last engine ended. */
  readonly failed: boolean
}

/**
 * The colours of the initials of the other people, in the order of the call. White text on each
 * passes 4.5:1. The user has the accent of the livery.
 */
export const AVATAR_COLOURS: readonly string[] = Object.freeze([
  '#6b4a1a',
  '#3f5a4a',
  '#5b3a5e',
  '#7a3b3b',
  '#2f4f6f',
])
