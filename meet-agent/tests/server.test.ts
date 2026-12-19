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
