// The demo relay of Inlay (ADR 0003): a Dovetail server for anonymous demo rooms. It checks the
// Origin of each request and each WebSocket, gives each connection an anonymous user, allows
// only the rooms `inlay-demo:<id>` for 24 hours, keeps only CRDT documents, and limits each
// document, each room and each connection. It relays the signals of calls (protocol version 2),
// also to the other instances on the Postgres bus. Vercel Cron calls the purge.
import { randomUUID, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'
import { createDovetailServer, nodeServer } from '@dovetail-ts/server'
import type { DovetailServer, DovetailServerOptions, ServerLimits, User } from '@dovetail-ts/server'
import { PostgresDocPersistence, PostgresServerBus } from '@dovetail-ts/server/postgres'
import type { PgListener, PgQueryable } from '@dovetail-ts/server/postgres'
import { LimitedDocs } from './docs.ts'
import type { IceServer } from './env.ts'
import { allowedOrigin } from './origin.ts'
import type { RoomArchive } from './archive.ts'
import { DOC, Rooms } from './rooms.ts'
import { Codes } from './codes.ts'
import { handleShare } from './share.ts'

/** The limits of the relay. */
export const LIMITS = {
  /** The bytes of one document, as the store counts them (base64): 1 MiB. */
  maxDocBytes: 1024 * 1024,
  /** The documents of one room: a demo page uses one or two. */
  maxDocsPerRoom: 16,
  /**
   * The frames per second of one connection. A drag sends one update and one awareness frame for
   * each pointer move (`DocSession` does not combine them), so 60 moves need 120 frames.
   */
  maxMessagesPerSecond: 150,
  /** The rooms that one connection can join. */
  maxRooms: 4,
  /** The open connections of one instance. */
  maxConnections: 500,
  /** The bytes of one frame. */
  maxMessageBytes: 256 * 1024,
} as const

/** The path of the purge that Vercel Cron calls. */
export const PURGE_PATH = '/api/cron/purge'

/** The path of the WebSocket of the demo rooms (`${url}/ws` in `docs-app/app/demos/room.ts`). */
export const SOCKET_PATH = '/ws'

/** The health check of a host such as Railway. It tells nothing about the rooms. */
export const HEALTH_PATH = '/healthz'

/** The bytes of one awareness state, as JSON. A demo state is about 200 bytes. */
export const MAX_AWARENESS_BYTES = 2048

/** The colour of a person: a hex colour only, because the client can put it into a style. */
export const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export interface RelayOptions {
  /** A `pg.Pool`, or PGlite in the tests. */
  db: PgQueryable
  /** The LISTEN of the bus: `pgListener` on a direct connection, or PGlite in the tests. */
  listener: PgListener
  /** The secret of Vercel Cron (`CRON_SECRET`). The purge refuses each call without it. */
  cronSecret?: string | undefined
  /** The clock of the room time limit. */
  now?: () => number
  /** The size limit of a document, in base64 bytes. Default `LIMITS.maxDocBytes`. */
  maxDocBytes?: number
  /**
   * The STUN and TURN servers that a call client gets in `welcome` (`INLAY_ICE_SERVERS`). Default
   * none: the calls then use host candidates only, which work on one network only.
   */
  iceServers?: readonly IceServer[]
  /** The archive of the meeting rooms (ADR 0009). Without it, the purge keeps nothing. */
  archive?: RoomArchive
  /** The site of the share links (`MEET_ORIGIN`). Default the meet page. */
  meetOrigin?: string
  /** The `index.html` of the meet page, for the page of a share link. Without it, no such page. */
  meetIndex?: () => Promise<string>
  onError?: (error: unknown) => void
}

export interface Relay {
  server: DovetailServer
  /** The Node HTTP server. It does not listen: Vercel calls it, or a test calls `listen`. */
  http: Server
  rooms: Rooms
  codes: Codes
  close(): Promise<void>
}

const REFUSED = 'HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'
const NOT_FOUND = 'HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'

/** An awareness state, as Dovetail gives it to `authorizeAwareness`. */
type JsonObject = Parameters<NonNullable<DovetailServerOptions['authorizeAwareness']>>[2]

const pathOf = (req: IncomingMessage) => new URL(req.url ?? '/', 'http://relay').pathname

/**
 * The awareness state to relay, or false. It must be small, and the colour of its user must be a
 * hex colour. The user id is the id of the connection, as the default of Dovetail sets it.
 */
export function checkAwareness(user: User | null, state: JsonObject): JsonObject | false {
  if (Buffer.byteLength(JSON.stringify(state)) > MAX_AWARENESS_BYTES) return false
  const person = state['user']
  if (person === undefined) return state
  if (typeof person !== 'object' || person === null || Array.isArray(person)) return false
  const color = person['color']
  if (color !== undefined && (typeof color !== 'string' || !COLOR.test(color))) return false
  return user ? { ...state, user: { ...person, id: user.id } } : state
}

function sameSecret(given: string | undefined, secret: string | undefined): boolean {
  if (!secret || !given) return false
  const a = Buffer.from(given)
  const b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function createRelay(options: RelayOptions): Promise<Relay> {
  const { db, listener, cronSecret, now = Date.now, onError = console.error } = options
  const iceServers = options.iceServers ?? []
  const rooms = new Rooms(db, now, options.archive ? { archive: options.archive } : {})
  const codes = new Codes(db, now)
  await codes.migrate()
  const share = {
    codes,
    meetOrigin: options.meetOrigin ?? 'https://meet.inlay.ember-workbench.dev',
    meetIndex: options.meetIndex ?? (() => Promise.reject(new Error('No meet page.'))),
    onError,
  }
  const bus = await PostgresServerBus.open({ db, listener, channel: 'inlay_relay', onError })
  const { maxDocBytes, maxDocsPerRoom, ...limits } = LIMITS
  const serverLimits: Partial<ServerLimits> = limits
  const docs = new LimitedDocs(
    new PostgresDocPersistence(db, { maxDocBytes: options.maxDocBytes ?? maxDocBytes }),
    db,
    maxDocsPerRoom,
    rooms,
  )
  const server = createDovetailServer<User>({
    // Each connection is a new anonymous user. The token of the client is not used.
    authenticate: () => ({ id: randomUUID() }),
    allowAnonymous: true,
    // Each join and each write: the room name, and the 24 hours of the room.
    authorize: async (_user, room, action) => {
      const allowed = await rooms.allow(room)
      if (allowed && action === 'join') rooms.enter(room)
      return allowed
    },
    // The memory of a room goes with its last member on this instance.
    onSessionEnd: session => {
      for (const room of session.rooms) if (rooms.leave(room)) docs.forget(room)
    },
    // Each awareness state: the room and its 24 hours, the size and the colour.
    authorizeAwareness: async (user, room, state) =>
      (await rooms.allow(room)) && checkAwareness(user, state),
    // The relay keeps CRDT documents only. A store write has no place on the relay.
    handleWrite: () => ({
      ok: false,
      status: 403,
      errors: [{ status: '403', title: 'The demo relay keeps documents only.' }],
    }),
    validateUpdate: (_update, context) => DOC.test(context.doc),
    // The calls of the demos (protocol version 2). A signal goes only to a room that the sender
    // joined, and `authorize` allowed that join. The bus carries a signal to an other instance.
    signals: true,
    iceServers: () => iceServers.map(server => ({ ...server })),
    docs,
    limits: serverLimits,
    bus,
    onError,
  })

  const http = nodeServer(server, { path: '/' }) as Server
  // Only the health check, the purge and the WebSocket are open. The Origin check comes before
  // the WebSocket.
  const upgrades = http.listeners('upgrade') as ((
    req: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ) => void)[]
  http.removeAllListeners('request')
  http.removeAllListeners('upgrade')

  http.on('request', (req: IncomingMessage, res: ServerResponse) => {
    if (pathOf(req) === HEALTH_PATH) {
      res.writeHead(200, { 'content-type': 'text/plain' }).end('ok')
      return
    }
    if (pathOf(req) === PURGE_PATH) {
      // Vercel Cron sends no Origin. It sends the secret.
      if (!sameSecret(req.headers.authorization, cronSecret)) {
        res.writeHead(401).end()
        return
      }
      rooms
        .purgeOld()
        .then(async purged => {
          await codes.purge()
          return purged
        })
        .then(
          purged =>
            res
              .writeHead(200, { 'content-type': 'application/json' })
              .end(JSON.stringify({ purged })),
          error => {
            onError(error)
            res.writeHead(500).end()
          },
        )
      return
    }
    // The share links (share.ts). Each other route of Dovetail stays closed.
    if (handleShare(req, res, share)) return
    res.writeHead(404).end()
  })

  http.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (pathOf(req) !== SOCKET_PATH) {
      socket.end(NOT_FOUND)
      socket.destroy()
      return
    }
    if (!allowedOrigin(req.headers.origin)) {
      socket.end(REFUSED)
      socket.destroy()
      return
    }
    for (const listener of upgrades) listener.call(http, req, socket, head)
  })

  return {
    server,
    http,
    rooms,
    codes,
    close: async () => {
      server.close()
      await bus.close()
      // `close` waits for each connection to end, so the idle ones must close first.
      const closed = new Promise<void>(done => http.close(() => done()))
      http.closeAllConnections()
      await closed
    },
  }
}
