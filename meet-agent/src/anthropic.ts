// The real model: the Claude Messages API, streamed (ADR 0011).
import Anthropic from '@anthropic-ai/sdk'
import type {
  BetaContentBlockParam,
  BetaMessageParam,
} from '@anthropic-ai/sdk/resources/beta/messages/messages'
import type { Model } from './agent.ts'

const CACHE = { type: 'ephemeral' } as const

/**
 * The conversation with a cache marker on its last block. The next call of the turn (after a
 * tool) then reads all of the conversation from the cache. The messages of the loop do not change.
 */
function cachedMessages(messages: BetaMessageParam[]): BetaMessageParam[] {
  const last = messages.at(-1)
  // The loop ends each request with a message of the host or with the results of the tools.
  if (last?.role !== 'user') return messages
  const content: BetaContentBlockParam[] =
    typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : [...last.content]
  const block = content.at(-1)
  if (block)
    content[content.length - 1] = { ...block, cache_control: CACHE } as BetaContentBlockParam
  return [...messages.slice(0, -1), { ...last, content }]
}

export interface AnthropicModelOptions {
  /** Default `claude-haiku-5-5`. */
  model?: string
  /** Default `medium`. */
  effort?: 'low' | 'medium' | 'high'
  client?: Anthropic
}

// Haiku 5.5: the same meetings as Opus 5.5 in the timed setup turns, sooner, at about 1/35 of the cost.
export const DEFAULT_MODEL = 'claude-haiku-5-5'

export function anthropicModel(options: AnthropicModelOptions = {}): Model {
  const client = options.client ?? new Anthropic()
  const model = options.model ?? DEFAULT_MODEL
  // A declined request runs again on the fallback model that the API chooses. Haiku has none.
  const fallback = !model.startsWith('claude-haiku')
  return {
    async call(request, onText, signal) {
      const stream = client.beta.messages.stream(
        {
          model,
          max_tokens: 8000,
          thinking: { type: 'adaptive' },
          output_config: { effort: options.effort ?? 'medium' },
          // The tools and the system prompt are the same for each turn of each host: the marker on
          // the system prompt caches both of them.
          system: [{ type: 'text', text: request.system, cache_control: CACHE }],
          tools: request.tools,
          messages: cachedMessages(request.messages),
          ...(fallback
            ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
            : {}),
        },
        { signal },
      )
      stream.on('text', onText)
      const message = await stream.finalMessage()
      return {
        content: message.content,
        stop_reason: message.stop_reason,
        usage: {
          // The tokens from the cache and into it count too: the daily budget is of all input.
          input_tokens:
            message.usage.input_tokens +
            (message.usage.cache_creation_input_tokens ?? 0) +
            (message.usage.cache_read_input_tokens ?? 0),
          output_tokens: message.usage.output_tokens,
        },
      }
    },
  }
}
