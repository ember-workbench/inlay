// A drive over HTTP (ADR 0009): a handler on the Fetch API for the server, and a client for the
// browser. The client has the same `Drive` interface, so a screen works the same on the two.
//
// The handler never reads an owner from the request: the host gives the drive of the person. A
// client cannot send the bytes of a version: the host copies them from the live document.
import type { Drive } from './drive'
import { isFolder, isKind, toEntry } from './entry'
import type { DocumentEntry, Entry, Fields, FolderEntry } from './entry'
import { StorageError } from './storage'
import type { StorageErrorCode } from './storage'

export type { Drive } from './drive'

export interface DriveHandlerOptions {
  /** The path before the routes, for example `/api/drive`. Empty for the root. */
  basePath: string
  /**
   * The drive of the person of the request, or the answer that refuses the person (401 or 403).
   * Read the auth of the host here. `write` is true for a request that changes something.
   */
  drive(request: Request, access: { write: boolean }): Promise<Drive | Response>
  /** Gets each error that is not an error of the storage, for the log of the server. */
  onError?: (error: unknown) => void
}

/** The most bytes of a JSON body: a name and an id. */
const MAX_BODY = 8192

const STATUS: Record<StorageErrorCode, number> = {
  'bad-id': 400,
  'bad-name': 400,
  'not-found': 404,
  'wrong-type': 409,
  'wrong-engine': 409,
  'no-kind': 409,
  loop: 409,
  'not-in-trash': 409,
}

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }

/** An answer that the handler gives in place of a result. */
class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

const badRequest = (message: string) => new Refusal(400, 'bad-request', message)
const noRoute = () => new Refusal(404, 'no-route', 'No such route.')

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status, headers: HEADERS })

/** The text of a body. The read stops at the limit. */
async function textOf(request: Request): Promise<string> {
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (const reader = request.body?.getReader(); reader;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel()
      throw new Refusal(413, 'too-large', `A body has ${MAX_BODY} bytes or fewer.`)
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

/** The fields of a JSON body. A field that is not in `known` is an error. */
async function bodyOf(request: Request, known: readonly string[]): Promise<Fields> {
  // A form of another site can send a POST with the cookie, but not with this type.
  const type = (request.headers.get('content-type') ?? '').split(';')[0] ?? ''
  if (type.trim().toLowerCase() !== 'application/json')
    throw new Refusal(415, 'not-json', 'The body must be application/json.')
  const text = await textOf(request)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw badRequest('The body is not JSON.')
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body))
    throw badRequest('The body is not an object.')
  if (Object.keys(body).some(field => !known.includes(field)))
    throw badRequest(`The body can have: ${known.join(', ')}.`)
  return body as Fields
}

const isParent = (value: unknown): value is string | null =>
  value === null || typeof value === 'string'

/** One route: the method, and the work. */
interface Route {
  method: string
  run(drive: Drive): Promise<Response>
}

/** The routes of an entry: `/entries/<id>/<part>/<folder>`. */
function entryRoutes(request: Request, url: URL, id: string, rest: string[]): Route[] {
  const [part, folder] = rest
  if (rest.length === 0) {
    return [
      { method: 'PATCH', run: drive => change(drive, id, request) },
      { method: 'DELETE', run: async drive => json({ entry: await drive.remove(id) }) },
    ]
  }
  if (part === 'folders' && folder !== undefined && rest.length === 2) {
    return [
      { method: 'PUT', run: async drive => json({ entry: await drive.addToFolder(id, folder) }) },
      {
        method: 'DELETE',
        run: async drive => json({ entry: await drive.removeFromFolder(id, folder) }),
      },
    ]
  }
  if (rest.length > 1) return []
  if (part === 'folders')
    return [{ method: 'GET', run: async d => json({ entries: await d.foldersOf(id) }) }]
  if (part === 'versions') {
    return [
      { method: 'GET', run: async drive => json({ versions: await drive.versions(id) }) },
      {
        method: 'POST',
        run: async drive => {
          await bodyOf(request, [])
          return json({ entry: await drive.saveVersion(id) }, 201)
        },
      },
    ]
  }
  if (part === 'content')
    return [{ method: 'GET', run: drive => content(drive, id, url.searchParams.get('at')) }]
  if (part === 'restore') {
    return [
      {
        method: 'POST',
        run: async drive => {
          await bodyOf(request, [])
          return json({ entry: await drive.restore(id) })
        },
      },
    ]
  }
  return []
}

async function change(drive: Drive, id: string, request: Request): Promise<Response> {
  const body = await bodyOf(request, ['name', 'parent'])
  const { name, parent } = body
  if (Object.keys(body).length !== 1) throw badRequest('Give a name or a parent.')
  if (typeof name === 'string') return json({ entry: await drive.rename(id, name) })
  if ('parent' in body && isParent(parent)) return json({ entry: await drive.move(id, parent) })
  throw badRequest('A name is text. A parent is the id of a folder, or null.')
}

