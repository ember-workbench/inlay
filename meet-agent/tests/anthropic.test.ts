import assert from 'node:assert/strict'
import { test } from 'node:test'
import type Anthropic from '@anthropic-ai/sdk'
import { anthropicModel } from '../src/anthropic.ts'

/** A client that keeps the parameters of each call, and answers with no content. */
function fakeClient() {
  const calls: Record<string, unknown>[] = []
  const client = {
    beta: {
      messages: {
        stream: (params: Record<string, unknown>) => {
          calls.push(structuredClone(params))
          return {
            on: () => undefined,
            finalMessage: () =>
              Promise.resolve({
                content: [],
                stop_reason: 'end_turn',
                usage: {
                  input_tokens: 1,
                  output_tokens: 1,
                  cache_creation_input_tokens: 10,
                  cache_read_input_tokens: 100,
                },
              }),
          }
        },
      },
    },
  } as unknown as Anthropic
  return { client, calls }
}

test('the tools and the system prompt are cached for each turn of each host', async () => {
  const { client, calls } = fakeClient()
  const request = {
    system: 'The prompt.',
    tools: [],
    messages: [
      { role: 'user' as const, content: 'Standup tomorrow' },
      { role: 'assistant' as const, content: 'Set.' },
      { role: 'user' as const, content: [{ type: 'text' as const, text: 'At ten' }] },
    ],
  }
  await anthropicModel({ client }).call(request, () => undefined, new AbortController().signal)
  assert.deepEqual(calls[0]?.['system'], [
    { type: 'text', text: 'The prompt.', cache_control: { type: 'ephemeral' } },
  ])
  // The last block of the conversation: the next call of the turn reads all of it from the cache.
  const messages = calls[0]?.['messages'] as { content: unknown }[]
  assert.deepEqual(messages.at(-1)?.content, [
    { type: 'text', text: 'At ten', cache_control: { type: 'ephemeral' } },
  ])
  assert.equal(messages[0]?.content, 'Standup tomorrow')
  // The request of the loop does not change: the next call adds its own marker.
  assert.deepEqual(request.messages[2]?.content, [{ type: 'text', text: 'At ten' }])
})

test('a last message of plain text gets its marker on a text block', async () => {
  const { client, calls } = fakeClient()
  await anthropicModel({ client }).call(
    { system: 'S', tools: [], messages: [{ role: 'user', content: 'Hi' }] },
    () => undefined,
    new AbortController().signal,
  )
  const messages = calls[0]?.['messages'] as { content: unknown }[]
  assert.deepEqual(messages[0]?.content, [
    { type: 'text', text: 'Hi', cache_control: { type: 'ephemeral' } },
  ])
})

test('the input of a call has the tokens from the cache too, so the daily budget counts them', async () => {
  const { client } = fakeClient()
  const reply = await anthropicModel({ client }).call(
    { system: 'S', tools: [], messages: [{ role: 'user', content: 'Hi' }] },
    () => undefined,
    new AbortController().signal,
  )
  assert.deepEqual(reply.usage, { input_tokens: 111, output_tokens: 1 })
})
