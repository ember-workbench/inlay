// The settings of the relay, from the environment of the Vercel Function (ADR 0003).

/** A STUN or TURN server, as `RTCIceServer` has it. */
export interface IceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface RelayEnv {
  /** The pooled connection of the queries. */
  url: string
  /** The direct connection of LISTEN: a pooler in transaction mode drops it. */
  listenUrl: string
  /** The secret of Vercel Cron. Without it, the purge refuses each call. */
  cronSecret: string | undefined
  /** The STUN and TURN servers of the calls (`INLAY_ICE_SERVERS`). Empty by default. */
  iceServers: IceServer[]
  /** The time that the archive of a room stays (`INLAY_ARCHIVE_RETENTION_DAYS`, 7 by default). */
  archiveRetentionMs: number
  /** The bytes of all archives together (`INLAY_ARCHIVE_MAX_BYTES`, 200 MB by default). */
  archiveMaxBytes: number
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Reads a whole number of 0 or more from `name`, or gives `fallback` when it is missing. */
function wholeNumber(env: Record<string, string | undefined>, name: string, fallback: number) {
  const value = env[name]
  if (value === undefined || value.trim() === '') return fallback
  if (!/^\d+$/.test(value.trim())) throw new Error(`Set ${name} to a whole number of 0 or more.`)
  return Number(value.trim())
}

const ICE_URL = /^(?:stun|stuns|turn|turns):\S+$/

const ICE_PROBLEM =
  'Set INLAY_ICE_SERVERS to a JSON list of ICE servers, for example ' +
  '[{"urls":"turn:turn.example.org:3478","username":"u","credential":"p"}], or leave it empty.'

/** Reads one ICE server. Only `urls`, `username` and `credential` stay. */
function iceServer(value: unknown): IceServer {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(ICE_PROBLEM)
  }
  const { urls, username, credential } = value as Record<string, unknown>
  const list = Array.isArray(urls) ? urls : [urls]
  if (list.length === 0 || !list.every(url => typeof url === 'string' && ICE_URL.test(url))) {
    throw new Error(ICE_PROBLEM)
  }
  if (username !== undefined && typeof username !== 'string') throw new Error(ICE_PROBLEM)
  if (credential !== undefined && typeof credential !== 'string') throw new Error(ICE_PROBLEM)
  return {
    urls: urls as string | string[],
    ...(username === undefined ? {} : { username }),
    ...(credential === undefined ? {} : { credential }),
  }
}

/** Reads `INLAY_ICE_SERVERS`: a JSON list of ICE servers. Missing or empty gives no server. */
export function readIceServers(value: string | undefined): IceServer[] {
  if (value === undefined || value.trim() === '') return []
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error(ICE_PROBLEM)
  }
  if (!Array.isArray(parsed)) throw new Error(ICE_PROBLEM)
  return parsed.map(iceServer)
}

/** Reads the settings. A missing URL stops the start, with the name of the variable. */
export function readEnv(env: Record<string, string | undefined>): RelayEnv {
  const url = env['DATABASE_URL']
  if (!url) throw new Error('Set DATABASE_URL: the relay keeps its documents in Postgres.')
  const listenUrl = env['DATABASE_LISTEN_URL']
  if (!listenUrl) {
    throw new Error('Set DATABASE_LISTEN_URL: a direct Postgres connection, for LISTEN.')
  }
  return {
    url,
    listenUrl,
    cronSecret: env['CRON_SECRET'],
    iceServers: readIceServers(env['INLAY_ICE_SERVERS']),
    archiveRetentionMs: wholeNumber(env, 'INLAY_ARCHIVE_RETENTION_DAYS', 7) * DAY_MS,
    archiveMaxBytes: wholeNumber(env, 'INLAY_ARCHIVE_MAX_BYTES', 200 * 1024 * 1024),
  }
}

/** The port of the Node server (`relay/src/main.ts`): `PORT`, as Railway gives it, or 8080. */
export function readPort(env: Record<string, string | undefined>): number {
  const value = env['PORT']?.trim()
  if (!value) return 8080
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Set PORT to a port number from 1 to 65535, not "${value}".`)
  }
  return port
}
