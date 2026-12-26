import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LIVERY,
  Meeting,
  MemoryMap,
  ROOM_BRAND_LIMIT,
  ROOM_FONTS,
  ROOM_RADII,
} from '@inlay-ts/core'
import type { RecordMap } from '@inlay-ts/core'
import {
  ACME_LEGAL_LIVERY,
  DESIGN_ANSWERS,
  dropRoles,
  LIVERY_FONTS,
  LIVERY_RADII,
  liveryNote,
  liveryStyle,
  minutesLeft,
  startInstant,
  openRoom,
  roomWhen,
  SAMPLE_DROPS,
  ScriptedSetupAgent,
  SETUP_INTRO,
  SETUP_READY,
  SetupDraft,
  setupWhen,
  textsFromDefault,
} from '../src/setup.ts'

const LIBRARY = [
  { doc: 'sheet-q4', kind: 'sheet' as const, title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides' as const, title: 'Hiring plan' },
]

function memoryMeeting(): Meeting {
  const maps = new Map<string, RecordMap>()
  return new Meeting({
    map: name => {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  })
}

describe('the time texts', () => {
  it('say the day, the start, the end and the zone, as the setup page shows them', () => {
    expect(setupWhen('2027-01-14', '10:00', 45, 'America/New_York')).toBe(
      'Thu Jan 14, 10:00 to 10:45 AM Eastern',
    )
    expect(setupWhen('2027-01-14', '11:30', 60, 'America/Los_Angeles')).toBe(
      'Thu Jan 14, 11:30 AM to 12:30 PM Pacific',
    )
    expect(setupWhen('', '10:00', 45, 'America/New_York')).toBe('Set a date and a start time')
  })

  it('say the time as the room shows it', () => {
    expect(roomWhen({ start: '2027-01-14T10:00', minutes: 45, zone: 'America/New_York' })).toBe(
      'Thu Jan 14, 10:00 to 10:45 AM Eastern',
    )
    expect(roomWhen({ start: '2027-01-14T11:30', minutes: 60, zone: 'Europe/Paris' })).toBe(
      'Thu Jan 14, 11:30 AM to 12:30 PM Central European',
    )
    expect(roomWhen({})).toBe('')
  })
})

describe('SetupDraft', () => {
  it('adds the minutes of the agenda and compares them with the length', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setMinutes(45)
    draft.addAgendaItem('Review', 10)
    draft.addAgendaItem('Hiring', 15)
    expect(draft.total).toBe(25)
    expect(draft.fit).toEqual({ state: 'free', minutes: 20 })
    draft.addAgendaItem('Budget', 20)
    expect(draft.fit).toEqual({ state: 'fits', minutes: 0 })
    draft.addAgendaItem('Next steps')
    expect(draft.agenda.at(-1)?.minutes).toBe(5)
    expect(draft.fit).toEqual({ state: 'over', minutes: 5 })
    draft.removeAgendaItem(draft.agenda[0]!.id)
    expect(draft.total).toBe(40)
  })

  it('links a document of the library, or makes a new one, and removes it', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.linkDocument(LIBRARY[0]!)
    draft.newDocument('board', 'Denver office options')
    expect(draft.documents.map(({ kind, title, source }) => [kind, title, source])).toEqual([
      ['sheet', 'Q4 numbers', 'linked'],
      ['board', 'Denver office options', 'new'],
    ])
    expect(() => draft.newDocument('board', '  ')).toThrow(/title/)
    draft.removeDocument(draft.documents[0]!.id)
    expect(draft.documents).toHaveLength(1)
  })

  it('takes a livery from a drop, with the role of each colour', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.dropColours(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
    expect(draft.livery).toEqual(ACME_LEGAL_LIVERY)
    expect(dropRoles(draft.roles)).toEqual([
      { hex: '#1e3a5f', role: 'Accent: buttons and marks' },
      { hex: '#b7791f', role: 'Not used. White text on it is 3.6:1, under 4.5:1.' },
      { hex: '#fbf8f3', role: 'Background' },
    ])
  })
})

