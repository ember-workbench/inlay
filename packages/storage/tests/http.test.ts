// The storage over HTTP: the client in front of the handler, with no server between them. The same
// cases run on the drive in the process, so the two give the same answers.
import { describe, expect, it } from 'vitest'
import { createDoc, openDoc } from '@inlay-ts/core'
import { createStorage, driveOf, MemoryTarget, StorageError } from '../src/index.ts'
import type { Drive, Storage } from '../src/index.ts'
import { createDriveClient, createDriveHandler, DriveClientError } from '../src/http.ts'
import type { DriveHandlerOptions } from '../src/http.ts'
import { manualClock, memoryHandle, memoryLive } from './fixtures.ts'

const BASE = 'https://files.test/api/drive'

async function setup() {
  const time = manualClock()
  const storage = createStorage(new MemoryTarget(), { clock: time.clock })
  const board = memoryHandle()
  createDoc(board, 'board').set('c1', { id: 'c1', rank: 'V' })
  await storage.save('acme', board, { id: 'plan', name: 'The plan' })
  await storage.save('other', board, { id: 'secret', name: 'A secret' })
  return { time, storage, board, live: memoryLive() }
}

function overHttp(drive: Drive, options: Partial<DriveHandlerOptions> = {}) {
  const calls: { method: string; path: string; write: boolean }[] = []
  const handle = createDriveHandler({
    basePath: '/api/drive',
    drive: async (request, { write }) => {
      calls.push({ method: request.method, path: new URL(request.url).pathname, write })
      return drive
    },
    ...options,
  })
  const send = (path: string, init?: RequestInit) => handle(new Request(`${BASE}${path}`, init))
  const client = createDriveClient({
    baseUrl: BASE,
    fetch: (url, init) => handle(new Request(url, init)),
  })
  return { calls, client, send }
}

const codeOf = (run: Promise<unknown>): Promise<string> =>
  run.then(
    () => 'none',
    (error: unknown) => {
      if (error instanceof StorageError || error instanceof DriveClientError) return error.code
      throw error
    },
  )

