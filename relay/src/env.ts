// The settings of the relay, from the environment of the Vercel Function (ADR 0003).

/** A STUN or TURN server, as `RTCIceServer` has it. */
export interface IceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

/** A bucket of S3, or of an S3-compatible service such as R2 or MinIO. */
export interface ArchiveBucket {
  name: string
  region: string
  /** The address of a service that is not S3. */
  endpoint: string | undefined
  /** True: the bucket is in the path of an address. False: it is in the host name. */
  pathStyle: boolean
  /** Without them, the AWS SDK finds the credentials, for example the role of the host. */
  credentials: { accessKeyId: string; secretAccessKey: string } | undefined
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
  /** The bucket of the archives (`INLAY_ARCHIVE_BUCKET`). Without it, they are in Postgres. */
  archiveBucket: ArchiveBucket | undefined
  /** The site of the share links (`MEET_ORIGIN`), with no slash at the end. */
  meetOrigin: string
  /**
   * The `index.html` of the meet page (`MEET_INDEX_URL`), for the page of a share link, for
   * example on the private network of Railway. Without it, a share link has no card.
   */
  meetIndexUrl: string | undefined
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

/** True for the address of an ICE server, or for a list of one or more of them. */
function isIceUrls(urls: unknown): urls is string | string[] {
  const list: unknown[] = Array.isArray(urls) ? urls : [urls]
  return list.length > 0 && list.every(url => typeof url === 'string' && ICE_URL.test(url))
}

const optionalText = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string'

/** Reads one ICE server. Only `urls`, `username` and `credential` stay. */
function iceServer(value: unknown): IceServer {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(ICE_PROBLEM)
  }
  const { urls, username, credential } = value as Record<string, unknown>
  if (!isIceUrls(urls) || !optionalText(username) || !optionalText(credential)) {
    throw new Error(ICE_PROBLEM)
  }
  return {
    urls,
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

/** True for an `https:` address, and for an `http:` address of this computer. */
function safeEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false
  const { protocol, hostname } = new URL(value)
  if (protocol === 'https:') return true
  return protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
}

/** Reads the URL style. S3 has the bucket in the host name, and MinIO has it in the path. */
function readPathStyle(style: string | undefined, endpoint: string | undefined): boolean {
  if (style === undefined) return endpoint !== undefined
  if (style !== 'virtual' && style !== 'path') {
    throw new Error('Set INLAY_ARCHIVE_URL_STYLE to virtual or path, or remove it.')
  }
  return style === 'path'
}

/** Reads the bucket of the archives. An error never has the value of a credential. */
function readArchiveBucket(env: Record<string, string | undefined>): ArchiveBucket | undefined {
  const read = (name: string) => env[name]?.trim() || undefined
  const name = read('INLAY_ARCHIVE_BUCKET')
  const region = read('INLAY_ARCHIVE_REGION')
  const endpoint = read('INLAY_ARCHIVE_ENDPOINT')
  const style = read('INLAY_ARCHIVE_URL_STYLE')
  const accessKeyId = read('INLAY_ARCHIVE_ACCESS_KEY_ID')
  const secretAccessKey = read('INLAY_ARCHIVE_SECRET_ACCESS_KEY')
  if (name === undefined) {
    if (
      [region, endpoint, style, accessKeyId, secretAccessKey].some(value => value !== undefined)
    ) {
      throw new Error('Set INLAY_ARCHIVE_BUCKET, or remove the other settings of the bucket.')
    }
    return undefined
  }
  if (endpoint !== undefined && !safeEndpoint(endpoint)) {
    throw new Error('Set INLAY_ARCHIVE_ENDPOINT to an https address. Only localhost can use http.')
  }
  return {
    name,
    region: region ?? 'us-east-1',
    endpoint,
    pathStyle: readPathStyle(style, endpoint),
    credentials: bucketCredentials(accessKeyId, secretAccessKey),
  }
}

/** The two parts of the credentials, or undefined for none. One part alone is an error. */
function bucketCredentials(
  accessKeyId: string | undefined,
  secretAccessKey: string | undefined,
): ArchiveBucket['credentials'] {
  if ((accessKeyId === undefined) !== (secretAccessKey === undefined)) {
    throw new Error(
      'Set INLAY_ARCHIVE_ACCESS_KEY_ID and INLAY_ARCHIVE_SECRET_ACCESS_KEY together, or none.',
    )
  }
  return accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined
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
    archiveBucket: readArchiveBucket(env),
    meetOrigin: readOrigin(env['MEET_ORIGIN']),
    meetIndexUrl: env['MEET_INDEX_URL']?.trim() || undefined,
  }
}

/** The site of the share links: an https or http origin. Default the meet page. */
function readOrigin(value: string | undefined): string {
  const origin = value?.trim().replace(/\/+$/, '')
  if (!origin) return 'https://meet.inlay.ember-workbench.dev'
  if (!/^https?:\/\/[^/]+$/.test(origin))
    throw new Error(`Set MEET_ORIGIN to a site such as https://meet.example.org, not "${value}".`)
  return origin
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