async function content(drive: Drive, id: string, at: string | null): Promise<Response> {
  if (at !== null && !/^\d{1,15}$/.test(at)) throw badRequest('"at" is a time in ms.')
  const bytes = await drive.content(id, at === null ? undefined : Number(at))
  return new Response(bytes.slice(), {
    headers: {
      ...HEADERS,
      'content-type': 'application/octet-stream',
      // A person wrote the bytes, so a browser must never show them as a page.
      'content-disposition': 'attachment',
    },
  })
}

async function list(drive: Drive, query: URLSearchParams): Promise<Response> {
  const view = query.get('view')
  if (view === 'unfiled') return json({ entries: await drive.unfiled() })
  if (view === 'trash') return json({ entries: await drive.trash() })
  if (view !== null) throw badRequest('"view" is unfiled or trash.')
  return json({ entries: await drive.list(query.get('folder')) })
}

async function newDocument(drive: Drive, request: Request): Promise<Response> {
  const { name, type, folder = null } = await bodyOf(request, ['name', 'type', 'folder'])
  if (typeof name !== 'string' || !isKind(type) || !isParent(folder))
    throw badRequest('Give a name, the kind of the document, and the id of a folder or null.')
  return json({ entry: await drive.newDocument(name, type, folder) }, 201)
}

async function newFolder(drive: Drive, request: Request): Promise<Response> {
  const { name, parent = null } = await bodyOf(request, ['name', 'parent'])
  if (typeof name !== 'string' || !isParent(parent))
    throw badRequest('A name is text. A parent is the id of a folder, or null.')
  return json({ entry: await drive.newFolder(name, parent) }, 201)
}

function routesOf(request: Request, url: URL, parts: string[]): Route[] {
  const [first, id, ...rest] = parts
  if (first === 'entries' && id !== undefined) return entryRoutes(request, url, id, rest)
  if (first === 'entries') return [{ method: 'GET', run: drive => list(drive, url.searchParams) }]
  if (first === 'folders' && id === undefined)
    return [{ method: 'POST', run: drive => newFolder(drive, request) }]
  if (first === 'documents' && id === undefined)
    return [{ method: 'POST', run: drive => newDocument(drive, request) }]
  if (first === 'trash' && id !== undefined && rest.length === 0) {
    return [
      {
        method: 'DELETE',
        run: async drive => {
          await drive.purge(id)
          return new Response(null, { status: 204, headers: HEADERS })
        },
      },
    ]
  }
  return []
}

/** The parts of the path after `base`, decoded, or an error when the handler has no such path. */
function partsOf(url: URL, base: string): string[] {
  if (!url.pathname.startsWith(`${base}/`)) throw noRoute()
  try {
    return url.pathname
      .slice(base.length + 1)
      .split('/')
      .map(decodeURIComponent)
  } catch {
    throw noRoute()
  }
}

/**
 * Makes the handler of a drive. The routes, after `basePath`:
 *
 * - `GET /entries`, with `?folder=<id>`, `?view=unfiled` or `?view=trash`
 * - `PATCH /entries/<id>` with `{ name }` or `{ parent }`, and `DELETE /entries/<id>` (to the trash)
 * - `POST /documents` with `{ name, type, folder }`: a new live document
 * - `POST /entries/<id>/versions` with `{}`: saves the live state as a version
 * - `GET /entries/<id>/versions`, `GET /entries/<id>/content?at=<ms>`, `GET /entries/<id>/folders`
 * - `PUT` and `DELETE /entries/<id>/folders/<folder>`
 * - `POST /entries/<id>/restore` with `{}`
 * - `POST /folders` with `{ name, parent }`
 * - `DELETE /trash/<id>`: deletes an entry of the trash, with no undo
 *
 * An error is `{ error: { code, message } }`. The handler sets no CORS header.
 */
export function createDriveHandler(
  options: DriveHandlerOptions,
): (request: Request) => Promise<Response> {
  const base = options.basePath.replace(/\/+$/, '')

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const routes = routesOf(request, url, partsOf(url, base))
    if (routes.length === 0) throw noRoute()
    const route = routes.find(({ method }) => method === request.method)
    if (!route) throw new Refusal(405, 'bad-method', 'This route does not accept this method.')
    const drive = await options.drive(request, { write: route.method !== 'GET' })
    return drive instanceof Response ? drive : route.run(drive)
  }

  return async request => {
    try {
      return await answer(request)
    } catch (error) {
      if (error instanceof Refusal || error instanceof StorageError) {
        const { code, message } = error
        const status = error instanceof Refusal ? error.status : STATUS[error.code]
        return json({ error: { code, message } }, status)
      }
      options.onError?.(error)
      return json({ error: { code: 'internal', message: 'The request failed.' } }, 500)
    }
  }
}

export type DriveClientErrorCode =
  | StorageErrorCode
  /** The host or the handler refused the request. `status` has the reason. */
  | 'refused'
  /** The request got no answer. */
  | 'network'
  /** The answer has a shape that the handler does not give. */
  | 'bad-response'

/** An error of a request of the client. Its message has no text from the server. */
export class DriveClientError extends Error {
  constructor(
    readonly code: DriveClientErrorCode,
    /** The HTTP status, or 0 with no answer. */
    readonly status = 0,
    options?: ErrorOptions,
  ) {
    super(`The request to the drive failed: ${code}.`, options)
    this.name = 'DriveClientError'
  }
}