describe.each(['in the process', 'over HTTP'])('a drive %s', place => {
  async function drive() {
    const parts = await setup()
    const local = driveOf(parts.storage, 'acme', parts.live)
    return { ...parts, drive: place === 'over HTTP' ? overHttp(local).client : local }
  }

  it('shows the documents of its owner only', async () => {
    const { drive: acme } = await drive()
    expect((await acme.unfiled()).map(({ id }) => id)).toEqual(['plan'])
    expect(await codeOf(acme.versions('secret'))).toBe('not-found')
    expect(await codeOf(acme.content('secret'))).toBe('not-found')
    expect(await codeOf(acme.remove('secret'))).toBe('not-found')
  })

  it('makes folders, and moves and renames them', async () => {
    const { drive: acme } = await drive()
    const calls = await acme.newFolder('Appels à projet 会议')
    const year = await acme.newFolder('2026', calls.id)
    expect(calls).toMatchObject({ type: 'folder', name: 'Appels à projet 会议', parent: null })
    expect(await acme.list(calls.id)).toEqual([year])
    expect(await acme.move(year.id, null)).toMatchObject({ parent: null })
    expect((await acme.list()).map(({ name }) => name)).toEqual(['2026', 'Appels à projet 会议'])
    expect(await acme.rename(year.id, '2027')).toMatchObject({ name: '2027' })
    expect(await codeOf(acme.move(calls.id, calls.id))).toBe('loop')
    expect(await codeOf(acme.newFolder('  '))).toBe('bad-name')
  })

  it('puts a document into two folders, and takes it out of one', async () => {
    const { drive: acme } = await drive()
    const a = await acme.newFolder('A')
    const b = await acme.newFolder('B')
    await acme.addToFolder('plan', a.id)
    await acme.addToFolder('plan', b.id)
    expect((await acme.foldersOf('plan')).map(({ name }) => name)).toEqual(['A', 'B'])
    expect(await acme.unfiled()).toEqual([])
    expect(await acme.removeFromFolder('plan', a.id)).toMatchObject({ folders: [b.id] })
  })

  it('puts an entry into the trash, takes it out, and deletes it only from the trash', async () => {
    const { drive: acme } = await drive()
    expect(await codeOf(acme.purge('plan'))).toBe('not-in-trash')
    await acme.remove('plan')
    expect((await acme.trash()).map(({ id }) => id)).toEqual(['plan'])
    await acme.restore('plan')
    expect(await acme.trash()).toEqual([])
    await acme.remove('plan')
    await acme.purge('plan')
    expect(await acme.trash()).toEqual([])
    expect(await codeOf(acme.content('plan'))).toBe('not-found')
  })

  it('makes a live document, and saves a version of it from the live state', async () => {
    const { drive: acme, live, time } = await drive()
    const folder = await acme.newFolder('A')
    const made = await acme.newDocument('Ideas', 'board', folder.id)
    expect(made).toMatchObject({ name: 'Ideas', type: 'board', folders: [folder.id] })
    const open = await live.open(made.id)
    openDoc(open, 'board').set('n1', { id: 'n1', rank: 'V' })
    await live.start(made.id, open.encodeUpdate())
    time.now = 3_000
    expect(await acme.saveVersion(made.id)).toMatchObject({ name: 'Ideas', savedAt: 3_000 })
    const copy = memoryHandle()
    copy.applyUpdate(await acme.content(made.id))
    expect(openDoc(copy, 'board').get('n1')).toEqual({ id: 'n1', rank: 'V' })
  })

  it('keeps no live document when the entry cannot be made', async () => {
    const { drive: acme, live } = await drive()
    expect(await codeOf(acme.newDocument('Ideas', 'board', 'gone'))).toBe('not-found')
    expect(await codeOf(acme.newDocument(' ', 'board'))).toBe('bad-name')
    expect(live.states.size).toBe(0)
  })

  it('keeps the live document when the work fails after the entry is there', async () => {
    const { storage, live } = await setup()
    const failing: Storage = {
      ...storage,
      save: async (...args) => {
        await storage.save(...args)
        throw new Error('The connection went away.')
      },
    }
    const acme = driveOf(failing, 'acme', live)
    await expect(acme.newDocument('Ideas', 'board')).rejects.toThrow('The connection went away.')
    const [made] = (await acme.unfiled()).filter(({ name }) => name === 'Ideas')
    expect(live.states.has(made!.id)).toBe(true)
  })

  it('gives the first error when the cleanup fails too', async () => {
    const { storage, live } = await setup()
    const acme = driveOf(storage, 'acme', {
      ...live,
      delete: () => Promise.reject(new Error('The transaction is aborted.')),
    })
    expect(await codeOf(acme.newDocument(' ', 'board'))).toBe('bad-name')
  })

  it('saves no version of a document in the trash', async () => {
    const { drive: acme, live } = await drive()
    const made = await acme.newDocument('Ideas', 'board')
    await acme.remove(made.id)
    expect(await codeOf(acme.saveVersion(made.id))).toBe('not-found')
    expect(live.count()).toBe(0)
  })

  it('closes each handle that it opens, also after an error', async () => {
    const { drive: acme, live } = await drive()
    const made = await acme.newDocument('Ideas', 'board')
    await acme.saveVersion(made.id)
    await codeOf(acme.newDocument(' ', 'board'))
    live.states.delete(made.id)
    expect(await codeOf(acme.saveVersion(made.id))).toBe('no-kind')
    expect(live.count()).toBe(0)
  })

  it('makes no entry when it saves a version of a document that is not there', async () => {
    const { drive: acme, live } = await drive()
    const made = await acme.newDocument('Ideas', 'board')
    await acme.remove(made.id)
    await acme.purge(made.id)
    expect(live.states.size).toBe(0)
    expect(await codeOf(acme.saveVersion(made.id))).toBe('not-found')
    expect(await codeOf(acme.saveVersion('secret'))).toBe('not-found')
  })

  it('gives the bytes of the newest version, and of an old one', async () => {
    const { drive: acme, storage, board, time } = await drive()
    time.now = 2_000
    openDoc(board, 'board').set('c2', { id: 'c2', rank: 'W' })
    await storage.save('acme', board, { id: 'plan' })
    expect(await acme.versions('plan')).toEqual([1_000, 2_000])
    const cards = async (at?: number) => {
      const copy = memoryHandle()
      copy.applyUpdate(await acme.content('plan', at))
      return [...openDoc(copy, 'board').entries()].length
    }
    expect(await cards()).toBe(2)
    expect(await cards(1_000)).toBe(1)
    expect(await codeOf(acme.content('plan', 5))).toBe('not-found')
  })
})