describe('the minutes of an agenda item of the draft', () => {
  it('are the default when they are not a whole number over 0, so the room can open', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer('Standup tomorrow at 9. Agenda: intros 0 min, demo 10', draft)
    draft.addAgendaItem('End', 2.5)
    expect(draft.agenda.map(item => item.minutes)).toEqual([5, 10, 5])
    const meeting = memoryMeeting()
    await openRoom(meeting, draft.preset(), { host: 'joe', createDocument: async () => 'doc' })
    expect(meeting.agendaItems().map(item => item.title)).toEqual(['Intros', 'Demo', 'End'])
  })
})

describe('the livery of the draft', () => {
  it('takes the whole first character of the brand as the mark', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setBrand('🚀 Rocket')
    expect(draft.livery.mark).toBe('🚀')
  })

  it('changes the brand, the mark and the tenant together, and forgets the sample', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.dropColours([], ACME_LEGAL_LIVERY)
    draft.sample = 'acme'
    draft.setBrand('Harbour Dental')
    expect(draft.livery).toMatchObject({
      brand: 'Harbour Dental',
      mark: 'H',
      tenant: 'harbour-dental',
    })
    expect(draft.sample).toBeUndefined()
  })

  it('keeps a brand name of up to ROOM_BRAND_LIMIT characters, as a room can keep it', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setBrand('A'.repeat(ROOM_BRAND_LIMIT + 10))
    expect(draft.livery.brand).toHaveLength(ROOM_BRAND_LIMIT)
  })

  it('offers the corners and the fonts that a room livery takes', () => {
    expect(LIVERY_RADII.map(radius => radius.value)).toEqual(ROOM_RADII)
    expect(LIVERY_FONTS.map(({ file, name }) => ({ font: file, name }))).toEqual(ROOM_FONTS)
  })

  it('changes a colour, the corners and the font, and the roles follow the livery', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.dropColours(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
    draft.setColour('accent', '#B7791F')
    draft.setRadius('14px')
    draft.setFont('sans')
    expect(draft.livery).toMatchObject({
      accent: '#b7791f',
      radius: '14px',
      font: 'system-ui, sans-serif',
      fontName: 'The system sans',
    })
    expect(draft.roles.map(role => role.role)).toEqual(['unused', 'accent', 'background'])
  })

  it('takes pasted hex codes once each, and resets to the default', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    expect(draft.pasteColours('no codes')).toBe(false)
    expect(draft.pasteColours('#0e7490, #0B1720 and #0e7490')).toBe(true)
    expect(draft.colours).toEqual(['#0e7490', '#0b1720'])
    expect(draft.livery).toMatchObject({ accent: '#0e7490', background: '#0b1720' })
    draft.resetLivery()
    expect(draft.livery).toEqual(DEFAULT_LIVERY)
    expect(draft.colours).toEqual([])
  })
})

describe('liveryNote', () => {
  it('says what the agent did with the colours, as the design says it', () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.dropColours(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME_LEGAL_LIVERY)
    expect(liveryNote(draft.livery, draft.roles)).toBe(
      'I read 3 colours. #1e3a5f is the accent, because white text on it passes the contrast check. I did not use 1 colour: text on it is hard to read. I made the text and tile colours from these. Change each one in the form.',
    )
    expect(liveryNote(DEFAULT_LIVERY, [])).toBe(
      'No colours, so the meeting keeps the default livery: plain, with no brand. You can give colours later. The meeting does not change.',
    )
  })
})

describe('textsFromDefault', () => {
  it('counts the texts that come from the default catalog', () => {
    const { fromDefault, total } = textsFromDefault({})
    expect(fromDefault).toBe(total)
    expect(textsFromDefault({ join: 'Rejoindre' }).fromDefault).toBe(total - 1)
  })
})

