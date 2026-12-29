// The room of a demo page (work item I14, ADR 0003): two panes, each with its own document. With
// a room, each pane connects to the demo relay, so a person in a different browser can join. When
// the relay cannot be reached, the two panes sync in the page.
import { Connection, ConnectionState, DocSession } from '@dovetail-ts/core'
import { MemoryDocStorage } from '@dovetail-ts/crdt'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { WebSocketTransport } from '@dovetail-ts/transport-ws'
import { pipe, pipeAwareness, sync } from '@inlay-ts/conformance'
import { META } from '@inlay-ts/core'
import type { Kind } from '@inlay-ts/core'

/** The document of a demo: an Inlay kind, or `docs`, a rich text document of Dovetail. */
export type DemoDoc = Kind | 'docs'

/** The map of each demo document with the name of its file (`title`). */
export const DEMO_MAP = 'demo'

/**
 * The demo relay. The build variable `VITE_INLAY_RELAY` gives a different one (the meet page on
 * Railway), and so does the query parameter `relay`, for example a local relay.
 */
export const RELAY_URL: string =
  import.meta.env['VITE_INLAY_RELAY'] || 'wss://inlay-relay.ember-workbench.dev'

/** The time in ms to wait for the relay before the panes sync in the page. */
export const RELAY_TIMEOUT_MS = 5000

export type EngineName = 'yjs' | 'loro'
export const ENGINES: readonly EngineName[] = ['yjs', 'loro']

/** Makes an empty document of the engine. Loro loads its WebAssembly on demand. */
export async function createHandle(engine: EngineName): Promise<DocHandle> {
  if (engine === 'loro') return (await import('@dovetail-ts/crdt-loro')).loroEngine().create()
  return yjsEngine().create()
}

/** The hosts of this computer. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** True when `url` is a WebSocket address on this computer, with no user name and no password. */
function isLocalRelay(url: string): boolean {
  if (!URL.canParse(url)) return false
  const { protocol, hostname, username, password } = new URL(url)
  return (
    (protocol === 'ws:' || protocol === 'wss:') &&
    LOCAL_HOSTS.has(hostname) &&
    username === '' &&
    password === ''
  )
}

/**
 * The relay of the page: `RELAY_URL`, or the relay of `?relay=` when it is on this computer. The
 * query comes with a link, and a link can come from anyone. A relay on an other host gets the
 * documents and the call signals of the room, so the page does not use it.
 */
export function relayUrl(search: string): string {
  const asked = new URLSearchParams(search).get('relay')
  return asked && isLocalRelay(asked) ? asked : RELAY_URL
}

/** The web address of the relay of the WebSocket `url`: the share codes are there (relay/src/share.ts). */
export function relayHttpUrl(url: string): string {
  return url
    .replace(/^ws(s?):/, 'http$1:')
    .replace(/\/ws\/?$/, '')
    .replace(/\/+$/, '')
}

/** True when `id` can be the id of a room. */
export const isRoomId = (id: string): boolean => /^[a-z0-9-]{8,64}$/.test(id)

