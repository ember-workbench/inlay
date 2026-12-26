import { describe, expect, it } from 'vitest'
import { parseAgentTurn } from '@inlay-ts/core'
import type { AgentEvent, AgentTurn } from '@inlay-ts/core'
import {
  agentDraftOf,
  applyAgentOp,
  mainColours,
  REMOTE_INTRO,
  RemoteSetupAgent,
} from '../src/remote-setup-agent.ts'
import { ScriptedSetupAgent, SetupDraft } from '../src/setup.ts'

const LIBRARY = [{ doc: 'sheet-q4', kind: 'sheet' as const, title: 'Q4 numbers' }]

/** A fetch that answers each turn with `events`, in pieces of 7 characters. */
function fakeFetch(...turns: (AgentEvent[] | 'fail')[]) {
  const bodies: AgentTurn[] = []
  const urls: string[] = []
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    urls.push(String(url))
    bodies.push(parseAgentTurn(JSON.parse(String(init?.body))))
    const events = turns.shift()
    if (!events || events === 'fail') throw new TypeError('Failed to fetch')
    const text = events.map(event => `${JSON.stringify(event)}\n`).join('')
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < text.length; at += 7)
          controller.enqueue(new TextEncoder().encode(text.slice(at, at + 7)))
        controller.close()
      },
    })
    return new Response(stream, { headers: { 'content-type': 'application/x-ndjson' } })
  }
  return { fetch: fetch as typeof globalThis.fetch, bodies, urls }
}

const agent = (fetch: typeof globalThis.fetch) =>
  new RemoteSetupAgent({
    url: 'https://agent.example/',
    library: LIBRARY,
    today: '2026-12-19',
    zone: 'America/Chicago',
    fetch,
    fallback: new ScriptedSetupAgent({ library: LIBRARY, today: '2026-12-19' }),
  })

describe('SetupDraft.missing', () => {
  it('names the fields that the room still needs', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    expect(draft.missing).toEqual(['name', 'time', 'agenda'])
    draft.setName('Standup')
    draft.setDate('2026-12-20')
    expect(draft.missing).toEqual(['time', 'agenda'])
    draft.setStart('09:30')
    draft.addAgendaItem('Updates', 10)
    expect(draft.missing).toEqual([])
  })
})

describe('applyAgentOp', () => {
  it('writes each change through the functions of the form', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    applyAgentOp(
      draft,
      { op: 'meeting', name: 'Q1 planning', start: '17:00', minutes: 45 },
      LIBRARY,
    )
    applyAgentOp(
      draft,
      {
        op: 'agenda',
        mode: 'replace',
        items: [
          { title: 'Goals', minutes: 20 },
          { title: 'Pm', minutes: 5 },
        ],
      },
      LIBRARY,
    )
    applyAgentOp(draft, { op: 'remove_agenda_item', title: 'pm' }, LIBRARY)
    applyAgentOp(
      draft,
      { op: 'agenda', mode: 'append', items: [{ title: 'Owners', minutes: 10 }] },
      LIBRARY,
    )
    applyAgentOp(
      draft,
      { op: 'add_document', kind: 'sheet', title: 'Q4 numbers', doc: 'sheet-q4' },
      LIBRARY,
    )
    applyAgentOp(draft, { op: 'add_document', kind: 'board', title: 'Risks' }, LIBRARY)
    applyAgentOp(draft, { op: 'remove_document', title: 'RISKS' }, LIBRARY)
    applyAgentOp(
      draft,
      { op: 'livery', brand: 'Throughline', colours: ['#1e40af', '#f8fafc'] },
      LIBRARY,
    )

    expect(draft.name).toBe('Q1 planning')
    expect(draft.start).toBe('17:00')
    expect(draft.minutes).toBe(45)
    expect(draft.agenda.map(item => [item.title, item.minutes])).toEqual([
      ['Goals', 20],
      ['Owners', 10],
    ])
    expect(draft.documents.map(doc => [doc.title, doc.source])).toEqual([['Q4 numbers', 'linked']])
    expect(draft.livery.brand).toBe('Throughline')
    expect(draft.livery.accent).toBe('#1e40af')
    expect(draft.livery.background).toBe('#f8fafc')
  })

  it('changes only what the change gives', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const meeting = {
      name: 'Q1',
      date: '2026-12-20',
      start: '17:00',
      minutes: 45,
      zone: 'America/Denver',
    }
    applyAgentOp(draft, { op: 'meeting', ...meeting }, LIBRARY)
    applyAgentOp(draft, { op: 'meeting' }, LIBRARY)
    const { name, date, start, minutes, zone } = draft
    expect({ name, date, start, minutes, zone }).toEqual(meeting)
    applyAgentOp(
      draft,
      { op: 'agenda', mode: 'append', items: [{ title: 'Goals', minutes: 5 }] },
      LIBRARY,
    )
    applyAgentOp(
      draft,
      { op: 'agenda', mode: 'replace', items: [{ title: 'Owners', minutes: 5 }] },
      LIBRARY,
    )
    applyAgentOp(draft, { op: 'remove_agenda_item', title: 'nope' }, LIBRARY)
    expect(draft.agenda.map(item => item.title)).toEqual(['Owners'])
    applyAgentOp(draft, { op: 'remove_document', title: 'nope' }, LIBRARY)
    expect(draft.documents).toEqual([])
    applyAgentOp(draft, { op: 'livery', colours: [], brand: 'Acme' }, LIBRARY)
    expect(draft.livery).toMatchObject({ brand: 'Acme', accent: '#047857' })
    expect(draft.sample).toBeUndefined()
    applyAgentOp(draft, { op: 'livery', colours: ['#1e40af'] }, LIBRARY)
    applyAgentOp(draft, { op: 'livery', colours: [] }, LIBRARY)
    expect(draft.livery).toMatchObject({ brand: 'Acme', accent: '#1e40af' })
    expect(draft.colours).toEqual(['#1e40af'])
  })

  it('makes a new document when the id is not in the library', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    applyAgentOp(
      draft,
      { op: 'add_document', kind: 'sheet', title: 'Budget', doc: 'nope' },
      LIBRARY,
    )
    expect(draft.documents.map(doc => doc.source)).toEqual(['new'])
  })
})