describe('ScriptedSetupAgent', () => {
  it('asks the five questions of the design, and fills the draft from the answers', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ library: LIBRARY, today: '2026-12-17' })
    expect(agent.transcript.map(entry => entry.text)).toEqual([SETUP_INTRO])
    expect(agent.question()).toBe('What is the name of the meeting?')
    for (const answer of DESIGN_ANSWERS) await agent.answer(answer, draft)
    expect(agent.question()).toBe(
      'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
    )
    const acme = SAMPLE_DROPS.find(sample => sample.id === 'acme')!
    await agent.drop(acme.colours, draft, acme.livery)
    expect(agent.answered).toBe(5)
    expect(agent.question()).toBeUndefined()

    expect(draft.name).toBe('Q1 planning')
    expect([draft.date, draft.start, draft.minutes, draft.zone]).toEqual([
      '2027-01-14',
      '10:00',
      45,
      'America/New_York',
    ])
    expect(draft.agenda.map(({ title, minutes }) => [title, minutes])).toEqual([
      ['Review of Q4 numbers', 10],
      ['Hiring plan', 15],
      ['Budget for the Denver office', 15],
      ['Next steps', 5],
    ])
    expect(draft.documents.map(({ kind, title, source }) => [kind, title, source])).toEqual([
      ['sheet', 'Q4 numbers', 'linked'],
      ['slides', 'Hiring plan', 'linked'],
      ['board', 'Denver office options', 'new'],
    ])
    expect(draft.livery).toEqual(ACME_LEGAL_LIVERY)
    expect(agent.transcript.filter(entry => entry.from === 'person').map(e => e.filled)).toEqual([
      'Filled: Name',
      'Filled: Date, Start, Length, Time zone',
      'Filled: Agenda, 4 items',
      'Filled: Documents, 3 (1 new)',
    ])
    expect(agent.transcript.at(-2)?.text).toMatch(/^I read 3 colours\./)
    expect(agent.transcript.at(-1)?.text).toBe(SETUP_READY)
  })

  it('reads a whole meeting from one message, and asks only for what is missing', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer(
      "Joe's test meeting, 9 pm today for an hour. Agenda: intros 10 min, the demo 30, questions 20. Open a board for notes.",
      draft,
    )
    expect(draft.name).toBe("Joe's test meeting")
    expect([draft.date, draft.start, draft.minutes]).toEqual(['2026-12-19', '21:00', 60])
    expect(draft.agenda.map(({ title, minutes }) => `${title} ${minutes}`)).toEqual([
      'Intros 10',
      'The demo 30',
      'Questions 20',
    ])
    expect(draft.documents.map(({ kind, title }) => `${kind} ${title}`)).toEqual(['board Notes'])
    expect(agent.answered).toBe(4)
    expect(agent.transcript.map(entry => entry.from)).toEqual([
      'agent',
      'person',
      'summary',
      'agent',
      'drops',
    ])
    expect(agent.transcript.at(-2)?.text).toBe(
      'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
    )

    // "No" keeps the colours, and the interview is done.
    await agent.answer('Use my usual colours', draft)
    expect(agent.answered).toBe(5)
    expect(agent.question()).toBeUndefined()
    expect(agent.transcript.at(-1)?.text).toBe(SETUP_READY)
  })

  it('reads a date with a typing error, and asks for the part of the time that is missing', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer('Weekly sync', draft)
    await agent.answer('Dev 19th 2026', draft)
    expect(draft.date).toBe('2026-12-19')
    expect(agent.question()).toBe('What time does it start?')
    await agent.answer('9 pm', draft)
    expect(draft.start).toBe('21:00')
    expect(agent.question()).toBe('What is on the agenda? Paste a list, or drop a document.')
  })

  it('gives a hint when it finds no time, and the question stays', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer('Weekly sync', draft)
    await agent.answer('Soon', draft)
    expect(agent.answered).toBe(1)
    expect(agent.transcript.at(-1)?.text).toBe(
      'I did not find a day or a time. Try: today at 9 pm for an hour, or Thursday 14 January at 10 for 45 minutes.',
    )
  })

  it('skips a question that the person says no to', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer('Weekly sync tomorrow at 10 for 30 minutes', draft)
    expect(agent.question()).toBe('What is on the agenda? Paste a list, or drop a document.')
    await agent.answer('No', draft)
    expect(agent.question()).toBe(
      'Which documents do you need in the meeting? Name them, drop files, or ask for a new one.',
    )
    await agent.answer('none', draft)
    expect(agent.answered).toBe(4)
    expect(draft.agenda).toEqual([])
    expect(draft.documents).toEqual([])
  })

  it('changes a field after the interview', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-19' })
    await agent.answer(
      'Weekly sync tomorrow at 10 for 30 minutes. Agenda: news. Add a poll.',
      draft,
    )
    await agent.answer('no', draft)
    expect(agent.question()).toBeUndefined()
    await agent.answer('make it 45 minutes', draft)
    expect(draft.minutes).toBe(45)
    expect(agent.transcript.at(-1)?.text).toBe(
      'I changed the length. Check the meeting when it is right.',
    )
    await agent.answer('thanks', draft)
    expect(agent.transcript.at(-1)?.text).toBe(
      'I did not find a change. Name the time, the length, the agenda, a document or colours.',
    )
  })

  it('takes hex codes that the person types as a drop', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-17' })
    for (const answer of DESIGN_ANSWERS) await agent.answer(answer, draft)
    await agent.answer('#0e7490 and #0b1720', draft)
    expect(draft.livery.accent).toBe('#0e7490')
    expect(draft.livery.background).toBe('#0b1720')
    expect(agent.answered).toBe(5)
  })

  it('says what it did with each answer', async () => {
    const agent = new ScriptedSetupAgent({ library: LIBRARY, today: '2026-12-19' })
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const said = async (text: string) => {
      const before = agent.transcript.length
      await agent.answer(text, draft)
      return agent.transcript
        .slice(before)
        .map(({ from, text, filled }) => (filled === undefined ? [from, text] : [from, filled]))
    }
    expect(await said('  ')).toEqual([])
    expect(await said('a meeting')).toEqual([
      ['person', 'a meeting'],
      ['agent', 'I did not understand. Try again.'],
    ])
    expect(await said('Budget. Agenda: one')).toEqual([
      ['person', 'Filled: Name, Agenda, 1 item'],
      ['summary', ''],
      ['agent', 'When does it start, and how long is it?'],
    ])
    expect(await said('tomorrow for an hour, Eastern')).toEqual([
      ['person', 'Filled: Date, Length, Time zone'],
      ['summary', ''],
      ['agent', 'What time does it start?'],
    ])
    expect((await said('at 10')).map(([from]) => from)).toEqual(['person', 'summary', 'agent'])
    expect(await said('the Hiring plan')).toEqual([
      ['person', 'Filled: Documents, 1'],
      ['summary', ''],
      [
        'agent',
        'Do you have brand colours? Drop a logo, paste hex codes, or give the address of your site.',
      ],
      ['drops', ''],
    ])
    expect(await said('no')).toEqual([
      ['person', 'no'],
      ['agent', SETUP_READY],
    ])
    expect(await said('hm')).toEqual([
      ['person', 'hm'],
      [
        'agent',
        'I did not find a change. Name the time, the length, the agenda, a document or colours.',
      ],
    ])
    expect((await said('#1e40af')).map(([from]) => from)).toEqual(['person', 'agent'])
    expect(await said('Agenda: one, two\n\nAdd a new poll')).toEqual([
      ['person', 'Filled: Agenda, 2 items, Documents, 1 (1 new)'],
      ['summary', ''],
      ['agent', 'I changed the agenda and documents. Check the meeting when it is right.'],
    ])
    expect(agent.answered).toBe(5)
  })

  it('does not read a site: it asks for hex codes', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ today: '2026-12-17' })
    for (const answer of DESIGN_ANSWERS) await agent.answer(answer, draft)
    await agent.answer('acme.example', draft)
    expect(agent.answered).toBe(4)
    expect(agent.transcript.at(-1)?.text).toMatch(/hex codes/)
  })

  it('takes the date of today on the clock of the host', () => {
    const agent = new ScriptedSetupAgent({ now: new Date(2026, 11, 19, 21, 30) })
    expect(agent.today).toBe('2026-12-19')
  })
})

