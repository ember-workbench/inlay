// The real model: the Claude Messages API, streamed (ADR 0011).
import Anthropic from '@anthropic-ai/sdk'
import type { Model } from './agent.ts'

export interface AnthropicModelOptions {
  /** Default `claude-opus-5-5`. */
  model?: string
  /** Default `medium`. */
  effort?: 'low' | 'medium' | 'high'
  client?: Anthropic
}

export const DEFAULT_MODEL = 'claude-opus-5-5'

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
          system: request.system,
          tools: request.tools,
          messages: request.messages,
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
          input_tokens: message.usage.input_tokens,
          output_tokens: message.usage.output_tokens,
        },
      }
    },
  }
}