describe('agentDraftOf', () => {
  it('is a draft that the protocol takes', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setName('Standup')
    draft.linkDocument(LIBRARY[0]!)
    expect(agentDraftOf(draft)).toMatchObject({
      name: 'Standup',
      minutes: 30,
      zone: 'America/New_York',
      documents: [{ kind: 'sheet', title: 'Q4 numbers', doc: 'sheet-q4' }],
      livery: { accent: '#047857' },
    })
  })
})

describe('mainColours', () => {
  it('gives the main colours, the most first, and skips clear pixels', () => {
    const pixels: number[] = []
    const add = (rgba: number[], count: number) => {
      for (let i = 0; i < count; i++) pixels.push(...rgba)
    }
    add([255, 255, 255, 255], 600)
    add([109, 40, 217, 255], 300)
    add([110, 41, 218, 255], 50)
    add([0, 0, 0, 0], 1000)
    add([200, 0, 0, 255], 1)
    expect(mainColours(new Uint8ClampedArray(pixels))).toEqual(['#ffffff', '#6d28d9'])
  })
})

describe('RemoteSetupAgent', () => {
  it('sends the conversation, the draft and the images, and streams the reply', async () => {
    const { fetch, bodies, urls } = fakeFetch([
      { type: 'op', op: { op: 'meeting', name: 'Standup' } },
      { type: 'text', text: 'Standup is set. ' },
      { type: 'text', text: 'When does it start?' },
      { type: 'done' },
    ])
    const remote = agent(fetch)
    const draft = new SetupDraft({ zone: 'America/New_York' })
    expect(remote.transcript.map(entry => entry.text)).toEqual([REMOTE_INTRO])
    expect(remote.takesImages).toBe(true)

    await remote.answer('Standup', draft, [
      { mediaType: 'image/png', data: 'iVBORw0KGgo=', colours: ['#6d28d9'], name: 'logo.png' },
    ])

    expect(urls).toEqual(['https://agent.example/turn'])
    expect(bodies[0]!.messages).toEqual([
      { role: 'agent', text: REMOTE_INTRO },
      { role: 'host', text: 'Standup' },
    ])
    expect(bodies[0]!.images.map(image => image.name)).toEqual(['logo.png'])
    expect(bodies[0]!.zone).toBe('America/Chicago')
    expect(bodies[0]!.library).toEqual(LIBRARY)
    expect(draft.name).toBe('Standup')
    expect(remote.transcript.map(entry => [entry.from, entry.text])).toEqual([
      ['agent', REMOTE_INTRO],
      ['person', 'Standup'],
      ['summary', ''],
      ['agent', 'Standup is set. When does it start?'],
    ])
    expect(remote.transcript[1]!.attached).toEqual(['logo.png'])
    expect(remote.busy).toBe(false)
    expect(remote.question()).toBe('Standup is set. When does it start?')
  })

  it('has no question when the meeting has what the room needs', async () => {
    const { fetch } = fakeFetch([
      {
        type: 'op',
        op: { op: 'meeting', name: 'Standup', date: '2026-12-20', start: '09:30' },
      },
      {
        type: 'op',
        op: { op: 'agenda', mode: 'replace', items: [{ title: 'Updates', minutes: 15 }] },
      },
      { type: 'text', text: 'Ready.' },
      { type: 'done' },
    ])
    const remote = agent(fetch)
    await remote.answer(
      'Standup tomorrow 9:30, updates',
      new SetupDraft({ zone: 'America/New_York' }),
    )
    expect(remote.question()).toBeUndefined()
  })

  it('sends a turn that the protocol takes, also with a large library and long names', async () => {
    const { fetch, bodies } = fakeFetch([{ type: 'done' }])
    const library = [
      { doc: 'long', kind: 'sheet' as const, title: 'x'.repeat(300) },
      { doc: 'empty', kind: 'board' as const, title: ' ' },
      ...Array.from({ length: 300 }, (_, index) => ({
        doc: `doc-${index}`,
        kind: 'poll' as const,
        title: `Poll ${index}`,
      })),
    ]
    const remote = new RemoteSetupAgent({ url: 'https://agent.example', library, fetch })
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.linkDocument(library[1]!)
    const image = { mediaType: 'image/png' as const, data: 'iVBORw0KGgo=', colours: [] }
    await remote.answer('Use these', draft, [
      { ...image, name: 'n'.repeat(250) },
      { ...image, name: ' ' },
    ])
    expect(remote.fallen).toBe(false)
    expect(bodies[0]!.library).toHaveLength(200)
    expect(bodies[0]!.library[0]!.title).toHaveLength(120)
    expect(bodies[0]!.library[1]).toEqual({ doc: 'empty', kind: 'board', title: 'Board' })
    expect(bodies[0]!.draft.documents[0]!.title).toBe('Board')
    expect(bodies[0]!.images.map(each => each.name?.length)).toEqual([200, undefined])
  })

  it('says an error that does not fall back, and keeps the server', async () => {
    const { fetch, bodies } = fakeFetch(
      [{ type: 'error', message: 'The agent cannot help with this request.', fallback: false }],
      [{ type: 'text', text: 'Ok.' }, { type: 'done' }],
    )
    const remote = agent(fetch)
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await remote.answer('x', draft)
    await remote.answer('Standup', draft)
    expect(bodies).toHaveLength(2)
    expect(remote.transcript.map(entry => entry.text)).toContain(
      'The agent cannot help with this request.',
    )
  })

  it('falls back to the scripted agent when the server fails, and keeps the answer', async () => {
    const { fetch, bodies } = fakeFetch('fail')
    const remote = agent(fetch)
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await remote.answer('Q1 planning', draft)
    expect(draft.name).toBe('Q1 planning')
    expect(remote.takesImages).toBe(false)
    const texts = remote.transcript.map(entry => entry.text)
    expect(texts).toContain(
      'The agent is not available now. I continue with simple rules: I read times, lists and hex codes, but not sites or images.',
    )
    expect(texts.at(-1)).toBe('When does it start, and how long is it?')
    // The next answer goes to the scripted agent, with no request.
    await remote.answer('Thursday 14 January at 10', draft)
    expect(bodies).toHaveLength(1)
    expect(draft.start).toBe('10:00')
    const ids = remote.transcript.map(entry => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('falls back on an error event that asks for it, and keeps the colours of an image', async () => {
    const { fetch } = fakeFetch([
      { type: 'error', message: 'The agent has used its budget for today.', fallback: true },
    ])
    const remote = agent(fetch)
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await remote.answer('Use these colours', draft, [
      { mediaType: 'image/png', data: 'iVBORw0KGgo=', colours: ['#6d28d9', '#ffffff'] },
    ])
    expect(draft.livery.accent).toBe('#6d28d9')
  })

  it('continues with the scripted agent only when the turn gave nothing', async () => {
    const fallback = { type: 'error', message: 'Busy.', fallback: true } as const
    const text = { type: 'text', text: 'Ok.' } as const
    const op = { type: 'op', op: { op: 'meeting', name: 'Q1' } } as const
    const bad = { type: 'text' } as unknown as AgentEvent
    const cases: [string, AgentEvent[], boolean][] = [
      ['no event', [], true],
      ['a status only', [{ type: 'status', text: 'Reading' }], true],
      ['a text with no end', [text], false],
      ['a change with no end', [op], false],
      ['done only', [{ type: 'done' }], false],
      ['a failure', [fallback], true],
      ['a failure after a text', [text, fallback], false],
      ['a failure after a change', [op, fallback], false],
      ['a bad event', [bad], true],
      ['a bad event after a text', [text, bad], false],
      ['a bad event after a change', [op, bad], false],
    ]
    for (const [name, events, fallen] of cases) {
      const remote = agent(fakeFetch(events).fetch)
      await remote.answer('Standup', new SetupDraft({ zone: 'America/New_York' }))
      expect(remote.fallen, name).toBe(fallen)
      expect(remote.busy, name).toBe(false)
    }
    const empty = agent(async () => new Response(null))
    await empty.answer('Standup', new SetupDraft({ zone: 'America/New_York' }))
    expect(empty.fallen).toBe(true)
  })

  it('takes the lines of the server, also with empty lines, and one summary for all changes', async () => {
    const lines = [
      '',
      '{"type":"op","op":{"op":"meeting","name":"Q1"}}',
      ' ',
      '{"type":"op","op":{"op":"meeting","minutes":45}}',
      '{"type":"text","text":"One "}',
      '{"type":"text","text":"two."}',
      '{"type":"done"}',
      '{"type":"text","text":"late"}',
    ]
    const remote = agent(async () => new Response(`${lines.join('\n')}\n`))
    const draft = new SetupDraft({ zone: 'America/New_York' })
    await remote.answer('Standup', draft)
    expect([draft.name, draft.minutes]).toEqual(['Q1', 45])
    expect(remote.transcript.slice(1).map(({ from, text }) => [from, text])).toEqual([
      ['person', 'Standup'],
      ['summary', ''],
      ['agent', 'One two.'],
    ])
  })

  it('says what the person sent, and sends nothing for no text and no image', async () => {
    const { fetch, bodies } = fakeFetch([{ type: 'done' }], [{ type: 'done' }])
    const remote = agent(fetch)
    await remote.answer('  ', new SetupDraft({ zone: 'America/New_York' }))
    expect(bodies).toHaveLength(0)
    const image = { mediaType: 'image/png' as const, data: 'iVBORw0KGgo=', colours: [] }
    await remote.answer('', new SetupDraft({ zone: 'America/New_York' }), [
      { ...image, name: 'logo.png' },
      image,
    ])
    await remote.answer('Go', new SetupDraft({ zone: 'America/New_York' }))
    expect(remote.transcript.slice(1).map(({ text, attached }) => [text, attached])).toEqual([
      ['Use the colours of this image.', ['logo.png', 'image 2']],
      ['Go', undefined],
    ])
  })

  it('shows each step of a turn, and marks it done when the next one starts', async () => {
    const { fetch } = fakeFetch([
      { type: 'status', text: 'Reading throughline.run' },
      { type: 'status', text: 'Choosing the colours' },
      { type: 'text', text: 'Navy and orange.' },
      { type: 'done' },
    ])
    const remote = agent(fetch)
    await remote.answer('https://throughline.run', new SetupDraft({ zone: 'America/New_York' }))
    const steps = remote.transcript.filter(entry => entry.from === 'step')
    expect(steps.map(step => [step.text, step.done])).toEqual([
      ['Reading throughline.run', true],
      ['Choosing the colours', true],
    ])
    expect(remote.transcript.at(-1)?.text).toBe('Navy and orange.')
  })

  it('stops a turn before the server gives something, and does not fall back', async () => {
    const aborted = (signal: AbortSignal) =>
      new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(new DOMException('Stopped', 'AbortError'))),
      )
    const beforeAnswer = (async (_url: unknown, init?: RequestInit) =>
      aborted(init!.signal!)) as typeof globalThis.fetch
    const beforeEvent = (async (_url: unknown, init?: RequestInit) =>
      new Response(
        new ReadableStream({
          start: controller =>
            void aborted(init!.signal!).catch((error: unknown) => controller.error(error)),
        }),
      )) as typeof globalThis.fetch
    for (const fetch of [beforeAnswer, beforeEvent]) {
      const remote = agent(fetch)
      const turn = remote.answer('Standup', new SetupDraft({ zone: 'America/New_York' }))
      await new Promise(resolve => setTimeout(resolve, 5))
      remote.stop()
      await turn
      expect(remote.fallen).toBe(false)
      expect(remote.transcript.at(-1)?.text).toBe('Stopped.')
    }
  })

  it('stops a turn: the reply so far stays, and the agent does not fall back', async () => {
    let signal: AbortSignal | undefined
    const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      signal = init?.signal ?? undefined
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const line = `${JSON.stringify({ type: 'status', text: 'Reading example.com' })}\n`
          controller.enqueue(new TextEncoder().encode(line))
          signal?.addEventListener('abort', () => controller.error(signal?.reason))
        },
      })
      return new Response(stream)
    }) as typeof globalThis.fetch
    const remote = agent(fetch)
    const turn = remote.answer(
      'Use https://example.com',
      new SetupDraft({ zone: 'America/New_York' }),
    )
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(remote.busy).toBe(true)
    remote.stop()
    await turn
    expect(remote.busy).toBe(false)
    expect(remote.fallen).toBe(false)
    expect(signal?.aborted).toBe(true)
    const step = remote.transcript.find(entry => entry.from === 'step')
    expect(step?.done).toBe(true)
    expect(remote.transcript.at(-1)?.text).toBe('Stopped.')
  })
})