describe('openRoom', () => {
  it('writes the title, the time, the agenda with minutes and the documents', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    const agent = new ScriptedSetupAgent({ library: LIBRARY, today: '2026-12-17' })
    for (const answer of DESIGN_ANSWERS) await agent.answer(answer, draft)
    draft.dropColours([], ACME_LEGAL_LIVERY)
    const meeting = memoryMeeting()
    const made: string[] = []
    let id = 0
    await openRoom(meeting, draft.preset(), {
      host: 'ana',
      newId: () => `id-${++id}`,
      createDocument: (kind, title) => {
        made.push(`${kind} ${title}`)
        return Promise.resolve(`new-${kind}`)
      },
    })
    expect(made).toEqual(['board Denver office options'])
    expect(meeting.info()).toEqual({
      title: 'Q1 planning',
      tenant: 'acme-legal',
      start: '2027-01-14T10:00',
      minutes: 45,
      zone: 'America/New_York',
    })
    expect(meeting.roleOf('ana')).toBe('host')
    expect(meeting.agendaItems().map(({ title, minutes }) => [title, minutes])).toEqual([
      ['Review of Q4 numbers', 10],
      ['Hiring plan', 15],
      ['Budget for the Denver office', 15],
      ['Next steps', 5],
    ])
    expect(meeting.documents().map(({ doc, kind, title }) => [doc, kind, title])).toEqual([
      ['sheet-q4', 'sheet', 'Q4 numbers'],
      ['slides-hiring', 'slides', 'Hiring plan'],
      ['new-board', 'board', 'Denver office options'],
    ])
    // The livery of the room, so the page of each guest shows it (2026-12-17).
    expect(meeting.livery()).toEqual(ACME_LEGAL_LIVERY)
  })

  it('makes no document and writes nothing when the livery is not one that a room keeps', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setName('Standup')
    draft.newDocument('board', 'Notes')
    draft.livery = { ...draft.livery, radius: '99px' }
    const meeting = memoryMeeting()
    const made: string[] = []
    await expect(
      openRoom(meeting, draft.preset(), {
        host: 'ana',
        createDocument: kind => {
          made.push(kind)
          return Promise.resolve('x')
        },
      }),
    ).rejects.toThrow(/radius/)
    expect(made).toEqual([])
    expect(meeting.info()).toEqual({ title: '', tenant: '' })
  })

  it('writes no time when the draft has no date', async () => {
    const draft = new SetupDraft({ zone: 'America/New_York' })
    draft.setName('Standup')
    draft.setDate('')
    const meeting = memoryMeeting()
    await openRoom(meeting, draft.preset(), {
      host: 'ana',
      createDocument: () => Promise.resolve('x'),
    })
    expect(meeting.info()).toEqual({ title: 'Standup', tenant: 'meetings' })
  })
})

