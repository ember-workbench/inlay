import { describe, expect, it } from 'vitest'
import {
  AgentProtocolError,
  applySetupOp,
  emptyAgentDraft,
  missingFields,
  parseAgentEvent,
  parseAgentTurn,
  parseSetupOp,
  publicSiteAddress,
} from '../src/setup-agent'
import type { AgentDraft, AgentTurn } from '../src/setup-agent'

const turn = (patch: Partial<AgentTurn> = {}): unknown => ({
  messages: [{ role: 'host', text: 'Q1 planning tomorrow at 10' }],
  images: [],
  draft: emptyAgentDraft(),
  today: '2026-12-19',
  zone: 'America/New_York',
  library: [],
  ...patch,
})

describe('parseAgentTurn', () => {
  it('takes a valid turn', () => {
    const parsed = parseAgentTurn(turn())
    expect(parsed.messages).toEqual([{ role: 'host', text: 'Q1 planning tomorrow at 10' }])
    expect(parsed.today).toBe('2026-12-19')
  })

  it('takes the time zone of any browser, and refuses a zone that does not exist', () => {
    const draft = { ...emptyAgentDraft(), zone: 'America/Vancouver' }
    const parsed = parseAgentTurn(turn({ zone: 'Europe/Paris', draft }))
    expect(parsed.zone).toBe('Europe/Paris')
    expect(parsed.draft.zone).toBe('America/Vancouver')
    expect(() => parseAgentTurn(turn({ zone: 'Mars/Base' }))).toThrow(/zone/)
    expect(() => parseAgentTurn(turn({ zone: '' }))).toThrow(/zone/)
  })

  it('refuses a turn with no message from the host, or with too many messages', () => {
    expect(() => parseAgentTurn(turn({ messages: [] }))).toThrow(AgentProtocolError)
    const many = Array.from({ length: 65 }, () => ({ role: 'host' as const, text: 'hi' }))
    expect(() => parseAgentTurn(turn({ messages: many }))).toThrow(/64 messages/)
    expect(() => parseAgentTurn(turn({ messages: [{ role: 'agent', text: 'Hello' }] }))).toThrow(
      /host/,
    )
  })

  it('refuses text that is too long, a bad date and an unknown role', () => {
    expect(() =>
      parseAgentTurn(turn({ messages: [{ role: 'host', text: 'x'.repeat(4001) }] })),
    ).toThrow(/4000/)
    expect(() => parseAgentTurn(turn({ today: '19/12/2026' }))).toThrow(/today/)
    expect(() =>
      parseAgentTurn({ ...(turn() as object), messages: [{ role: 'x', text: 'a' }] }),
    ).toThrow(/role/)
  })

  it('takes an image of exactly 5 MB, and refuses one more byte', () => {
    const sized = (bytes: number) => [
      { mediaType: 'image/png', data: Buffer.alloc(bytes).toString('base64'), colours: [] },
    ]
    const five = 5 * 1024 * 1024
    const read = (bytes: number) =>
      parseAgentTurn(turn({ images: sized(bytes) as unknown as AgentTurn['images'] }))
    expect(read(five).images).toHaveLength(1)
    expect(() => read(five + 1)).toThrow(/5 MB/)
  })

  it('takes up to four images of the allowed types, and refuses a large or unknown one', () => {
    const image = { mediaType: 'image/png', data: 'iVBORw0KGgo=', colours: ['#112233'] }
    expect(parseAgentTurn(turn({ images: [image] as AgentTurn['images'] })).images).toHaveLength(1)
    expect(() =>
      parseAgentTurn(turn({ images: Array(5).fill(image) as AgentTurn['images'] })),
    ).toThrow(/4 images/)
    expect(() =>
      parseAgentTurn(
        turn({
          images: [{ ...image, mediaType: 'image/svg+xml' }] as unknown as AgentTurn['images'],
        }),
      ),
    ).toThrow(/type/)
    const big = 'A'.repeat(Math.ceil((5 * 1024 * 1024 * 4) / 3) + 8)
    expect(() =>
      parseAgentTurn(turn({ images: [{ ...image, data: big }] as AgentTurn['images'] })),
    ).toThrow(/5 MB/)
    expect(() =>
      parseAgentTurn(turn({ images: [{ ...image, data: 'not base64!' }] as AgentTurn['images'] })),
    ).toThrow(/base64/)
  })
})

describe('parseSetupOp', () => {
  it('takes each kind of change', () => {
    expect(parseSetupOp({ op: 'meeting', name: 'Q1', minutes: 45 })).toEqual({
      op: 'meeting',
      name: 'Q1',
      minutes: 45,
    })
    expect(
      parseSetupOp({ op: 'agenda', mode: 'append', items: [{ title: 'Intros', minutes: 10 }] }),
    ).toEqual({ op: 'agenda', mode: 'append', items: [{ title: 'Intros', minutes: 10 }] })
    expect(parseSetupOp({ op: 'add_document', kind: 'board', title: 'Notes' })).toEqual({
      op: 'add_document',
      kind: 'board',
      title: 'Notes',
    })
    expect(
      parseSetupOp({ op: 'livery', brand: 'Throughline', colours: ['#0F172A', '#f97316'] }),
    ).toEqual({ op: 'livery', brand: 'Throughline', colours: ['#0f172a', '#f97316'] })
  })

  it('refuses a bad value', () => {
    expect(() => parseSetupOp({ op: 'meeting', date: '2026-02-30' })).toThrow(/date/)
    expect(() => parseSetupOp({ op: 'meeting', start: '25:00' })).toThrow(/start/)
    expect(() => parseSetupOp({ op: 'meeting', minutes: 2 })).toThrow(/minutes/)
    expect(() => parseSetupOp({ op: 'meeting', zone: 'Europe/Paris' })).toThrow(/zone/)
    expect(() => parseSetupOp({ op: 'add_document', kind: 'meeting', title: 'x' })).toThrow(/kind/)
    expect(() => parseSetupOp({ op: 'livery', colours: ['red'] })).toThrow(/colour/)
    expect(() => parseSetupOp({ op: 'drop_tables' })).toThrow(/op/)
  })
})