describe('the handler', () => {
  it('asks the host for each request, and says if the request writes', async () => {
    const { storage } = await setup()
    const { calls, client } = overHttp(driveOf(storage, 'acme', memoryLive()))
    await client.unfiled()
    await client.content('plan')
    await client.rename('plan', 'New')
    await client.remove('plan')
    await client.restore('plan')
    expect(calls.map(({ method, write }) => [method, write])).toEqual([
      ['GET', false],
      ['GET', false],
      ['PATCH', true],
      ['DELETE', true],
      ['POST', true],
    ])
  })

  it('gives the answer of the host, and does nothing more', async () => {
    const { storage } = await setup()
    const no = () => Promise.resolve(new Response('{"errors":[]}', { status: 403 }))
    const { client, send } = overHttp(driveOf(storage, 'acme', memoryLive()), { drive: no })
    expect((await send('/entries/plan', { method: 'DELETE' })).status).toBe(403)
    expect(await codeOf(client.remove('plan'))).toBe('refused')
    expect(await storage.trash('acme')).toEqual([])
  })

  it('refuses a POST that is not JSON, because a page of another site can send it', async () => {
    const { storage } = await setup()
    await storage.remove('acme', 'plan')
    const { send } = overHttp(driveOf(storage, 'acme', memoryLive()))
    expect((await send('/entries/plan/restore', { method: 'POST' })).status).toBe(415)
    const form = { method: 'POST', body: '{"name":"x"}', headers: { 'content-type': 'text/plain' } }
    expect((await send('/folders', form)).status).toBe(415)
    expect((await storage.trash('acme')).length).toBe(1)
  })

  it.each([
    ['GET', '/nothing', undefined, 404],
    ['GET', '/entries?view=all', undefined, 400],
    ['GET', '/entries/plan/content?at=x', undefined, 400],
    ['PUT', '/entries/plan', undefined, 405],
    ['GET', '/entries/%2E%2E%2Fother/versions', undefined, 400],
    ['GET', '/entries/%E0%A4%A/versions', undefined, 404],
    ['POST', '/folders', '{', 400],
    ['POST', '/documents', '{"name":"A","type":"spaceship"}', 400],
    ['POST', '/documents', '{"name":"A","type":"board","folder":7}', 400],
    ['POST', '/entries/plan/versions', '{"bytes":"AAAA"}', 400],
    ['POST', '/folders', '{"name":"A","owner":"other"}', 400],
    ['PATCH', '/entries/plan', '{}', 400],
    ['PATCH', '/entries/plan', '{"name":7}', 400],
    ['POST', '/folders', JSON.stringify({ name: 'x'.repeat(20_000) }), 413],
  ])('answers %s %s with %#', async (method, path, body, status) => {
    const { storage } = await setup()
    const { send } = overHttp(driveOf(storage, 'acme', memoryLive()))
    const headers = { 'content-type': 'application/json' }
    expect((await send(path, { method, body, headers })).status).toBe(status)
  })

  it('gives the bytes as a file that a browser never runs', async () => {
    const { storage } = await setup()
    const { send } = overHttp(driveOf(storage, 'acme', memoryLive()))
    const { headers } = await send('/entries/plan/content')
    expect(headers.get('content-type')).toBe('application/octet-stream')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('cache-control')).toBe('no-store')
    expect(headers.get('content-disposition')).toBe('attachment')
  })

  it('gives an error of the storage to the host, and no reason to the client', async () => {
    const { storage } = await setup()
    const errors: unknown[] = []
    const broken: Drive = {
      ...driveOf(storage, 'acme', memoryLive()),
      unfiled: () => Promise.reject(new Error('password=1')),
    }
    const { send } = overHttp(broken, { onError: error => errors.push(error) })
    const answer = await send('/entries?view=unfiled')
    expect(answer.status).toBe(500)
    expect(await answer.text()).not.toContain('password')
    expect(errors).toHaveLength(1)
  })
})

describe('the client', () => {
  const answers = (body: unknown, status = 200) =>
    createDriveClient({
      baseUrl: BASE,
      fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })),
    })

  it('refuses an answer with a wrong shape', async () => {
    expect(await codeOf(answers({ entries: [{ id: 'a' }] }).list())).toBe('bad-response')
    expect(await codeOf(answers({}).versions('a'))).toBe('bad-response')
    expect(await codeOf(answers('x', 502).list())).toBe('refused')
  })

  it('leaves out an entry of a kind that it does not know', async () => {
    const folder = { id: 'a', name: 'A', type: 'folder', parent: null }
    const later = { id: 'b', name: 'B', type: 'hologram', folders: [] }
    expect(await answers({ entries: [folder, later] }).trash()).toEqual([folder])
  })

  it('says when the server does not answer', async () => {
    const client = createDriveClient({ baseUrl: BASE, fetch: () => Promise.reject(new Error()) })
    expect(await codeOf(client.list())).toBe('network')
  })
})
