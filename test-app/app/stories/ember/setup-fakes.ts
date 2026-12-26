// The setup page of the stories and the tests: the draft after the four typed answers of the
// design, with the scripted agent, and a fake setup agent server. No model and no network.
import { parseAgentTurn } from '@inlay-ts/core'
import type { AgentEvent, AgentTurn } from '@inlay-ts/core'
import { DESIGN_ANSWERS, SAMPLE_DROPS, ScriptedSetupAgent, SetupDraft } from '@inlay-ts/ember'
import type { LibraryDocument } from '@inlay-ts/ember'

/** The Inlay documents that the sample meeting can link. */
export const SETUP_LIBRARY: readonly LibraryDocument[] = [
  { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
]

/**
 * A new draft and agent, with the answers of the design, and the sample drop `sample`. The
 * scripted agent fills the draft before its promise settles, so the draft is full at once.
 */
export function designSetup(sample: string | undefined): {
  draft: SetupDraft
  agent: ScriptedSetupAgent
} {
  const draft = new SetupDraft({ zone: 'America/New_York' })
  const agent = new ScriptedSetupAgent({ library: SETUP_LIBRARY, today: '2026-12-17' })
  for (const answer of DESIGN_ANSWERS) void agent.answer(answer, draft)
  const drop = SAMPLE_DROPS.find(entry => entry.id === sample)
  if (drop) void agent.drop(drop.colours, draft, drop.livery)
  return { draft, agent }
}

/** One turn of the fake agent server: the events, or `fail` for a network failure. */
export type FakeReply = AgentEvent[] | 'fail'

/**
 * A fetch that stands for the setup agent server (ADR 0011). `reply` gives the events of each
 * turn. The first event comes at once; the others come when `hold` settles. A function `hold`
 * gives a new wait for each turn, as a slow model does.
 */
export function fakeAgentServer(
  reply: (turn: AgentTurn) => FakeReply,
  hold: Promise<void> | (() => Promise<void>) = Promise.resolve(),
): { fetch: typeof globalThis.fetch; turns: AgentTurn[] } {
  const turns: AgentTurn[] = []
  const fetch = (_url: string | URL | Request, init?: RequestInit) => {
    const turn = parseAgentTurn(JSON.parse(String(init?.body)))
    turns.push(turn)
    const events = reply(turn)
    if (events === 'fail') return Promise.reject(new TypeError('Failed to fetch'))
    const line = (event: AgentEvent) => new TextEncoder().encode(`${JSON.stringify(event)}\n`)
    const signal = init?.signal ?? undefined
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        // "Stop" ends the stream, as a real fetch does.
        signal?.addEventListener('abort', () => controller.error(signal.reason))
        const [first, ...rest] = events
        if (first) controller.enqueue(line(first))
        await (typeof hold === 'function' ? hold() : hold)
        if (signal?.aborted) return
        for (const event of rest) controller.enqueue(line(event))
        controller.close()
      },
    })
    return Promise.resolve(
      new Response(body, { headers: { 'content-type': 'application/x-ndjson' } }),
    )
  }
  return { fetch, turns }
}

/**
 * The replies of the fake server of the story: a site address gives the livery of the site, and
 * another message gives the meeting of the design.
 */
/** A wait of `ms` milliseconds, for a slow fake agent in a story. */
export function pause(ms: number): () => Promise<void> {
  return () => new Promise(resolve => setTimeout(resolve, ms))
}

export function demoAgentReply(turn: AgentTurn): FakeReply {
  const text = turn.messages.at(-1)?.text ?? ''
  if (/throughline/i.test(text))
    return [
      { type: 'status', text: 'Reading www.throughline.run' },
      { type: 'op', op: { op: 'livery', brand: 'Throughline', colours: ['#1e40af', '#f8fafc'] } },
      {
        type: 'text',
        text: 'I used the blue of the Throughline site as the accent, on a light background.',
      },
      { type: 'done' },
    ]
  return [
    {
      type: 'op',
      op: { op: 'meeting', name: 'Q1 planning', date: '2027-01-14', start: '17:00', minutes: 45 },
    },
    {
      type: 'op',
      op: {
        op: 'agenda',
        mode: 'replace',
        items: [
          { title: 'Review of Q4 numbers', minutes: 15 },
          { title: 'Hiring plan', minutes: 15 },
          { title: 'Next steps', minutes: 15 },
        ],
      },
    },
    { type: 'text', text: 'Q1 planning is on Thursday 14 January at 5 PM for 45 minutes. ' },
    { type: 'text', text: 'Do you want brand colours? Give the address of your site.' },
    { type: 'done' },
  ]
}
