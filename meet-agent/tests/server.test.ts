import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { emptyAgentDraft, parseAgentEvent } from '@inlay-ts/core'
import type { AgentEvent, AgentTurn } from '@inlay-ts/core'
import type { BetaContentBlock } from '@anthropic-ai/sdk/resources/beta/messages/messages'
import { createAgentServer } from '../src/server.ts'
import type { AgentServerOptions } from '../src/server.ts'
import type { Model } from '../src/agent.ts'

const SITE = 'http://localhost:4200'

const TURN: AgentTurn = {
  messages: [{ role: 'host', text: 'Standup tomorrow at 9:30' }],
  images: [],
  draft: emptyAgentDraft(),
  today: '2026-12-19',
  zone: 'America/New_York',
  library: [],
}

/** A model that sets the name, then replies. Each call uses 50 tokens. */
const model: Model = {
  async call(request, onText) {
    const answered = request.messages.length > 1
    if (answered) onText('Standup is set.')
    const content = answered
      ? [{ type: 'text', text: 'Standup is set.', citations: null }]
      : [
          {
            type: 'tool_use',
            id: 'tool_1',
            name: 'update_meeting',
            input: { name: 'Standup', date: null, start: null, minutes: null, zone: null },
            caller: { type: 'direct' },
          },
        ]
    return {
      content: content as unknown as BetaContentBlock[],
      stop_reason: answered ? 'end_turn' : 'tool_use',
      usage: { input_tokens: 40, output_tokens: 10 },
    }
  },
}

async function served(options: Partial<AgentServerOptions> = {}) {
  const server = createAgentServer({
    model,
    inspector: { inspect: () => Promise.reject(new Error('none')) },
    forwarded: false,
    ...options,
  })
  server.http.listen(0)
  await once(server.http, 'listening')
  const { port } = server.http.address() as AddressInfo
  const url = `http://localhost:${port}`
  const post = async (body: unknown, origin: string | null = SITE) => {
    const response = await fetch(`${url}/turn`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
    const text = await response.text()
    const events: AgentEvent[] = text
      .split('\n')
      .filter(line => line !== '')
      .map(line => parseAgentEvent(JSON.parse(line)))
    return { response, events }
  }
  return { server, url, post }
}

test('a turn streams the changes and the reply as JSON lines', async () => {
  const { server, post } = await served()
  try {
    const { response, events } = await post(TURN)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'application/x-ndjson')
    assert.equal(response.headers.get('access-control-allow-origin'), SITE)
    assert.deepEqual(events, [
      { type: 'op', op: { op: 'meeting', name: 'Standup' } },
      { type: 'text', text: 'Standup is set.' },
      { type: 'done' },
    ])
  } finally {
    await server.close()
  }
})

test('the preflight of a page of the demo is allowed, and another page is refused', async () => {
  const { server, url, post } = await served()
  try {
    const preflight = await fetch(`${url}/turn`, { method: 'OPTIONS', headers: { origin: SITE } })
    assert.equal(preflight.status, 204)
    assert.equal(preflight.headers.get('access-control-allow-headers'), 'content-type')
    assert.equal((await post(TURN, 'https://evil.example')).response.status, 403)
    assert.equal((await post(TURN, null)).response.status, 403)
  } finally {
    await server.close()
  }
})

test('a turn that does not fit is refused with a reason, and no fallback', async () => {
  const { server, post } = await served()
  try {
    const bad = await post({ ...TURN, messages: [{ role: 'agent', text: 'Hi' }] })
    assert.equal(bad.response.status, 400)
    assert.deepEqual(bad.events, [
      {
        type: 'error',
        message: 'The last message of the conversation is not from the host.',
        fallback: false,
      },
    ])
    assert.equal((await post('{')).response.status, 400)
  } finally {
    await server.close()
  }
})

test('past the turns of an address, the page falls back', async () => {
  const { server, post } = await served({ turns: 2 })
  try {
    assert.equal((await post(TURN)).response.status, 200)
    assert.equal((await post(TURN)).response.status, 200)
    const third = await post(TURN)
    assert.equal(third.response.status, 429)
    assert.equal(third.events[0]!.type === 'error' && third.events[0]!.fallback, true)
  } finally {
    await server.close()
  }
})

test('past the daily budget of tokens, the page falls back until the next day', async () => {
  let now = Date.UTC(2026, 11, 19, 12)
  // One turn uses 100 tokens.
  const { server, post } = await served({ dailyTokens: 150, now: () => now })
  try {
    assert.equal((await post(TURN)).response.status, 200)
    assert.equal((await post(TURN)).response.status, 200)
    const third = await post(TURN)
    assert.equal(third.response.status, 503)
    assert.match(third.events[0]!.type === 'error' ? third.events[0]!.message : '', /budget/)
    now += 24 * 60 * 60 * 1000
    assert.equal((await post(TURN)).response.status, 200)
  } finally {
    await server.close()
  }
})

