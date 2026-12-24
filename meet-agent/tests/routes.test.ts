// The routes, the limits and the ends of a turn of the agent server.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { emptyAgentDraft } from '@inlay-ts/core'
import type { AgentTurn } from '@inlay-ts/core'
import type { Model } from '../src/agent.ts'
import { createAgentServer } from '../src/server.ts'
import type { AgentServerOptions, TurnSummary } from '../src/server.ts'

const SITE = 'http://localhost:4200'
const TURN: AgentTurn = {
  messages: [{ role: 'host', text: 'Standup' }],
  images: [],
  draft: emptyAgentDraft(),
  today: '2026-12-19',
  zone: 'America/New_York',
  library: [],
}

/** A model that answers at once, with 50 tokens. */
const quick: Model = {
  call: async (_, onText) => {
    onText('Hi.')
    return { content: [], stop_reason: 'end_turn', usage: { input_tokens: 40, output_tokens: 10 } }
  },
}
/** A model that waits until its turn stops. `started` is resolved at its call. */
function waiting() {
  let begin: () => void = () => undefined
  const started = new Promise<void>(resolve => (begin = resolve))
  const signals: AbortSignal[] = []
  const model: Model = {
    call: (_request, _onText, signal) =>
      new Promise((_, reject) => {
        signals.push(signal)
        signal.addEventListener('abort', () => reject(new Error('stopped')))
        begin()
      }),
  }
  return { model, started, signals }
}

async function serve(
  options: Partial<AgentServerOptions>,
  check: (at: {
    url: string
    port: number
    server: ReturnType<typeof createAgentServer>
  }) => Promise<void>,
) {
  const server = createAgentServer({
    model: quick,
    inspector: { inspect: () => Promise.reject(new Error('none')) },
    forwarded: false,
    ...options,
  })
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  try {
    await check({ url: `http://localhost:${port}`, port, server })
  } finally {
    await server.close()
  }
}
const ask = (url: string, method = 'POST', body: unknown = TURN, headers = {}) =>
  fetch(url, {
    method,
    headers: { origin: SITE, ...headers },
    ...(method === 'POST' ? { body: JSON.stringify(body) } : {}),
  })
const events = async (response: Response) =>
  (await response.text())
    .trim()
    .split('\n')
    .map(line => JSON.parse(line) as { type: string; message?: string; fallback?: boolean })

test('a path or a method that the server does not have is refused', () =>
  serve({}, async ({ url }) => {
    const refused = async (path: string, method: string) => {
      const response = await ask(`${url}${path}`, method)
      return [response.status, response.headers.get('allow')]
    }
    assert.deepEqual(await refused('/', 'GET'), [404, null])
    assert.deepEqual(await refused('/turns', 'POST'), [404, null])
    assert.deepEqual(await refused('/turn', 'GET'), [405, 'POST, OPTIONS'])
    assert.deepEqual(await refused('/unfurl?url=x', 'POST'), [405, 'GET'])
    assert.equal((await ask(`${url}/turn?x=1`)).status, 200)
    assert.equal((await fetch(`${url}/turn`, { method: 'POST' })).status, 403)
  }))

test('a turn that is not JSON, or not a turn, gets 400 with the reason', () =>
  serve({}, async ({ url }) => {
    const refused = async (body: string) => {
      const response = await fetch(`${url}/turn`, {
        method: 'POST',
        headers: { origin: SITE },
        body,
      })
      return [response.status, (await events(response))[0]?.message]
    }
    assert.deepEqual(await refused('{'), [400, 'The turn is not JSON.'])
    const [status, message] = await refused('{}')
    assert.equal(status, 400)
    assert.notEqual(message, 'The turn is not JSON.')
  }))

test('a turn over 28 MB gets 413', () =>
  serve(
    {},
    ({ port }) =>
      new Promise<void>((resolve, reject) => {
        let status = 0
        const req = request({ port, path: '/turn', method: 'POST', headers: { origin: SITE } })
        req.on('response', response => {
          status = response.statusCode ?? 0
          response.resume()
        })
        // The server stops the read, so the rest of the body can fail.
        req.on('error', () => undefined)
        req.on('close', () => {
          try {
            assert.ok(status === 413 || status === 0, String(status))
            resolve()
          } catch (error) {
            reject(error as Error)
          }
        })
        req.end(Buffer.alloc(28 * 1024 * 1024 + 1, 'a'))
      }),
  ))

test('a turn that takes too long stops, with the reason, and the page falls back', async () => {
  const { model, signals } = waiting()
  const errors: unknown[] = []
  const summaries: TurnSummary[] = []
  const options = {
    model,
    turnMs: 20,
    onError: (error: unknown) => errors.push(error),
    onTurn: (summary: TurnSummary) => summaries.push(summary),
  }
  await serve(options, async ({ url }) => {
    assert.deepEqual(await events(await ask(`${url}/turn`)), [
      { type: 'error', message: 'The agent took too long.', fallback: true },
    ])
    assert.equal(signals[0]?.aborted, true)
    assert.equal(errors.length, 1)
    assert.deepEqual(summaries, [{ tools: [], tokens: 0, end: 'error' }])
  })
})

test('a page that goes away stops its turn', async () => {
  const { model, started, signals } = waiting()
  let end: (summary: TurnSummary) => void = () => undefined
  const ended = new Promise<TurnSummary>(resolve => (end = resolve))
  await serve({ model, onTurn: summary => end(summary) }, async ({ url }) => {
    const page = new AbortController()
    const response = fetch(`${url}/turn`, {
      method: 'POST',
      headers: { origin: SITE },
      body: JSON.stringify(TURN),
      signal: page.signal,
    }).then(answer => answer.text())
    response.catch(() => undefined)
    await started
    page.abort()
    assert.equal((await ended).end, 'error')
    assert.equal(signals[0]?.aborted, true)
  })
})