describe('parseAgentEvent', () => {
  it('takes the events of a stream', () => {
    expect(parseAgentEvent({ type: 'text', text: 'Hi' })).toEqual({ type: 'text', text: 'Hi' })
    // A piece of a streamed reply keeps its spaces.
    expect(parseAgentEvent({ type: 'text', text: ' set. ' })).toEqual({
      type: 'text',
      text: ' set. ',
    })
    expect(parseAgentEvent({ type: 'status', text: 'Looking at the site' })).toEqual({
      type: 'status',
      text: 'Looking at the site',
    })
    expect(parseAgentEvent({ type: 'op', op: { op: 'meeting', name: 'Q1' } })).toEqual({
      type: 'op',
      op: { op: 'meeting', name: 'Q1' },
    })
    expect(parseAgentEvent({ type: 'done' })).toEqual({ type: 'done' })
    expect(parseAgentEvent({ type: 'error', message: 'Busy', fallback: true })).toEqual({
      type: 'error',
      message: 'Busy',
      fallback: true,
    })
    expect(() => parseAgentEvent({ type: 'shell', text: 'rm' })).toThrow(AgentProtocolError)
  })
})

describe('applySetupOp', () => {
  const start: AgentDraft = emptyAgentDraft()

  it('applies the changes, and says what changed', () => {
    let draft = applySetupOp(start, {
      op: 'meeting',
      name: 'Q1',
      date: '2026-12-20',
      start: '10:00',
    })
    expect(draft.name).toBe('Q1')
    draft = applySetupOp(draft, {
      op: 'agenda',
      mode: 'replace',
      items: [
        { title: 'Intros', minutes: 10 },
        { title: 'Demo', minutes: 20 },
      ],
    })
    draft = applySetupOp(draft, {
      op: 'agenda',
      mode: 'append',
      items: [{ title: 'Q&A', minutes: 5 }],
    })
    expect(draft.agenda.map(item => item.title)).toEqual(['Intros', 'Demo', 'Q&A'])
    draft = applySetupOp(draft, { op: 'remove_agenda_item', title: 'demo' })
    expect(draft.agenda.map(item => item.title)).toEqual(['Intros', 'Q&A'])
    draft = applySetupOp(draft, { op: 'add_document', kind: 'board', title: 'Notes' })
    draft = applySetupOp(draft, { op: 'remove_document', title: 'notes' })
    expect(draft.documents).toEqual([])
    draft = applySetupOp(draft, {
      op: 'livery',
      brand: 'Throughline',
      colours: ['#0f172a', '#f8fafc'],
    })
    expect(draft.livery.brand).toBe('Throughline')
    expect(draft.livery.accent).toBe('#0f172a')
    expect(draft.livery.background).toBe('#f8fafc')
  })

  it('links a document of the library', () => {
    const draft = applySetupOp(start, {
      op: 'add_document',
      kind: 'sheet',
      title: 'Q4 numbers',
      doc: 'sheet-q4',
    })
    expect(draft.documents).toEqual([{ kind: 'sheet', title: 'Q4 numbers', doc: 'sheet-q4' }])
  })
})

describe('missingFields', () => {
  it('lists what the meeting still needs', () => {
    expect(missingFields(emptyAgentDraft())).toEqual(['name', 'time', 'agenda'])
    const draft = applySetupOp(
      applySetupOp(emptyAgentDraft(), {
        op: 'meeting',
        name: 'Q1',
        date: '2026-12-20',
        start: '10:00',
      }),
      { op: 'agenda', mode: 'append', items: [{ title: 'A', minutes: 5 }] },
    )
    expect(missingFields(draft)).toEqual([])
  })
})

describe('publicSiteAddress', () => {
  it('takes a public http or https address', () => {
    expect(publicSiteAddress('https://www.throughline.run/')?.href).toBe(
      'https://www.throughline.run/',
    )
    expect(publicSiteAddress('throughline.run')?.href).toBe('https://throughline.run/')
    expect(publicSiteAddress('https://throughline.run./')?.href).toBe('https://throughline.run./')
  })

  it('refuses a local, private or odd address', () => {
    for (const bad of [
      'http://localhost:3000',
      'http://127.0.0.1/',
      'http://10.0.0.8/',
      'http://192.168.1.1/',
      'http://172.16.0.1/',
      'http://169.254.169.254/latest/meta-data',
      'http://[::1]/',
      'http://intranet/',
      'file:///etc/passwd',
      'ftp://example.com/',
      'https://user:pw@example.com/',
      'http://example.com:22/',
      'http://printer.local/',
      'http://localhost./',
      'http://printer.local./',
      'http://intranet./',
      'http://localhost../',
    ])
      expect(publicSiteAddress(bad), bad).toBeUndefined()
  })
})