/** The room and the engine in the hash of the page (`#room=<id>&engine=loro`). */
export function readHash(hash: string): { room: string | null; engine: EngineName | null } {
  const params = new URLSearchParams(hash.replace(/^#/, ''))
  const room = params.get('room')
  const engine = params.get('engine')
  return {
    room: room && isRoomId(room) ? room : null,
    engine: ENGINES.find(name => name === engine) ?? null,
  }
}

/** The hash of a room and an engine. A page without a room keeps only the engine. */
export function writeHash(room: string | null, engine: EngineName): string {
  return room ? `#room=${room}&engine=${engine}` : `#engine=${engine}`
}

/** A new random room id. */
export function newRoomId(): string {
  return crypto.randomUUID()
}

/** The room name on the relay. */
export function roomName(id: string): string {
  return `inlay-demo:${id}`
}

/** A link between the two panes. `stop` ends it. */
export interface PaneLink {
  stop(): void
}

/** The handles of the panes on the page. A handle that the page no longer shows is destroyed. */
export class PaneHandles {
  #handles: readonly DocHandle[] = []

  /** Keeps `handles`, and destroys the handles that were there before. */
  replace(handles: readonly DocHandle[] = []): void {
    for (const handle of this.#handles) handle.destroy()
    this.#handles = handles
  }
}

/** Syncs the two panes in the page, as a room does. */
export function linkInPage(left: DocHandle, right: DocHandle): PaneLink {
  sync(left, right)
  const stops = [pipe(left, right), pipeAwareness(left.awareness, right.awareness)]
  return { stop: () => stops.forEach(stop => stop()) }
}

/** True when the document has its sample: a kind, or the name of its file. */
export function hasSample(handle: DocHandle): boolean {
  return (
    handle.map(META).get('kind') !== undefined || handle.map(DEMO_MAP).get('title') !== undefined
  )
}

/** Resolves when the document has its sample, for example after the relay sent it. */
export function whenSample(handle: DocHandle, timeout = RELAY_TIMEOUT_MS): Promise<boolean> {
  if (hasSample(handle)) return Promise.resolve(true)
  return new Promise(resolve => {
    const timer = setTimeout(() => done(false), timeout)
    const off = handle.onUpdate(() => {
      if (hasSample(handle)) done(true)
    })
    function done(value: boolean) {
      clearTimeout(timer)
      off()
      resolve(value)
    }
  })
}

/** Resolves true at the first open, and false when the first attempt fails or takes too long. */
function opened(connection: Connection): Promise<boolean> {
  if (connection.isOpen) return Promise.resolve(true)
  return new Promise(resolve => {
    const timer = setTimeout(() => done(false), RELAY_TIMEOUT_MS)
    const off = connection.onStateChange(state => {
      if (state === ConnectionState.Open) done(true)
      else if (state === ConnectionState.Reconnecting || state === ConnectionState.Closed) {
        done(false)
      }
    })
    function done(value: boolean) {
      clearTimeout(timer)
      off()
      resolve(value)
    }
  })
}

/** Resolves true when the session has the state of the room. */
function synced(session: DocSession): Promise<boolean> {
  if (session.synced) return Promise.resolve(true)
  return new Promise(resolve => {
    const timer = setTimeout(() => done(false), RELAY_TIMEOUT_MS)
    const off = session.onSyncChange(value => {
      if (value) done(true)
    })
    function done(value: boolean) {
      clearTimeout(timer)
      off()
      resolve(value)
    }
  })
}

/** A new connection to the relay `url`. It is closed until `connect()`. */
export function relayConnection(url: string): Connection {
  return new Connection({ transport: () => new WebSocketTransport({ url: `${url}/ws` }) })
}

/**
 * Connects one pane to the room of the relay. The pane owns `connection`, which can be open
 * already. Each document needs its own one: a connection has one awareness in a room.
 */
export function connectPane(connection: Connection, room: string, doc: string, handle: DocHandle) {
  const session = new DocSession({ connection, room, doc, handle, storage: new MemoryDocStorage() })
  const isOpen = opened(connection)
  const isSynced = synced(session)
  void session.start()
  connection.connect()
  return {
    ready: isOpen.then(open => open && isSynced),
    stop: () => {
      void session.destroy()
      connection.close()
    },
  }
}

// skillsaw-exempt CQ-PARAM: a public function: `<DemoRoom @connect>` has this type
/**
 * Connects both panes to the document `doc` of the room `room` on the relay `url`. Resolves null
 * when the relay cannot be reached: it then stops both connections.
 */
export async function connectRoom(
  url: string,
  room: string,
  doc: string,
  left: DocHandle,
  right: DocHandle,
): Promise<PaneLink | null> {
  const panes = [left, right].map(handle => connectPane(relayConnection(url), room, doc, handle))
  const stop = () => panes.forEach(pane => pane.stop())
  const ready = await Promise.all(panes.map(pane => pane.ready))
  if (ready.every(Boolean)) return { stop }
  stop()
  return null
}
