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

describe('the parts of a turn', () => {
  const draft = emptyAgentDraft()
  const { livery } = draft
  const image = { mediaType: 'image/png', data: 'iVBORw0KGgo=' }
  const doc = { kind: 'board', title: 'Notes', doc: 'board-1' }
  const read = (patch: object) => parseAgentTurn({ ...(turn() as object), ...patch })

  it('gives the default of each part that is not there', () => {
    const parsed = read({
      images: undefined,
      library: undefined,
      draft: {
        minutes: 5,
        zone: 'America/New_York',
        livery: { ...livery, brand: undefined },
      },
    })
    expect(parsed).toEqual({
      messages: [{ role: 'host', text: 'Q1 planning tomorrow at 10' }],
      images: [],
      today: '2026-12-19',
      zone: 'America/New_York',
      library: [],
      draft: {
        name: '',
        date: '',
        start: '',
        minutes: 5,
        zone: 'America/New_York',
        agenda: [],
        documents: [],
        livery: { ...livery, brand: '' },
      },
    })
    expect(Object.keys(parsed)).toEqual(['messages', 'images', 'draft', 'today', 'zone', 'library'])
  })

  it('takes each part that is there', () => {
    const full = {
      name: 'Q1',
      date: '2026-12-20',
      start: '10:00',
      minutes: 45,
      zone: 'America/Denver',
      agenda: [{ title: 'Intros', minutes: 1 }],
      documents: [doc, { kind: 'poll', title: 'Lunch' }],
      livery: { ...livery, brand: 'Acme' },
    }
    const parsed = read({
      messages: [
        { role: 'host', text: 'Hi' },
        { role: 'agent', text: 'Hello' },
        { role: 'host', text: 'Go' },
      ],
      images: [
        { ...image, name: 'logo.png' },
        { ...image, colours: ['#ABCDEF'] },
      ],
      library: [{ ...doc, more: 1 }],
      draft: full,
    })
    expect(parsed.messages.map(message => message.role)).toEqual(['host', 'agent', 'host'])
    expect(parsed.images).toEqual([
      { ...image, colours: [], name: 'logo.png' },
      { ...image, colours: ['#abcdef'] },
    ])
    expect(parsed.images[1]).not.toHaveProperty('name')
    expect(parsed.library).toEqual([doc])
    expect(parsed.draft).toEqual(full)
  })

  it('takes the most items, and names the part that has more or is not a list', () => {
    const host = { role: 'host', text: 'hi' }
    expect(read({ messages: Array(64).fill(host) }).messages).toHaveLength(64)
    expect(read({ images: Array(4).fill(image) }).images).toHaveLength(4)
    expect(() => read({ messages: undefined })).toThrow('The conversation is not a list.')
    expect(() => read({ messages: { length: 65 } })).toThrow('The conversation is not a list.')
    expect(() => read({ messages: Array(65).fill(host) })).toThrow(
      'The conversation has more than 64 messages.',
    )
    expect(() => read({ images: { length: 5 } })).toThrow('The images is not a list.')
    expect(() => read({ images: Array(5).fill(image) })).toThrow('A turn has 4 images or fewer.')
    expect(() => read({ library: Array(201).fill(doc) })).toThrow(
      'The library has more than 200 items.',
    )
  })

  it('gives the error of the first bad part', () => {
    const last = 'The last message of the conversation is not from the host.'
    const today = 'The date of today is not of the form YYYY-MM-DD.'
    expect(() => read({ messages: [], today: 'x', images: 1, draft: 1, zone: 1 })).toThrow(last)
    expect(() => read({ today: 'x', images: 1, draft: 1, zone: 1 })).toThrow(today)
    expect(() => read({ images: 1, draft: 1, zone: 1, library: 1 })).toThrow(/images/)
    expect(() => read({ draft: 1, zone: 1, library: 1 })).toThrow('The draft is not an object.')
    expect(() => read({ zone: 1, library: 1 })).toThrow('The zone is not a time zone')
    expect(() => read({ library: 1 })).toThrow('The library is not a list.')
    expect(() => read({ library: [{ kind: 'board', title: 'Notes' }] })).toThrow(
      'A library document has no id.',
    )
    expect(() => read({ draft: { ...draft, date: 'x', start: 'x' } })).toThrow(/The date is not/)
    expect(() => read({ draft: { ...draft, start: 'x', minutes: 1 } })).toThrow(/The start is not/)
    expect(() => read({ draft: { ...draft, minutes: 4, zone: 1 } })).toThrow(/The minutes are not/)
  })

  it('names the bad value of an image', () => {
    const type = 'The image type is not one of image/png, image/jpeg, image/webp, image/gif.'
    expect(() => read({ images: [{ mediaType: 'x', data: 1 }] })).toThrow(type)
    expect(() => read({ images: [{ ...image, data: 1234 }] })).toThrow('The image is not base64.')
    expect(() => read({ images: [{ ...image, colours: 1 }] })).toThrow(
      'The colours of the image is not a list.',
    )
    expect(() => read({ images: [{ ...image, name: '' }] })).toThrow('The image name is empty.')
  })
})

