// The share link and the calendar invite of a meeting: the short link, the text of the event,
// the .ics file, and the links that open a new event in Google Calendar or Outlook. They are
// plain functions, so the page, the tests and a server make the same event.
import type { MeetingTime } from '@inlay-ts/core'
import { startInstant } from './setup.ts'
import { kindLabel } from './setup-kinds.ts'
import type { SetupDocument } from './setup.ts'

/** The code of a share link, for example `kqz-mwtr-pfa`. The relay makes it. */
export const SHARE_CODE = /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/

/** The share link of `code` on the site `origin`. */
export function shareUrl(origin: string, code: string): string {
  return `${origin.replace(/\/+$/, '')}/${code}`
}

/** What the invite needs from the meeting. */
export interface Invite {
  code: string
  /** The share link. */
  url: string
  title: string
  time: MeetingTime | undefined
  /** A note of the host. Empty for none. */
  note: string
  agenda: readonly { title: string; minutes: number }[]
  documents: readonly Pick<SetupDocument, 'kind' | 'title'>[]
}

/** The text of the event: the join link, the note, the agenda and the documents. */
export function inviteDetails(invite: Invite): string {
  const parts = [`Join: ${invite.url}`]
  if (invite.note.trim()) parts.push(invite.note.trim())
  if (invite.agenda.length)
    parts.push(
      ['Agenda', ...invite.agenda.map(item => `· ${item.title} (${item.minutes} min)`)].join('\n'),
    )
  if (invite.documents.length)
    parts.push(
      `Documents: ${invite.documents.map(doc => `${kindLabel(doc.kind)} "${doc.title}"`).join(', ')}`,
    )
  return parts.join('\n\n')
}

/** The start and the end of the meeting, in ms. Undefined with no time. */
function span(invite: Invite): [number, number] | undefined {
  if (!invite.time) return undefined
  const start = startInstant(invite.time)
  if (start === undefined) return undefined
  return [start, start + invite.time.minutes * 60_000]
}

/** `20261221T180000Z` */
const basic = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')
/** `2026-12-21T18:00:00Z` */
const extended = (ms: number) => new Date(ms).toISOString().replace(/\.\d+/, '')

/** A TEXT value of RFC 5545: a backslash, a semicolon, a comma and a new line are escaped. */
const text = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n?|\n/g, '\\n')

/** One content line, folded at 75 octets (RFC 5545, 3.1). A fold never cuts a character. */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const out: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    // The first line has 75 octets; each next line starts with a space, so it has 74 more.
    if (size + bytes > (out.length ? 74 : 75)) {
      out.push(current)
      current = ''
      size = 0
    }
    current += char
    size += bytes
  }
  out.push(current)
  return out.join('\r\n ')
}

/**
 * The .ics file of the invite. The UID is the code, so each new version (a higher `sequence`)
 * moves the same event in a calendar. The times are in UTC: a TZID needs a VTIMEZONE block, and a
 * meeting that does not repeat shows the same in each calendar.
 */
export function inviteIcs(
  invite: Invite,
  options: { stamp: number; sequence: number },
): string | undefined {
  const times = span(invite)
  if (!times) return undefined
  const host = new URL(invite.url).host
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Inlay//Inlay Meet//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${invite.code}@${host}`,
    `SEQUENCE:${options.sequence}`,
    `DTSTAMP:${basic(options.stamp)}`,
    `DTSTART:${basic(times[0])}`,
    `DTEND:${basic(times[1])}`,
    `SUMMARY:${text(invite.title)}`,
    `DESCRIPTION:${text(inviteDetails(invite))}`,
    `LOCATION:${text(invite.url)}`,
    `URL:${invite.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${text(invite.title)}`,
    'TRIGGER:-PT10M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(fold).join('\r\n')}\r\n`
}

/** A link that opens a new event in Google Calendar, filled in. Undefined with no time. */
export function googleCalendarUrl(invite: Invite): string | undefined {
  const times = span(invite)
  if (!times || !invite.time) return undefined
  const url = new URL('https://calendar.google.com/calendar/render')
  url.searchParams.set('action', 'TEMPLATE')
  url.searchParams.set('text', invite.title)
  url.searchParams.set('dates', `${basic(times[0])}/${basic(times[1])}`)
  url.searchParams.set('ctz', invite.time.zone)
  url.searchParams.set('details', inviteDetails(invite))
  url.searchParams.set('location', invite.url)
  return url.toString()
}

/** A link that opens a new event in Outlook on the web, filled in. Undefined with no time. */
export function outlookCalendarUrl(invite: Invite): string | undefined {
  const times = span(invite)
  if (!times) return undefined
  const url = new URL('https://outlook.office.com/calendar/0/deeplink/compose')
  url.searchParams.set('path', '/calendar/action/compose')
  url.searchParams.set('rru', 'addevent')
  url.searchParams.set('subject', invite.title)
  url.searchParams.set('startdt', extended(times[0]))
  url.searchParams.set('enddt', extended(times[1]))
  url.searchParams.set('body', inviteDetails(invite))
  url.searchParams.set('location', invite.url)
  return url.toString()
}
