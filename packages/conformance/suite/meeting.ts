// Meetings on each engine (ADR 0006): the agenda, the chat, the transcript, the hands, the
// reactions, the documents, the roles and the requests of two offline peers converge.
import { afterEach, describe, expect, it } from 'vitest'
import { createDoc, DEFAULT_LIVERY, openDoc } from '@inlay-ts/core'
import type { Meeting } from '@inlay-ts/core'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'
import { sync } from '../src/index.ts'

/** The parts of a meeting that each peer shows. */
function view(meeting: Meeting, now: number) {
  return {
    info: meeting.info(),
    agenda: meeting.agendaItems().map(({ id, title, done }) => ({ id, title, done })),
    chat: meeting.messages(),
    transcribing: meeting.transcribing(),
    transcript: meeting.transcript(),
    hands: meeting.hands(),
    reactions: meeting.reactions(now),
    documents: meeting.documents().map(({ id, doc, kind, title }) => ({ id, doc, kind, title })),
    roles: meeting.roles(),
    requests: meeting.requests(),
  }
}

/** Runs the meeting tests on the documents of `engine`. */
export function meetingSuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []
  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  /** Ana makes the meeting; Ben and Chi load it, and the three go offline. */
  function three(): [DocHandle, DocHandle, DocHandle] {
    const ana = engine().create()
    open.push(ana)
    createDoc(ana, 'meeting').setup({ title: 'Weekly', tenant: 'acme', host: 'ana' })
    openDoc(ana, 'meeting').addAgendaItem({ id: 'news', title: 'News' })
    const ben = engine().load(ana.snapshot())
    const chi = engine().load(ana.snapshot())
    open.push(ben, chi)
    return [ana, ben, chi]
  }

  const syncAll = (handles: DocHandle[]) => {
    for (const a of handles) for (const b of handles) if (a !== b) sync(a, b)
  }

  describe('meetings', () => {
    it('keep the writes of three offline peers, and each peer shows the same meeting', () => {
      const [ana, ben, chi] = three()
      const a = openDoc(ana, 'meeting')
      const b = openDoc(ben, 'meeting')
      const c = openDoc(chi, 'meeting')
      a.say({ id: 'a1', user: 'ana', name: 'Ana', text: 'Hello', at: 1000 })
      b.say({ id: 'b1', user: 'ben', name: 'Ben', text: 'Hi', at: 1000 })
      c.say({ id: 'c1', user: 'chi', name: 'Chi', text: 'Hey', at: 900 })
      b.raiseHand({ user: 'ben', name: 'Ben', at: 1100 })
      c.raiseHand({ user: 'chi', name: 'Chi', at: 1050 })
      a.react({ user: 'ana', name: 'Ana', reaction: 'clap', at: 1200 })
      b.react({ user: 'ben', name: 'Ben', reaction: 'heart', at: 1300 })
      // Two items at the same place: both stay, in one order.
      a.addAgendaItem({ id: 'plans', title: 'Plans' }, { after: 'news' })
      b.addAgendaItem({ id: 'risks', title: 'Risks' }, { after: 'news' })
      c.setAgendaDone('news', true)
      a.openDocument({ id: 'd1', doc: 'board-1', kind: 'board', title: 'Board' })
      c.openDocument({ id: 'd2', doc: 'poll-1', kind: 'poll', title: 'Poll' })
      a.setRole('ana', 'ben', 'cohost')
      a.request('ana', { id: 'r1', type: 'mute', target: 'chi', at: 1400 })
      syncAll([ana, ben, chi])

      const views = [a, b, c].map(meeting => view(meeting, 2000))
      expect(views[1]).toEqual(views[0])
      expect(views[2]).toEqual(views[0])
      const shown = views[0]!
      expect(shown.info).toEqual({ title: 'Weekly', tenant: 'acme' })
      expect(shown.chat.map(message => message.id)).toEqual(['c1', 'a1', 'b1'])
      expect(shown.hands.map(hand => hand.user)).toEqual(['chi', 'ben'])
      expect(shown.reactions.map(reaction => reaction.reaction)).toEqual(['clap', 'heart'])
      expect(shown.agenda.map(item => item.id).sort()).toEqual(['news', 'plans', 'risks'])
      expect(shown.agenda[0]).toEqual({ id: 'news', title: 'News', done: true })
      expect(shown.documents.map(document => document.id).sort()).toEqual(['d1', 'd2'])
      expect(shown.roles).toEqual([
        { user: 'ana', role: 'host' },
        { user: 'ben', role: 'cohost' },
      ])
      expect(shown.requests.map(request => request.id)).toEqual(['r1'])
    })

    it('keep one hand and one reaction for a user who writes on two devices offline', () => {
      const [ana, laptop] = three()
      const phone = engine().load(laptop.snapshot())
      open.push(phone)
      openDoc(laptop, 'meeting').raiseHand({ user: 'ben', name: 'Ben', at: 1000 })
      openDoc(phone, 'meeting').raiseHand({ user: 'ben', name: 'Ben', at: 1500 })
      openDoc(laptop, 'meeting').react({ user: 'ben', name: 'Ben', reaction: 'clap', at: 1000 })
      openDoc(phone, 'meeting').react({ user: 'ben', name: 'Ben', reaction: 'party', at: 1500 })
      syncAll([ana, laptop, phone])
      const views = [ana, laptop, phone].map(handle => view(openDoc(handle, 'meeting'), 2000))
      expect(views[0]!.hands).toHaveLength(1)
      expect(views[0]!.reactions).toHaveLength(1)
      expect(views[1]).toEqual(views[0])
      expect(views[2]).toEqual(views[0])
    })

    it('keep one presenter when two peers present offline at the same time', () => {
      const [ana, ben, chi] = three()
      openDoc(ana, 'meeting').openDocument({ id: 'd1', doc: 'board-1', kind: 'board', title: 'B' })
      syncAll([ana, ben, chi])
      openDoc(ana, 'meeting').present({ user: 'ana', name: 'Ana', document: 'd1', at: 1000 })
      openDoc(ben, 'meeting').present({ user: 'ben', name: 'Ben', document: 'd1', at: 1000 })
      syncAll([ana, ben, chi])
      const shown = [ana, ben, chi].map(handle => openDoc(handle, 'meeting').presentation())
      expect(['ana', 'ben']).toContain(shown[0]?.user)
      expect(shown[1]).toEqual(shown[0])
      expect(shown[2]).toEqual(shown[0])
    })

    it('end the presentation on each peer when a peer closes the document offline', () => {
      const [ana, ben] = three()
      openDoc(ana, 'meeting').openDocument({ id: 'd1', doc: 'board-1', kind: 'board', title: 'B' })
      sync(ana, ben)
      openDoc(ana, 'meeting').present({ user: 'ana', name: 'Ana', document: 'd1', at: 1000 })
      openDoc(ben, 'meeting').closeDocument('d1')
      sync(ana, ben)
      expect(openDoc(ana, 'meeting').presentation()).toBeNull()
      expect(openDoc(ben, 'meeting').presentation()).toBeNull()
    })

    it('converge on the time and the minutes of the agenda (2026-12-17)', () => {
      const [ana, ben, chi] = three()
      // The document of three() has no time and no minutes: an old document still reads.
      expect(openDoc(ben, 'meeting').info()).toEqual({ title: 'Weekly', tenant: 'acme' })
      expect(openDoc(ben, 'meeting').agendaItems()[0]?.minutes).toBeUndefined()
      openDoc(ana, 'meeting').setTime({
        start: '2027-01-14T10:00',
        minutes: 45,
        zone: 'America/New_York',
      })
      openDoc(ben, 'meeting').setAgendaMinutes('news', 10)
      openDoc(chi, 'meeting').addAgendaItem({ id: 'next', title: 'Next steps', minutes: 5 })
      syncAll([ana, ben, chi])
      const shown = [ana, ben, chi].map(handle => {
        const meeting = openDoc(handle, 'meeting')
        return {
          info: meeting.info(),
          agenda: meeting.agendaItems().map(({ id, minutes }) => ({ id, minutes })),
        }
      })
      expect(shown[0]).toEqual({
        info: {
          title: 'Weekly',
          tenant: 'acme',
          start: '2027-01-14T10:00',
          minutes: 45,
          zone: 'America/New_York',
        },
        agenda: [
          { id: 'news', minutes: 10 },
          { id: 'next', minutes: 5 },
        ],
      })
      expect(shown[1]).toEqual(shown[0])
      expect(shown[2]).toEqual(shown[0])
    })

    it('converge on one livery of the room, and each peer ignores one that is not valid (2026-12-17)', () => {
      const [ana, ben, chi] = three()
      expect(openDoc(ben, 'meeting').livery()).toBeUndefined()
      const acme = { ...DEFAULT_LIVERY, brand: 'Acme Legal', accent: '#1e3a5f', radius: '3px' }
      const tide = { ...DEFAULT_LIVERY, brand: 'Tidewater', background: '#0b1720', radius: '14px' }
      openDoc(ana, 'meeting').setLivery(acme)
      openDoc(ben, 'meeting').setLivery(tide)
      syncAll([ana, ben, chi])
      const shown = [ana, ben, chi].map(handle => openDoc(handle, 'meeting').livery())
      expect(['Acme Legal', 'Tidewater']).toContain(shown[0]?.brand)
      expect(shown[1]).toEqual(shown[0])
      expect(shown[2]).toEqual(shown[0])
      // A peer writes a value by hand, with CSS in a colour. No peer reads it.
      openDoc(chi, 'meeting').infoMap.set('livery', {
        brand: 'Acme Legal',
        accent: 'red; background: url(x)',
        accentForeground: '#ffffff',
        background: '#ffffff',
        foreground: '#172026',
        tile: '#f4f7f8',
        radius: '3px',
        font: 'Georgia, serif',
      })
      syncAll([ana, ben, chi])
      for (const handle of [ana, ben, chi]) {
        expect(openDoc(handle, 'meeting').livery()).toBeUndefined()
        expect(openDoc(handle, 'meeting').info()).toEqual({ title: 'Weekly', tenant: 'acme' })
      }
    })

    it('keep the lines of the transcript of three offline peers in one order', () => {
      const [ana, ben, chi] = three()
      openDoc(ana, 'meeting').setTranscribing('ana', true)
      syncAll([ana, ben, chi])
      openDoc(ana, 'meeting').addLine({ id: 'a1', user: 'ana', name: 'Ana', text: 'One', at: 1000 })
      openDoc(ben, 'meeting').addLine({ id: 'b1', user: 'ben', name: 'Ben', text: 'Two', at: 1000 })
      openDoc(chi, 'meeting').addLine({ id: 'c1', user: 'chi', name: 'Chi', text: 'Zero', at: 900 })
      syncAll([ana, ben, chi])
      const views = [ana, ben, chi].map(handle => view(openDoc(handle, 'meeting'), 2000))
      expect(views[0]!.transcribing).toBe(true)
      expect(views[0]!.transcript.map(line => line.id)).toEqual(['c1', 'a1', 'b1'])
      expect(views[1]).toEqual(views[0])
      expect(views[2]).toEqual(views[0])
    })

    it('converge when a peer lowers a hand and an other peer reads it', () => {
      const [ana, ben] = three()
      openDoc(ben, 'meeting').raiseHand({ user: 'ben', name: 'Ben', at: 1000 })
      sync(ana, ben)
      expect(openDoc(ana, 'meeting').hasHand('ben')).toBe(true)
      openDoc(ben, 'meeting').lowerHand('ben')
      openDoc(ana, 'meeting').removeAgendaItem('news')
      sync(ana, ben)
      for (const handle of [ana, ben]) {
        expect(openDoc(handle, 'meeting').hands()).toEqual([])
        expect(openDoc(handle, 'meeting').agendaItems()).toEqual([])
      }
    })
  })
}