test('a failure of the model ends the stream with an error that falls back', async () => {
  const failures: unknown[] = []
  const { server, post } = await served({
    model: { call: () => Promise.reject(new Error('overloaded')) },
    onError: error => failures.push(error),
  })
  try {
    const { response, events } = await post(TURN)
    assert.equal(response.status, 200)
    assert.deepEqual(events, [
      { type: 'error', message: 'The agent is not available now.', fallback: true },
    ])
    assert.equal(failures.length, 1)
  } finally {
    await server.close()
  }
})

test('the health check answers', async () => {
  const { server, url } = await served()
  try {
    assert.equal(await (await fetch(`${url}/health`)).text(), 'ok')
  } finally {
    await server.close()
  }
})

test('a page cannot pass the limit of an address with an X-Forwarded-For of its own', async () => {
  const { server, url } = await served({ turns: 2, forwarded: true })
  const post = (spoof: string) =>
    fetch(`${url}/turn`, {
      method: 'POST',
      // The proxy of the host adds the real address at the end.
      headers: {
        'content-type': 'application/json',
        origin: SITE,
        'x-forwarded-for': `${spoof}, 203.0.113.7`,
      },
      body: JSON.stringify(TURN),
    }).then(async response => (await response.text(), response.status))
  try {
    assert.deepEqual(
      [await post('1.1.1.1'), await post('2.2.2.2'), await post('3.3.3.3')],
      [200, 200, 429],
    )
  } finally {
    await server.close()
  }
})

test('the tokens of a turn that fails count in the daily budget', async () => {
  let calls = 0
  /** Uses 50 tokens, then fails on the next call of the turn. */
  const failing: Model = {
    async call(request) {
      calls += 1
      if (request.messages.length > 1) throw new Error('The API failed.')
      return model.call(request, () => undefined, new AbortController().signal)
    },
  }
  const { server, post } = await served({ model: failing, dailyTokens: 40 })
  try {
    const first = await post(TURN)
    assert.equal(first.events.at(-1)?.type, 'error')
    const second = await post(TURN)
    assert.equal(second.response.status, 503)
    assert.equal(calls, 2)
  } finally {
    await server.close()
  }
})

test('each turn gives a summary for the log: the tools, the tokens and the end, with no text', async () => {
  const summaries: unknown[] = []
  const { server, post } = await served({ onTurn: summary => summaries.push(summary) })
  try {
    await post(TURN)
    assert.deepEqual(summaries, [{ tools: ['update_meeting'], tokens: 100, end: 'done' }])
  } finally {
    await server.close()
  }
})

const PREVIEW_PAGE =
  '<title>Jig</title><meta property="og:description" content="Stories for Ember components.">'

test('/unfurl gives the preview of a link as JSON, one fetch for each address', async () => {
  let fetches = 0
  const { server, url } = await served({
    fetcher: () => {
      fetches++
      return Promise.resolve(PREVIEW_PAGE)
    },
  })
  try {
    const address = `${url}/unfurl?url=${encodeURIComponent('https://ember-workbench.dev/jig/')}`
    const response = await fetch(address, { headers: { origin: SITE } })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('access-control-allow-origin'), SITE)
    assert.deepEqual(await response.json(), {
      url: 'https://ember-workbench.dev/jig/',
      title: 'Jig',
      description: 'Stories for Ember components.',
      image: null,
      site: 'ember-workbench.dev',
    })
    assert.equal((await fetch(address, { headers: { origin: SITE } })).status, 200)
    assert.equal(fetches, 1)
  } finally {
    await server.close()
  }
})

test('/unfurl refuses another page, a private address and a page with no title', async () => {
  const { server, url } = await served({ fetcher: () => Promise.resolve('<p>No title</p>') })
  try {
    const get = (link: string, origin = SITE) =>
      fetch(`${url}/unfurl?url=${encodeURIComponent(link)}`, { headers: { origin } })
    assert.equal((await get('https://a.dev/', 'https://evil.example')).status, 403)
    assert.equal((await get('http://127.0.0.1/admin')).status, 400)
    assert.equal((await get('https://a.dev/')).status, 404)
    assert.equal((await fetch(`${url}/unfurl`, { headers: { origin: SITE } })).status, 400)
  } finally {
    await server.close()
  }
})

test('/unfurl has a limit for each address of a client', async () => {
  const { server, url } = await served({
    fetcher: () => Promise.resolve(PREVIEW_PAGE),
    previews: 2,
  })
  try {
    const get = (link: string) =>
      fetch(`${url}/unfurl?url=${encodeURIComponent(link)}`, { headers: { origin: SITE } })
    assert.equal((await get('https://a.dev/1')).status, 200)
    assert.equal((await get('https://a.dev/2')).status, 200)
    assert.equal((await get('https://a.dev/3')).status, 429)
  } finally {
    await server.close()
  }
})
