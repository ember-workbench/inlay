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
  noMessages: string
  message: string
  messageProblem: string
  send: string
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
  stopPresenting: string
  /** `{name}`: the presenter. `{title}`: the document. Also said in the live region. */
  presenting: string
  /** `{title}`: the document that the user presents. */
  youPresent: string
  follow: string
  // The time of the meeting (the setup page, 2026-12-17).
  /** `{minutes}`: the whole minutes left while the meeting runs. */
  minutesLeft: string
  /** `{count}`: the items of the agenda. `{minutes}`: their minutes together. */
  agendaSummary: string
  /** `{minutes}`: the minutes of one agenda item. */
  itemMinutes: string
  /** The mark of the first agenda item that is not done. */
  current: string
}

export const DEFAULT_MEETING_TEXTS: Readonly<MeetingTexts> = Object.freeze({
  prejoinTitle: 'Check your camera and microphone',
  yourName: 'Your name',
  nameProblem: 'Type your name.',
  camera: 'Camera',
  microphone: 'Microphone',
  cameraNumber: 'Camera {number}',
  microphoneNumber: 'Microphone {number}',
  noDevice: 'None',
  preview: 'Your camera',
  cameraIsOff: 'Your camera is off.',
  asking: 'Asking for the camera and the microphone.',
  blocked: 'The browser gives no camera or microphone. You can join without them.',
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
  panel: 'Meeting panel',
  chat: 'Chat',
  hands: 'Hands',
  reactions: 'Reactions',
  agenda: 'Agenda',
  chatLog: 'Chat messages',
  newMessage: 'Message from {name}: {text}',
  handRaised: '{name} raised a hand.',
  noMessages: 'No messages yet.',
  message: 'Message',
  messageProblem: 'Type a message of no more than 2000 characters.',
  send: 'Send',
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
  moveUp: 'Move {title} up',
  moveDown: 'Move {title} down',
  documents: 'Documents',
  documentsList: 'Documents in the meeting',
  noDocuments: 'No documents are open in the meeting.',
  openDocument: 'Open {title}',
  presentDocument: 'Present {title}',
  open: 'Open',
  present: 'Present',
  stopPresenting: 'Stop presenting',
  presenting: '{name} presents {title}.',
  youPresent: 'You present {title}.',
  follow: 'Follow the presenter',
  minutesLeft: '{minutes} min left',
  agendaSummary: '{count} items · {minutes} min',
  itemMinutes: '{minutes} min',
  current: 'Now',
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

/** The tile of the speaker view: a screen share first, else the first other person. */
export function speakerTile(tiles: readonly CallTile[]): CallTile | undefined {
  return (
    tiles.find(tile => tile.screen !== undefined) ?? tiles.find(tile => !tile.local) ?? tiles[0]
  )
}

/** The devices of `kind`. A device with no label gets `fallback` with its number. */
export function deviceOptions(
  devices: readonly MeetingDeviceInfo[],
  kind: 'audioinput' | 'videoinput',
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
    .map(word => word[0]!.toUpperCase())
    .join('')
  return letters || '?'
}