test('a turn that ends does not stop its signal later, and the close stops an open turn', async () => {
  const signals: AbortSignal[] = []
  const model: Model = {
    call: (request, onText, signal) => (signals.push(signal), quick.call(request, onText, signal)),
  }
  await serve({ model }, async ({ url }) => {
    await events(await ask(`${url}/turn`))
    await new Promise(resolve => setTimeout(resolve, 20))
    assert.equal(signals[0]?.aborted, false)
  })
  const open = waiting()
  await serve({ model: open.model }, async ({ url, server }) => {
    const response = ask(`${url}/turn`).then(events)
    await open.started
    const closed = server.close()
    assert.equal((await response)[0]?.message, 'The agent took too long.')
    await closed
    server.http.listen(0)
    await once(server.http, 'listening')
  })
})

test('the limits have their defaults: 20 turns, and 2 million tokens each day', async () => {
  let now = Date.UTC(2026, 11, 19, 12)
  const model: Model = {
    call: async (_, onText) => {
      onText('Hi.')
      return {
        content: [],
        stop_reason: 'end_turn',
        usage: { input_tokens: 99_999, output_tokens: 1 },
      }
    },
  }
  await serve({ model, now: () => now }, async ({ url }) => {
    const statuses: number[] = []
    for (let index = 0; index < 21; index++) {
      const response = await ask(`${url}/turn`)
      statuses.push(response.status)
      await response.text()
    }
    // The day has 20 turns of 100,000 tokens.
    assert.deepEqual(statuses, [...Array<number>(20).fill(200), 503])
    now += 12 * 60 * 60 * 1000
    assert.equal((await ask(`${url}/turn`)).status, 200)
  })
  now = 0
  await serve({ now: () => now }, async ({ url }) => {
    for (let index = 0; index < 20; index++) await (await ask(`${url}/turn`)).text()
    assert.equal((await ask(`${url}/turn`)).status, 429)
    now = 10 * 60 * 1000 - 1
    assert.equal((await ask(`${url}/turn`)).status, 429)
    now += 1
    assert.equal((await ask(`${url}/turn`)).status, 200)
  })
})

test('behind the proxy, the last address of X-Forwarded-For has the limit', () =>
  serve({ forwarded: true, turns: 1 }, async ({ url }) => {
    const from = async (address: string) =>
      (await ask(`${url}/turn`, 'POST', TURN, { 'x-forwarded-for': address })).status
    assert.equal(await from('9.9.9.9, 1.1.1.1'), 200)
    assert.equal(await from('8.8.8.8, 1.1.1.1'), 429)
    assert.equal(await from('1.1.1.1, 2.2.2.2'), 200)
    assert.equal(await from(''), 200)
    assert.equal(await from(''), 429)
  }))

test('/unfurl says how long the page can keep the answer', () => {
  const fetcher = async (url: URL) => (url.pathname === '/a' ? '<title>A</title>' : '')
  return serve({ fetcher }, async ({ url }) => {
    const answer = async (address: string) => {
      const response = await ask(`${url}/unfurl?url=${encodeURIComponent(address)}`, 'GET')
      return [response.status, response.headers.get('cache-control'), await response.json()]
    }
    const [status, cache, preview] = await answer('https://a.test/a')
    assert.deepEqual([status, cache], [200, 'private, max-age=3600'])
    assert.equal((preview as { title: string }).title, 'A')
    assert.deepEqual(await answer('https://a.test/b'), [
      404,
      'no-store',
      { error: 'The page has no preview.' },
    ])
    assert.deepEqual(await answer('ftp://a.test/'), [
      400,
      'no-store',
      { error: 'The address is not a public web address.' },
    ])
    assert.equal((await ask(`${url}/unfurl`, 'GET')).status, 400)
  })
})

test('/unfurl has 60 new links for each address in a window, and keeps 500 previews', async () => {
  const fetched: string[] = []
  const fetcher = async (url: URL) => (fetched.push(url.pathname), '<title>A</title>')
  const get = async (url: string, index: number) =>
    (await ask(`${url}/unfurl?url=${encodeURIComponent(`https://a.test/${index}`)}`, 'GET')).status
  await serve({ fetcher }, async ({ url }) => {
    for (let index = 0; index < 60; index++) assert.equal(await get(url, index), 200)
    assert.equal(await get(url, 60), 429)
    assert.equal(await get(url, 0), 200)
  })
  fetched.length = 0
  await serve({ fetcher, previews: 1000 }, async ({ url }) => {
    for (let index = 0; index < 500; index++) await get(url, index)
    await get(url, 0)
    assert.equal(fetched.length, 500)
    await get(url, 500)
    await get(url, 1)
    assert.equal(fetched.length, 501)
    await get(url, 0)
    assert.equal(fetched.length, 502)
  })
})

test('a link that does not load in time has no preview, and the close stops a load', async () => {
  const signals: AbortSignal[] = []
  let begin: () => void = () => undefined
  const started = new Promise<void>(resolve => (begin = resolve))
  const fetcher = (_: URL, signal: AbortSignal) =>
    new Promise<string>((_resolve, reject) => {
      signals.push(signal)
      signal.addEventListener('abort', () => reject(new Error('stopped')))
      begin()
    })
  await serve({ fetcher }, async ({ url, server }) => {
    const status = ask(`${url}/unfurl?url=https%3A%2F%2Fa.test%2F`, 'GET').then(r => r.status)
    await started
    const closed = server.close()
    assert.equal(await status, 404)
    assert.equal(signals[0]?.aborted, true)
    await closed
    server.http.listen(0)
    await once(server.http, 'listening')
  })
})