describe('parseSetupOp', () => {
  it('takes each field of a change, and leaves out the fields that are not there', () => {
    const meeting = {
      op: 'meeting',
      name: 'Q1',
      date: '2026-12-20',
      start: '10:00',
      minutes: 45,
      zone: 'America/Denver',
    }
    expect(parseSetupOp({ ...meeting, more: 1 })).toEqual(meeting)
    expect(Object.keys(parseSetupOp({ op: 'meeting' }))).toEqual(['op'])
    expect(parseSetupOp({ op: 'livery', colours: [] })).toStrictEqual({ op: 'livery', colours: [] })
    const items = [{ title: 'Intros', minutes: 10 }]
    expect(parseSetupOp({ op: 'agenda', mode: 'replace', items })).toEqual({
      op: 'agenda',
      mode: 'replace',
      items,
    })
    const doc = { op: 'add_document', kind: 'sheet', title: 'Numbers', doc: 'sheet-1' }
    expect(parseSetupOp({ ...doc, more: 1 })).toEqual(doc)
    for (const op of ['remove_agenda_item', 'remove_document'])
      expect(parseSetupOp({ op, title: ' Intros ', more: 1 })).toEqual({ op, title: 'Intros' })
  })

  it('gives the error of the first bad field', () => {
    const bad = { op: 'meeting', name: '', date: 'x', start: 'x', minutes: 1, zone: 'x' }
    expect(() => parseSetupOp(bad)).toThrow('The name is empty.')
    expect(() => parseSetupOp({ ...bad, name: 'a' })).toThrow(/The date is not/)
    expect(() => parseSetupOp({ ...bad, name: 'a', date: undefined })).toThrow(/The start is not/)
    expect(() => parseSetupOp({ op: 'meeting', minutes: 1, zone: 'x' })).toThrow(/The minutes/)
    expect(() => parseSetupOp({ op: 'agenda', mode: 'x', items: 1 })).toThrow(
      'The mode of the agenda is not "replace" or "append".',
    )
    expect(() => parseSetupOp({ op: 'livery', colours: 1, brand: '' })).toThrow(/colours/)
    expect(() => parseSetupOp({ op: 'livery', colours: [], brand: '' })).toThrow(
      'The brand is empty.',
    )
    for (const op of ['remove_agenda_item', 'remove_document'])
      expect(() => parseSetupOp({ op })).toThrow('The title is not text.')
    for (const op of ['toString', '__proto__', undefined])
      expect(() => parseSetupOp({ op })).toThrow(`The op "${op}" is not known.`)
  })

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

describe('the text of an event', () => {
  it('refuses a text that is not text, or that is too long', () => {
    const most = 'x'.repeat(20000)
    for (const type of ['text', 'status']) {
      expect(parseAgentEvent({ type, text: most, more: 1 })).toEqual({ type, text: most })
      expect(() => parseAgentEvent({ type, text: `${most}x` })).toThrow(
        'The text has more than 20000 characters.',
      )
      expect(() => parseAgentEvent({ type, text: 1 })).toThrow('The text is not text.')
    }
    expect(parseAgentEvent({ type: 'error', message: 'Busy' })).toEqual({
      type: 'error',
      message: 'Busy',
      fallback: false,
    })
    for (const type of ['toString', '__proto__', undefined])
      expect(() => parseAgentEvent({ type })).toThrow(`The event "${type}" is not known.`)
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

  it('replaces the agenda, keeps 40 items, and keeps the brand that the change does not give', () => {
    const item = (title: string) => ({ title, minutes: 5 })
    const agenda = [item('A')]
    const before: AgentDraft = {
      ...start,
      agenda,
      documents: Array(40).fill({ kind: 'board', title: 'B' }),
      livery: { ...start.livery, brand: 'Acme' },
    }
    const replaced = applySetupOp(before, { op: 'agenda', mode: 'replace', items: [item('C')] })
    expect(replaced).toEqual({ ...before, agenda: [item('C')] })
    const items = Array(40).fill(item('D'))
    const appended = applySetupOp(before, { op: 'agenda', mode: 'append', items })
    expect(appended.agenda).toEqual([item('A'), ...items.slice(1)])
    expect(applySetupOp(before, { op: 'add_document', kind: 'poll', title: 'P' })).toEqual(before)
    const styled = applySetupOp(before, { op: 'livery', colours: ['#0f172a'] })
    expect(styled).toEqual({
      ...before,
      livery: { brand: 'Acme', accent: '#0f172a', background: '#ffffff', foreground: '#172026' },
    })
    expect(before.agenda).toBe(agenda)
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
    expect(publicSiteAddress(' http://a.dev:443/x ')?.href).toBe('http://a.dev:443/x')
    expect(publicSiteAddress('https://a.dev:80')?.href).toBe('https://a.dev:80/')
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
      'https://user@example.com/',
      'https://:pw@example.com/',
      'https://com/',
      'http://',
    ])
      expect(publicSiteAddress(bad), bad).toBeUndefined()
  })
})
