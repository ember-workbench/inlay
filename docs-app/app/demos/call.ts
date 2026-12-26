// The call of the meeting demo. Each pane has its own connection, only for the call. With a room
// on the demo relay, the call goes through the relay, so a person in a different browser can
// join it. Without one, the two panes call each other through a server in the page.
import { meshCall } from '@dovetail-ts/call'
import type { Call } from '@dovetail-ts/call'
import { Connection, PresenceRoom } from '@dovetail-ts/core'
import type { PresenceUser } from '@dovetail-ts/core'
import { inPageServer } from '@dovetail-ts/server/browser'
import type { PeerMedia } from '@inlay-ts/ember'
import type { InPageServer } from '@dovetail-ts/server/browser'
import { WebSocketTransport } from '@dovetail-ts/transport-ws'

/** Where a call goes: a room on a relay, or null for the server in the page. */
export type CallPlace = { relay: string; room: string } | null

/** The room of the call in the page. */
export const PAGE_CALL_ROOM = 'inlay-demo:page-call'

/** One server in the page for all the calls of the page. It relays the signals of WebRTC. */
let pageServer: InPageServer | null = null
function inPage(): InPageServer {
  pageServer ??= inPageServer({ signals: true })
  return pageServer
}

/** The call of one pane. `stop` leaves the call and closes the connection. */
export interface PaneCall {
  call: Call
  /** The name of a peer of the call, from the presence of the room. */
  nameOf(peer: string): string
  /** The id of the user of a peer of the call, from the presence of the room. */
  userOf(peer: string): string | undefined
  /** What a peer says about the camera and the microphone, from the presence of the room. */
  mediaOf(peer: string): PeerMedia | undefined
  /** Calls `listener` at each change of the presence: `mediaOf` can have a new answer then. */
  onPresence(listener: () => void): () => void
  /** Tells the other people if the camera and the microphone of this person are on. */
  tell(media: Required<PeerMedia>): void
  /** The id of the user of each other person in the room of the call, from the presence. */
  users(): string[]
  stop(): void
}

/** The media that a peer sent. A remote value is not trusted: only `true` and `false` count. */
export function readMedia(value: unknown): PeerMedia | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const fields = value as Record<string, unknown>
  const flag = (field: unknown) => (typeof field === 'boolean' ? field : undefined)
  return { camera: flag(fields['camera']), microphone: flag(fields['microphone']) }
}

/** Starts the connection and the presence of a pane in `place`. Call `call.join()` after it. */
export function paneCall(place: CallPlace, user: PresenceUser): PaneCall {
  const server = place ? null : inPage()
  const connection = new Connection(
    server
      ? { transport: () => server.connect(), network: server.network }
      : { transport: () => new WebSocketTransport({ url: `${place?.relay}/ws` }) },
  )
  const room = place?.room ?? PAGE_CALL_ROOM
  const presence = new PresenceRoom({ connection, room, user })
  const call = meshCall({ connection, presence, room })
  connection.connect()
  // The relay puts the id of the connection in the place of the id of the user. So the id that
  // the user has in the meeting goes in a field of its own.
  presence.set({ person: user.id })
  const peerOf = (peer: string) =>
    presence.state.peers.find(({ extra }) => {
      const fields = extra['call']
      return typeof fields === 'object' && fields !== null && 'peer' in fields
        ? fields.peer === peer
        : false
    })
  /** The last name and user of each peer: a peer who reconnects has no presence for some time. */
  const known = new Map<string, { name: string; person: string | undefined }>()
  const personOf = (peer: string) => {
    const found = peerOf(peer)
    if (!found) return known.get(peer)
    const person = found.extra['person']
    const now = { name: found.user.name, person: typeof person === 'string' ? person : undefined }
    known.set(peer, now)
    return now
  }
  let told = ''
  return {
    call,
    mediaOf: peer => readMedia(peerOf(peer)?.extra['media']),
    tell: ({ camera, microphone }) => {
      const key = `${camera} ${microphone}`
      if (key === told) return
      told = key
      presence.set({ media: { camera, microphone } })
    },
    onPresence: listener => presence.subscribe(listener),
    nameOf: peer => personOf(peer)?.name ?? peer,
    userOf: peer => personOf(peer)?.person,
    users: () =>
      presence.state.peers
        .map(({ extra }) => extra['person'])
        .filter(person => typeof person === 'string'),
    stop: () => {
      call.leave()
      presence.destroy()
      connection.close()
    },
  }
}

/**
 * The media devices of a pane with no camera: a moving test pattern with the name of the pane.
 * Two panes of one page cannot both use the one camera of the computer.
 */
export function testPatternDevices(name: string, color: string) {
  return {
    getUserMedia: (): Promise<MediaStream> => {
      const canvas = document.createElement('canvas')
      canvas.width = 320
      canvas.height = 180
      const context = canvas.getContext('2d')
      const stream = canvas.captureStream(15)
      let x = 0
      const draw = () => {
        if (!context) return
        context.fillStyle = color
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.fillStyle = '#ffffff'
        context.fillRect(x, 0, 8, canvas.height)
        context.font = '24px sans-serif'
        context.fillText(`${name}: test pattern`, 16, canvas.height - 20)
        x = (x + 4) % canvas.width
      }
      draw()
      const timer = setInterval(draw, 1000 / 15)
      for (const track of stream.getTracks()) {
        track.addEventListener('ended', () => clearInterval(timer))
        const stop = track.stop.bind(track)
        track.stop = () => {
          clearInterval(timer)
          stop()
        }
      }
      return Promise.resolve(stream)
    },
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'test-pattern', kind: 'videoinput', label: 'Test pattern' }]),
  }
}
