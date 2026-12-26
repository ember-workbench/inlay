import { describe, expect, it } from 'vitest'
import {
  SHARE_CODE,
  googleCalendarUrl,
  inviteDetails,
  inviteIcs,
  outlookCalendarUrl,
  shareUrl,
} from '../src/invite.ts'
import type { Invite } from '../src/invite.ts'

// The meeting of the design (canvas "Meet: fixes, share links and invites").
const INVITE: Invite = {
  code: 'kqz-mwtr-pfa',
  url: 'https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa',
  title: 'Throughline with Tina and Devin',
  time: { start: '2026-12-21T10:00', minutes: 45, zone: 'America/Los_Angeles' },
  note: 'Quick check-in on the new site before the launch. Bring your notes.',
  agenda: [
    { title: 'Recap', minutes: 10 },
    { title: 'The new start screen', minutes: 25 },
    { title: 'Questions', minutes: 10 },
  ],
  documents: [
    { kind: 'board', title: 'Launch notes' },
    { kind: 'slides', title: 'Site review' },
  ],
}

describe('share links', () => {
  it('has a short code in the path', () => {
    expect(SHARE_CODE.test('kqz-mwtr-pfa')).toBe(true)
    for (const bad of ['kqz-mwtr', 'KQZ-MWTR-PFA', 'kqz-mwtr-pfa1', 'meet', '../etc'])
      expect(SHARE_CODE.test(bad)).toBe(false)
    expect(shareUrl('https://meet.inlay.ember-workbench.dev', 'kqz-mwtr-pfa')).toBe(
      'https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa',
    )
    expect(shareUrl('https://meet.example.org/', 'kqz-mwtr-pfa')).toBe(
      'https://meet.example.org/kqz-mwtr-pfa',
    )
  })
})

describe('invite details', () => {
  it('has the join link first, then the note, the agenda and the documents', () => {
    expect(inviteDetails(INVITE)).toBe(
      [
        'Join: https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa',
        '',
        'Quick check-in on the new site before the launch. Bring your notes.',
        '',
        'Agenda',
        '· Recap (10 min)',
        '· The new start screen (25 min)',
        '· Questions (10 min)',
        '',
        'Documents: Board "Launch notes", Slides "Site review"',
      ].join('\n'),
    )
  })

  it('leaves out the parts that the meeting does not have', () => {
    expect(inviteDetails({ ...INVITE, note: '', agenda: [], documents: [] })).toBe(
      'Join: https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa',
    )
  })
})

describe('the .ics event', () => {
  const ics = inviteIcs(INVITE, { stamp: Date.UTC(2026, 11, 20, 18, 0), sequence: 0 }) ?? ''
  const lines = ics.split('\r\n')

  it('is one VEVENT with CRLF lines', () => {
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    expect(lines[0]).toBe('BEGIN:VCALENDAR')
    expect(lines).toContain('METHOD:PUBLISH')
    expect(lines.filter(line => line === 'BEGIN:VEVENT')).toHaveLength(1)
  })

  it('has the code as its UID, and the times in UTC', () => {
    expect(lines).toContain('UID:kqz-mwtr-pfa@meet.inlay.ember-workbench.dev')
    expect(lines).toContain('SEQUENCE:0')
    expect(lines).toContain('DTSTAMP:20261220T180000Z')
    // 10:00 in Los Angeles in December is 18:00 UTC.
    expect(lines).toContain('DTSTART:20261221T180000Z')
    expect(lines).toContain('DTEND:20261221T184500Z')
    expect(lines).toContain('LOCATION:https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa')
    expect(lines).toContain('URL:https://meet.inlay.ember-workbench.dev/kqz-mwtr-pfa')
  })

  it('escapes commas, semicolons and new lines, and folds long lines at 75 octets', () => {
    const unfolded = ics.replace(/\r\n /g, '')
    expect(unfolded).toContain('SUMMARY:Throughline with Tina and Devin')
    expect(unfolded).toContain('\\n\\nAgenda\\n· Recap (10 min)')
    expect(unfolded).toContain('Documents: Board "Launch notes"\\, Slides "Site review"')
    for (const line of lines) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    const odd = inviteIcs({ ...INVITE, title: 'A; B, C\\D' }, { stamp: 0, sequence: 2 })
    expect(odd).toContain('SUMMARY:A\\; B\\, C\\\\D')
    expect(odd).toContain('SEQUENCE:2')
    const breaks = inviteIcs({ ...INVITE, title: 'A\rB\r\nC\nD' }, { stamp: 0, sequence: 0 })
    expect(breaks).toContain('SUMMARY:A\\nB\\nC\\nD\r\n')
  })

  it('has one alarm, 10 minutes before', () => {
    expect(lines).toContain('BEGIN:VALARM')
    expect(lines).toContain('TRIGGER:-PT10M')
    expect(lines).toContain('ACTION:DISPLAY')
  })
})

describe('calendar links', () => {
  it('opens a new Google Calendar event with the fields', () => {
    const url = new URL(googleCalendarUrl(INVITE) ?? '')
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('text')).toBe('Throughline with Tina and Devin')
    expect(url.searchParams.get('dates')).toBe('20261221T180000Z/20261221T184500Z')
    expect(url.searchParams.get('ctz')).toBe('America/Los_Angeles')
    expect(url.searchParams.get('location')).toBe(INVITE.url)
    expect(url.searchParams.get('details')).toBe(inviteDetails(INVITE))
  })

  it('opens a new Outlook event with the fields', () => {
    const url = new URL(outlookCalendarUrl(INVITE) ?? '')
    expect(url.origin + url.pathname).toBe('https://outlook.office.com/calendar/0/deeplink/compose')
    expect(url.searchParams.get('path')).toBe('/calendar/action/compose')
    expect(url.searchParams.get('rru')).toBe('addevent')
    expect(url.searchParams.get('subject')).toBe('Throughline with Tina and Devin')
    expect(url.searchParams.get('startdt')).toBe('2026-12-21T18:00:00Z')
    expect(url.searchParams.get('enddt')).toBe('2026-12-21T18:45:00Z')
    expect(url.searchParams.get('location')).toBe(INVITE.url)
    expect(url.searchParams.get('body')).toBe(inviteDetails(INVITE))
  })

  it('makes no event for a meeting with no time', () => {
    const none = { ...INVITE, time: undefined }
    expect(googleCalendarUrl(none)).toBeUndefined()
    expect(outlookCalendarUrl(none)).toBeUndefined()
    expect(inviteIcs(none, { stamp: 0, sequence: 0 })).toBeUndefined()
  })
})
