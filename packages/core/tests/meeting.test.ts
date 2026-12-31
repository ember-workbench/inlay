import { describe, expect, it } from 'vitest'
import {
  contrast,
  createDoc,
  DEFAULT_LIVERY,
  KINDS,
  Meeting,
  MemoryMap,
  openDoc,
  PERSON_COLOURS,
  REACTION_MS,
  REACTIONS,
  CHAT_LIMIT,
  TRANSCRIPT_LIMIT,
} from '../src/index.ts'
import type { KindHandle, RecordMap } from '../src/index.ts'

function memoryHandle(): KindHandle {
  const maps = new Map<string, RecordMap>()
  return {
    engine: { name: 'memory', capabilities: {} },
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
}

/** A meeting with the title "Weekly", the tenant "acme" and the host Ana. */
function weekly(): Meeting {
  const meeting = createDoc(memoryHandle(), 'meeting')
  meeting.setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
  return meeting
}

describe('the meeting kind', () => {
  it('is a kind of the registry, and gives a Meeting with no engine capability', () => {
    const handle = memoryHandle()
    expect(KINDS).toContain('meeting')
    expect(createDoc(handle, 'meeting')).toBeInstanceOf(Meeting)
    expect(openDoc(handle, 'meeting')).toBeInstanceOf(Meeting)
  })

  it('keeps the title, the tenant id (DEC-9) and the host', () => {
    const meeting = weekly()
    expect(meeting.info()).toEqual({ title: 'Weekly', tenant: 'acme' })
    expect(meeting.roles()).toEqual([{ user: 'ana', role: 'host' }])
    expect(meeting.isHost('ana')).toBe(true)
    expect(meeting.isHost('ben')).toBe(false)
  })

  it('reads an empty document as a meeting with no title, tenant or roles', () => {
    const meeting = createDoc(memoryHandle(), 'meeting')
    expect(meeting.info()).toEqual({ title: '', tenant: '' })
    expect(meeting.roles()).toEqual([])
    expect(meeting.messages()).toEqual([])
  })
})

describe('the agenda', () => {
  it('keeps the items in rank order, and moves, renames, checks and removes them', () => {
    const meeting = weekly()
    meeting.addAgendaItem({ id: 'a', title: 'News' })
    meeting.addAgendaItem({ id: 'c', title: 'Plans' })
    meeting.addAgendaItem({ id: 'b', title: 'Risks' }, { after: 'a' })
    expect(meeting.agendaItems().map(item => item.title)).toEqual(['News', 'Risks', 'Plans'])
    meeting.moveAgendaItem('c', { before: 'a' })
    meeting.renameAgendaItem('b', 'Open risks')
    meeting.setAgendaDone('a', true)
    expect(meeting.agendaItems().map(({ title, done }) => [title, done])).toEqual([
      ['Plans', false],
      ['News', true],
      ['Open risks', false],
    ])
    meeting.removeAgendaItem('a')
    expect(meeting.agendaItems().map(item => item.id)).toEqual(['c', 'b'])
  })

  it('refuses an empty title', () => {
    expect(() => weekly().addAgendaItem({ id: 'a', title: '  ' })).toThrow(/title/)
  })
})

describe('the chat', () => {
  it('orders the messages by time, then by id', () => {
    const meeting = weekly()
    meeting.say({ id: 'm2', user: 'ben', name: 'Ben', text: 'Second', at: 2000 })
    meeting.say({ id: 'm1', user: 'ana', name: 'Ana', text: 'First', at: 1000 })
    meeting.say({ id: 'm0', user: 'chi', name: 'Chi', text: 'Same time', at: 2000 })
    expect(meeting.messages().map(message => message.text)).toEqual([
      'First',
      'Same time',
      'Second',
    ])
    expect(meeting.messages()[0]).toEqual({
      id: 'm1',
      user: 'ana',
      name: 'Ana',
      text: 'First',
      at: 1000,
    })
  })

  it('keeps text only, with no empty message and no message over the limit', () => {
    const meeting = weekly()
    const base = { id: 'm', user: 'ana', name: 'Ana', at: 1 }
    expect(() => meeting.say({ ...base, text: ' \n ' })).toThrow(/empty/)
    expect(() => meeting.say({ ...base, text: 'x'.repeat(CHAT_LIMIT + 1) })).toThrow(/limit/)
    meeting.say({ ...base, text: '<b>bold</b>' })
    expect(meeting.messages()[0]?.text).toBe('<b>bold</b>')
  })

  it('ignores a value from a peer that is not a message', () => {
    const handle = memoryHandle()
    const meeting = createDoc(handle, 'meeting')
    handle.map('meeting:chat').set('x', { id: 'x', text: 5 })
    handle.map('meeting:chat').set('y', 'text')
    expect(meeting.messages()).toEqual([])
  })
})

describe('the transcript', () => {
  /** The weekly meeting, with the transcript on. */
  function transcribed(): Meeting {
    const meeting = weekly()
    meeting.setTranscribing('ana', true)
    return meeting
  }

  it('is off in a new meeting, and only a host or a co-host turns it on or off', () => {
    const meeting = weekly()
    expect(meeting.transcribing()).toBe(false)
    expect(() => meeting.setTranscribing('ben', true)).toThrow(/host/)
    meeting.setTranscribing('ana', true)
    expect(meeting.transcribing()).toBe(true)
    meeting.setRole('ana', 'ben', 'cohost')
    meeting.setTranscribing('ben', false)
    expect(meeting.transcribing()).toBe(false)
  })

  it('orders the lines by time, then by id', () => {
    const meeting = transcribed()
    meeting.addLine({ id: 'l2', user: 'ben', name: 'Ben', text: 'Second', at: 2000 })
    meeting.addLine({ id: 'l1', user: 'ana', name: 'Ana', text: 'First', at: 1000 })
    meeting.addLine({ id: 'l0', user: 'chi', name: 'Chi', text: 'Same time', at: 2000 })
    expect(meeting.transcript().map(line => line.text)).toEqual(['First', 'Same time', 'Second'])
    expect(meeting.transcript()[0]).toEqual({
      id: 'l1',
      user: 'ana',
      name: 'Ana',
      text: 'First',
      at: 1000,
    })
  })

  it('refuses a line while the transcript is off, and keeps the lines after it goes off', () => {
    const meeting = weekly()
    const line = { id: 'l1', user: 'ana', name: 'Ana', text: 'Hello', at: 1 }
    expect(() => meeting.addLine(line)).toThrow(/off/)
    meeting.setTranscribing('ana', true)
    meeting.addLine(line)
    meeting.setTranscribing('ana', false)
    expect(meeting.transcript()).toEqual([line])
  })

  it('keeps text only, with no empty line, no line over the limit and no second id', () => {
    const meeting = transcribed()
    const base = { id: 'l', user: 'ana', name: 'Ana', at: 1 }
    expect(() => meeting.addLine({ ...base, text: ' \n ' })).toThrow(/empty/)
    expect(() => meeting.addLine({ ...base, text: 'x'.repeat(TRANSCRIPT_LIMIT + 1) })).toThrow(
      /limit/,
    )
    meeting.addLine({ ...base, text: '<b>bold</b>' })
    expect(meeting.transcript()[0]?.text).toBe('<b>bold</b>')
    expect(() => meeting.addLine({ ...base, text: 'Again' })).toThrow(/exists/)
  })

  it('ignores a value from a peer that is not a line, and is apart from the chat', () => {
    const handle = memoryHandle()
    const meeting = createDoc(handle, 'meeting')
    handle.map('meeting:transcript').set('x', { id: 'x', text: 5 })
    handle.map('meeting:transcript').set('y', 'text')
    handle.map('meeting:info').set('transcribing', 'yes')
    expect(meeting.transcript()).toEqual([])
    expect(meeting.transcribing()).toBe(false)
    expect(meeting.messages()).toEqual([])
  })

  it('tells the listener of a new line and of the switch', () => {
    const meeting = weekly()
    let changes = 0
    meeting.onChange(() => changes++)
    meeting.setTranscribing('ana', true)
    meeting.addLine({ id: 'l', user: 'ana', name: 'Ana', text: 'Hi', at: 1 })
    expect(changes).toBe(2)
  })
})

describe('raised hands', () => {
  it('keeps one hand for each user, in the order of time', () => {
    const meeting = weekly()
    meeting.raiseHand({ user: 'ben', name: 'Ben', at: 3000 })
    meeting.raiseHand({ user: 'chi', name: 'Chi', at: 1000 })
    meeting.raiseHand({ user: 'ben', name: 'Ben', at: 5000 })
    expect(meeting.hands()).toEqual([
      { user: 'chi', name: 'Chi', at: 1000 },
      { user: 'ben', name: 'Ben', at: 5000 },
    ])
    expect(meeting.hasHand('ben')).toBe(true)
    meeting.lowerHand('ben')
    expect(meeting.hasHand('ben')).toBe(false)
    expect(meeting.hands().map(hand => hand.user)).toEqual(['chi'])
  })
})

describe('reactions', () => {
  it('keep one reaction for each user, and a reader hides a reaction after REACTION_MS', () => {
    const meeting = weekly()
    expect(REACTIONS).toContain('clap')
    meeting.react({ user: 'ana', name: 'Ana', reaction: 'clap', at: 1000 })
    meeting.react({ user: 'ben', name: 'Ben', reaction: 'heart', at: 4000 })
    meeting.react({ user: 'ana', name: 'Ana', reaction: 'party', at: 5000 })
    expect(meeting.reactions(5000)).toEqual([
      { user: 'ben', name: 'Ben', reaction: 'heart', at: 4000 },
      { user: 'ana', name: 'Ana', reaction: 'party', at: 5000 },
    ])
    expect(meeting.reactions(4000 + REACTION_MS).map(reaction => reaction.user)).toEqual(['ana'])
    expect(meeting.reactions(5000 + REACTION_MS)).toEqual([])
  })

  it('hide a reaction from far in the future, and refuse an unknown reaction', () => {
    const meeting = weekly()
    meeting.react({ user: 'ben', name: 'Ben', reaction: 'heart', at: 1000 + 2 * REACTION_MS })
    expect(meeting.reactions(1000)).toEqual([])
    expect(() =>
      meeting.react({ user: 'ana', name: 'Ana', reaction: 'boo' as 'clap', at: 1 }),
    ).toThrow(/reaction/)
  })

  it('let the user clear the own reaction only', () => {
    const meeting = weekly()
    meeting.react({ user: 'ana', name: 'Ana', reaction: 'clap', at: 1000 })
    meeting.react({ user: 'ben', name: 'Ben', reaction: 'heart', at: 1000 })
    meeting.clearReaction('ana')
    expect(meeting.reactions(1000).map(reaction => reaction.user)).toEqual(['ben'])
  })
})

describe('the documents of a meeting', () => {
  it('keep references to other documents by id and kind, in rank order', () => {
    const meeting = weekly()
    meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
    meeting.openDocument(
      { id: 'd2', doc: 'poll-7', kind: 'poll', title: 'Lunch' },
      { before: 'd1' },
    )
    expect(meeting.documents()).toEqual([
      { id: 'd2', doc: 'poll-7', kind: 'poll', title: 'Lunch', rank: expect.any(String) },
      { id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board', rank: expect.any(String) },
    ])
    meeting.closeDocument('d2')
    expect(meeting.documents().map(document => document.id)).toEqual(['d1'])
  })

  it('refuse a kind that is not a kind, and a meeting in a meeting', () => {
    const meeting = weekly()
    expect(() =>
      meeting.openDocument({ id: 'd', doc: 'x', kind: 'video' as 'board', title: 'X' }),
    ).toThrow(/kind/)
    expect(() => meeting.openDocument({ id: 'd', doc: 'x', kind: 'meeting', title: 'X' })).toThrow(
      /meeting/,
    )
  })
})

describe('presenting a document', () => {
  /** A meeting with the board "d1" and the poll "d2" open. */
  function withDocuments(): Meeting {
    const meeting = weekly()
    meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
    meeting.openDocument({ id: 'd2', doc: 'poll-7', kind: 'poll', title: 'Lunch' })
    return meeting
  }

  it('keeps one presenter and the document that the presenter shows', () => {
    const meeting = withDocuments()
    expect(meeting.presentation()).toBeNull()
    meeting.present({ user: 'ana', name: 'Ana', document: 'd1', at: 10 })
    expect(meeting.presentation()).toEqual({ user: 'ana', name: 'Ana', document: 'd1', at: 10 })
    meeting.present({ user: 'ben', name: 'Ben', document: 'd2', at: 20 })
    expect(meeting.presentation()).toEqual({ user: 'ben', name: 'Ben', document: 'd2', at: 20 })
  })

  it('refuses a document that is not open in the meeting', () => {
    expect(() =>
      withDocuments().present({ user: 'ana', name: 'Ana', document: 'nope', at: 1 }),
    ).toThrow(/not open/)
  })

  it('lets only the presenter stop, and ends when the document closes', () => {
    const meeting = withDocuments()
    meeting.present({ user: 'ana', name: 'Ana', document: 'd1', at: 10 })
    meeting.stopPresenting('ben')
    expect(meeting.presentation()?.user).toBe('ana')
    meeting.stopPresenting('ana')
    expect(meeting.presentation()).toBeNull()
    meeting.present({ user: 'ana', name: 'Ana', document: 'd1', at: 30 })
    meeting.closeDocument('d1')
    expect(meeting.presentation()).toBeNull()
  })

  it('ignores a value from a peer that is not a presentation', () => {
    const meeting = withDocuments()
    meeting.presentMap.set('current', { user: 'ana', document: 'd1', at: 'soon' })
    expect(meeting.presentation()).toBeNull()
  })

  it('tells the listener of a change of the presenter', () => {
    const meeting = withDocuments()
    let changes = 0
    meeting.onChange(() => changes++)
    meeting.present({ user: 'ana', name: 'Ana', document: 'd1', at: 10 })
    expect(changes).toBe(1)
  })
})

describe('roles and host requests', () => {
  it('let the host give and take the co-host role', () => {
    const meeting = weekly()
    meeting.setRole('ana', 'ben', 'cohost')
    expect(meeting.roleOf('ben')).toBe('cohost')
    expect(meeting.isHost('ben')).toBe(true)
    expect(() => meeting.setRole('ben', 'chi', 'cohost')).toThrow(/host/)
    meeting.setRole('ana', 'ben', null)
    expect(meeting.roleOf('ben')).toBeNull()
  })

  it('write admit, remove and mute only as requests of a host or co-host', () => {
    const meeting = weekly()
    meeting.request('ana', { id: 'r1', type: 'mute', target: 'ben', at: 10 })
    meeting.request('ana', { id: 'r2', type: 'admit', target: 'dan', at: 20 })
    expect(() =>
      meeting.request('ben', { id: 'r3', type: 'remove', target: 'ana', at: 30 }),
    ).toThrow(/host/)
    expect(meeting.requests()).toEqual([
      { id: 'r1', type: 'mute', target: 'ben', by: 'ana', at: 10 },
      { id: 'r2', type: 'admit', target: 'dan', by: 'ana', at: 20 },
    ])
    expect(meeting.requestsFor('ben').map(request => request.id)).toEqual(['r1'])
    meeting.resolveRequest('r1')
    expect(meeting.requestsFor('ben')).toEqual([])
  })

  it('refuse an unknown request type', () => {
    expect(() =>
      weekly().request('ana', { id: 'r', type: 'ban' as 'mute', target: 'ben', at: 1 }),
    ).toThrow(/request/)
  })
})

describe('changes', () => {
  it('tell the listener of each change of each part', () => {
    const meeting = weekly()
    let changes = 0
    const stop = meeting.onChange(() => changes++)
    meeting.say({ id: 'm', user: 'ana', name: 'Ana', text: 'Hi', at: 1 })
    meeting.raiseHand({ user: 'ana', name: 'Ana', at: 1 })
    meeting.addAgendaItem({ id: 'a', title: 'News' })
    expect(changes).toBe(3)
    stop()
    meeting.lowerHand('ana')
    expect(changes).toBe(3)
  })
})

describe('the time of a meeting (2026-12-17)', () => {
  it('keeps the start, the length in minutes and the time zone of the setup', () => {
    const meeting = createDoc(memoryHandle(), 'meeting')
    meeting.setup({
      title: 'Q1 planning',
      tenant: 'acme-legal',
      host: 'ana',
      start: '2027-01-14T10:00',
      minutes: 45,
      zone: 'America/New_York',
    })
    expect(meeting.info()).toEqual({
      title: 'Q1 planning',
      tenant: 'acme-legal',
      start: '2027-01-14T10:00',
      minutes: 45,
      zone: 'America/New_York',
    })
  })

  it('changes the time with setTime', () => {
    const meeting = weekly()
    meeting.setTime({ start: '2027-02-01T09:30', minutes: 30, zone: 'America/Denver' })
    expect(meeting.info()).toMatchObject({ start: '2027-02-01T09:30', minutes: 30 })
    expect(meeting.info().zone).toBe('America/Denver')
  })

  it('reads an old document with no time as before', () => {
    expect(weekly().info()).toEqual({ title: 'Weekly', tenant: 'acme' })
  })

  it('ignores a time, a length or a zone that is not valid', () => {
    const meeting = weekly()
    meeting.infoMap.set('start', 'Thursday')
    meeting.infoMap.set('minutes', -5)
    meeting.infoMap.set('zone', 4)
    expect(meeting.info()).toEqual({ title: 'Weekly', tenant: 'acme' })
  })

  it('refuses to write a time that is not valid', () => {
    const meeting = weekly()
    expect(() => meeting.setTime({ start: '14 Jan', minutes: 45, zone: 'UTC' })).toThrow(/start/)
    expect(() => meeting.setTime({ start: '2027-01-14T10:00', minutes: 0, zone: 'UTC' })).toThrow(
      /minutes/,
    )
    expect(() => meeting.setTime({ start: '2027-01-14T10:00', minutes: 45, zone: ' ' })).toThrow(
      /zone/,
    )
  })
})

describe('the minutes of an agenda item (2026-12-17)', () => {
  it('keeps the minutes of an item, and changes or removes them', () => {
    const meeting = weekly()
    meeting.addAgendaItem({ id: 'a', title: 'Review', minutes: 10 })
    meeting.addAgendaItem({ id: 'b', title: 'Next steps' })
    expect(meeting.agendaItems().map(({ title, minutes }) => [title, minutes])).toEqual([
      ['Review', 10],
      ['Next steps', undefined],
    ])
    meeting.setAgendaMinutes('b', 5)
    meeting.setAgendaMinutes('a', null)
    expect(meeting.agendaItems().map(item => item.minutes)).toEqual([undefined, 5])
  })

  it('reads an old item with no minutes, and ignores minutes that are not valid', () => {
    const meeting = weekly()
    meeting.addAgendaItem({ id: 'a', title: 'News' })
    meeting.agendaRecords.patch('a', { minutes: 'ten' })
    expect(meeting.agendaItems()).toEqual([
      { id: 'a', rank: meeting.agendaItems()[0]!.rank, title: 'News', done: false },
    ])
  })

  it('refuses minutes that are not a whole number over 0', () => {
    expect(() => weekly().addAgendaItem({ id: 'a', title: 'News', minutes: 2.5 })).toThrow(
      /minutes/,
    )
  })
})

describe('the livery of a room (2026-12-17)', () => {
  const acme = {
    ...DEFAULT_LIVERY,
    tenant: 'acme-legal',
    brand: 'Acme Legal',
    mark: 'A',
    accent: '#1e3a5f',
    background: '#fbf8f3',
    tile: '#ece6da',
    radius: '14px',
    font: 'Georgia, serif',
    fontName: 'Georgia, serif',
  }

  it('keeps the livery in meeting:info, and tells the listener', () => {
    const meeting = weekly()
    let changes = 0
    meeting.onChange(() => changes++)
    meeting.setLivery(acme)
    expect(meeting.livery()).toEqual(acme)
    expect(meeting.infoMap.get('livery')).toMatchObject({ brand: 'Acme Legal', radius: '14px' })
    expect(changes).toBe(1)
    // The title, the tenant and the time stay as they are.
    expect(meeting.info()).toEqual({ title: 'Weekly', tenant: 'acme' })
  })

  it('reads an old document with no livery as none', () => {
    expect(weekly().livery()).toBeUndefined()
  })

  it('ignores a livery that a person wrote into the document by hand, when it is not valid', () => {
    const meeting = weekly()
    meeting.setLivery(acme)
    const stored = meeting.infoMap.get('livery') as Record<string, string>
    meeting.infoMap.set('livery', { ...stored, background: 'url(https://example.com/x.png)' })
    expect(meeting.livery()).toBeUndefined()
    meeting.infoMap.set('livery', 'Acme Legal')
    expect(meeting.livery()).toBeUndefined()
  })

  it('refuses to write a livery that is not valid, and keeps the old one', () => {
    const meeting = weekly()
    meeting.setLivery(acme)
    expect(() => meeting.setLivery({ ...acme, font: 'Papyrus' })).toThrow(/font/)
    expect(meeting.livery()).toEqual(acme)
  })
})

describe('a chat message about a document', () => {
  it('keeps the id of the document, and drops an id that is not text', () => {
    const handle = memoryHandle()
    const meeting = createDoc(handle, 'meeting')
    const base = { user: 'ana', name: 'Ana', text: 'Which day?', at: 1 }
    meeting.say({ ...base, id: 'm1', document: 'd-1' })
    handle.map('meeting:chat').set('m2', { ...base, id: 'm2', document: 7 })
    expect(meeting.messages()).toEqual([
      { ...base, id: 'm1', document: 'd-1' },
      { ...base, id: 'm2' },
    ])
  })
})

describe('the colour of a person', () => {
  it('is one of the palette, in the order in which the people join', () => {
    const meeting = weekly()
    expect(meeting.colourOf('ana')).toBeUndefined()
    for (const user of ['joe', 'ana', 'ray']) meeting.join(user)
    expect(['joe', 'ana', 'ray'].map(user => meeting.colourOf(user))).toEqual(
      PERSON_COLOURS.slice(0, 3),
    )
  })

  it('stays when the person joins again, and when a different person joins', () => {
    const meeting = weekly()
    let changes = 0
    meeting.onChange(() => changes++)
    meeting.join('joe')
    meeting.join('ana')
    const before = meeting.colourOf('joe')
    meeting.join('joe')
    meeting.join('ray')
    expect(meeting.colourOf('joe')).toBe(before)
    expect(changes).toBe(3)
  })

  it('is different for two people who joined at the same time, and the same on each client', () => {
    const meeting = weekly()
    meeting.join('joe')
    // Two clients wrote the same turn before they saw each other.
    meeting.peopleMap.set('ray', 1)
    meeting.peopleMap.set('ana', 1)
    expect(meeting.colourOf('ana')).toBe(PERSON_COLOURS[1])
    expect(meeting.colourOf('ray')).toBe(PERSON_COLOURS[2])
  })

  it('starts again after the last one, and ignores a turn that is not a number', () => {
    const meeting = weekly()
    meeting.peopleMap.set('bad', 'first')
    meeting.peopleMap.set('worse', -1)
    expect(meeting.colourOf('bad')).toBeUndefined()
    const users = Array.from({ length: PERSON_COLOURS.length + 1 }, (_, index) => `u${index}`)
    for (const user of users) meeting.join(user)
    expect(meeting.colourOf(users.at(-1)!)).toBe(PERSON_COLOURS[0])
  })

  it('has 4.5:1 or more with white text, for each colour', () => {
    for (const colour of PERSON_COLOURS)
      expect(contrast('#ffffff', colour), colour).toBeGreaterThanOrEqual(4.5)
  })
})

describe('the opening of the room', () => {
  it('is in the meeting, and a value that is not a time is ignored', () => {
    const meeting = weekly()
    expect(meeting.openedAt()).toBeUndefined()
    meeting.markOpened(1_766_000_000_000)
    expect(meeting.openedAt()).toBe(1_766_000_000_000)
    meeting.infoMap.set('opened', 'yesterday')
    expect(meeting.openedAt()).toBeUndefined()
  })
})

describe('the name of a document', () => {
  it('changes, and the document keeps its place', () => {
    const meeting = weekly()
    const before = meeting.documents().length
    meeting.openDocument({ id: 'a', doc: 'a', kind: 'board', title: 'Board' })
    meeting.openDocument({ id: 'b', doc: 'b', kind: 'text', title: 'Doc' })
    meeting.renameDocument('a', ' Actions ')
    expect(
      meeting
        .documents()
        .map(({ title }) => title)
        .slice(before),
    ).toEqual(['Actions', 'Doc'])
    expect(() => meeting.renameDocument('a', ' ')).toThrow(/title/)
  })
})