describe('the time of the room', () => {
  const time = { start: '2027-01-14T10:00', minutes: 45, zone: 'America/New_York' }

  it('gives the instant of a start on the wall clock of its time zone', () => {
    expect(startInstant(time)).toBe(Date.parse('2027-01-14T15:00:00Z'))
    expect(startInstant({ start: '2027-07-01T10:00', zone: 'America/New_York' })).toBe(
      Date.parse('2027-07-01T14:00:00Z'),
    )
    expect(startInstant({ start: '2027-01-14T10:00', zone: 'Not/AZone' })).toBeUndefined()
    expect(startInstant({})).toBeUndefined()
  })

  it('gives the minutes left while the meeting runs', () => {
    expect(minutesLeft(time, Date.parse('2027-01-14T15:13:00Z'))).toBe(32)
    expect(minutesLeft(time, Date.parse('2027-01-14T15:44:30Z'))).toBe(1)
    expect(minutesLeft(time, Date.parse('2027-01-14T14:59:00Z'))).toBeUndefined()
    expect(minutesLeft(time, Date.parse('2027-01-14T15:45:00Z'))).toBeUndefined()
  })
})

describe('liveryStyle', () => {
  it('gives the custom properties of the livery and the Joinery tokens of a room', () => {
    const style = liveryStyle(ACME_LEGAL_LIVERY)
    expect(style).toContain('--inlay-meeting-accent: #1e3a5f')
    expect(style).toContain("--inlay-meeting-font: Georgia, 'Times New Roman', serif")
    expect(style).toContain('--background: #fbf8f3')
    expect(style).toContain('--foreground: #1b2430')
    expect(style).toContain('--primary: #1e3a5f')
    expect(style).toContain('--primary-foreground: #ffffff')
    expect(style).toContain('--muted: #ece6da')
    expect(style).toContain('--radius: 3px')
    expect(style).not.toMatch(/[{}]/)
  })
})