export interface DriveClientOptions {
  /** The URL of the handler: an origin and its base path, or only the base path in a browser. */
  baseUrl: string
  /** The global `fetch` without it. */
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
}

const badResponse = (cause?: unknown) => new DriveClientError('bad-response', 0, { cause })

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

async function errorOf(response: Response): Promise<DriveClientError> {
  const body: unknown = await response.json().catch(() => null)
  const error = isFields(body) && isFields(body['error']) ? body['error'] : {}
  const code = error['code']
  const known = typeof code === 'string' && Object.hasOwn(STATUS, code)
  return new DriveClientError(known ? (code as StorageErrorCode) : 'refused', response.status)
}

function entryOf(value: unknown): Entry {
  const entry = isFields(value) ? toEntry(value) : undefined
  if (!entry) throw badResponse()
  return entry
}

function documentOf(value: unknown): DocumentEntry {
  const entry = entryOf(value)
  if (isFolder(entry)) throw badResponse()
  return entry
}

function folderOf(value: unknown): FolderEntry {
  const entry = entryOf(value)
  if (!isFolder(entry)) throw badResponse()
  return entry
}

function listOf<T>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw badResponse()
  return value.map(read)
}

/**
 * The entries of a list. A newer server can have kinds that this client does not know. The list
 * leaves out their entries, as the catalog on the server does.
 */
function entriesOf<T extends Entry>(value: unknown, read: (item: unknown) => T): T[] {
  if (!Array.isArray(value)) throw badResponse()
  const known = (item: unknown) =>
    !isFields(item) || typeof item.type !== 'string' || item.type === 'folder' || isKind(item.type)
  return value.filter(known).map(read)
}

function timeOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw badResponse()
  return value
}

/** Makes a drive on the routes of `createDriveHandler`. */
export function createDriveClient(options: DriveClientOptions): Drive {
  const base = options.baseUrl.replace(/\/+$/, '')
  const request = options.fetch ?? ((url: string, init?: RequestInit) => fetch(url, init))

  async function send(method: string, path: string, body?: Fields): Promise<Response> {
    let response: Response
    try {
      response = await request(`${base}${path}`, {
        method,
        credentials: 'same-origin',
        ...(body && {
          body: JSON.stringify(body),
          headers: { 'content-type': 'application/json' },
        }),
      })
    } catch (cause) {
      throw new DriveClientError('network', 0, { cause })
    }
    if (!response.ok) throw await errorOf(response)
    return response
  }

  /** The field `name` of the JSON answer. */
  async function field(name: string, method: string, path: string, body?: Fields) {
    const response = await send(method, path, body)
    const answer: unknown = await response.json().catch((cause: unknown) => {
      throw badResponse(cause)
    })
    if (!isFields(answer)) throw badResponse()
    return answer[name]
  }

  const at = (id: string, rest = '') => `/entries/${encodeURIComponent(id)}${rest}`
  const inFolder = (id: string, folder: string) => at(id, `/folders/${encodeURIComponent(folder)}`)

  return {
    list: async (folder = null) => {
      const query = folder === null ? '' : `?folder=${encodeURIComponent(folder)}`
      return entriesOf(await field('entries', 'GET', `/entries${query}`), entryOf)
    },
    unfiled: async () =>
      entriesOf(await field('entries', 'GET', '/entries?view=unfiled'), documentOf),
    trash: async () => entriesOf(await field('entries', 'GET', '/entries?view=trash'), entryOf),
    foldersOf: async id => listOf(await field('entries', 'GET', at(id, '/folders')), folderOf),
    versions: async id => listOf(await field('versions', 'GET', at(id, '/versions')), timeOf),
    content: async (id, time) => {
      const response = await send(
        'GET',
        at(id, `/content${time === undefined ? '' : `?at=${time}`}`),
      )
      return new Uint8Array(await response.arrayBuffer())
    },
    newDocument: async (name, type, folder = null) =>
      documentOf(await field('entry', 'POST', '/documents', { name, type, folder })),
    saveVersion: async id => documentOf(await field('entry', 'POST', at(id, '/versions'), {})),
    newFolder: async (name, parent = null) =>
      folderOf(await field('entry', 'POST', '/folders', { name, parent })),
    addToFolder: async (id, folder) =>
      documentOf(await field('entry', 'PUT', inFolder(id, folder))),
    removeFromFolder: async (id, folder) =>
      documentOf(await field('entry', 'DELETE', inFolder(id, folder))),
    move: async (id, parent) => folderOf(await field('entry', 'PATCH', at(id), { parent })),
    rename: async (id, name) => entryOf(await field('entry', 'PATCH', at(id), { name })),
    remove: async id => entryOf(await field('entry', 'DELETE', at(id))),
    restore: async id => entryOf(await field('entry', 'POST', at(id, '/restore'), {})),
    purge: async id => void (await send('DELETE', `/trash/${encodeURIComponent(id)}`)),
  }
}
