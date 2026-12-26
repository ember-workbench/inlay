// The short link of a room on the meet page: the card of the meeting goes to the relay, which
// gives a code (relay/src/codes.ts). The card picture is drawn here, in the page, so the relay
// needs no renderer: a chat app shows it when someone pastes the link.
import { startInstant } from '@inlay-ts/ember'
import type { Livery, MeetingTime } from '@inlay-ts/core'

/** The card of a meeting, as the relay keeps it. */
export interface ShareCard {
  room: string
  title: string
  brand: string
  time?: MeetingTime | undefined
  start?: number | undefined
  end?: number | undefined
  colours: { background: string; foreground: string; accent: string }
}

/** What the relay gives for a code. */
export interface ShareInfo extends ShareCard {
  code: string
  image: boolean
}

const HEX = /^#[0-9a-f]{6}$/i
const hex = (value: string, fallback: string) => (HEX.test(value) ? value : fallback)

/** The card of the room `room`: the title and the time of its meeting, in its colours. */
export function shareCard(
  room: string,
  meeting: { title: string; time: MeetingTime | undefined },
  livery: Livery,
): ShareCard {
  const time = meeting.time
  const start = time ? startInstant(time) : undefined
  return {
    room,
    title: meeting.title || 'Inlay Meet',
    brand: livery.brand,
    ...(time && start !== undefined ? { time, start, end: start + time.minutes * 60_000 } : {}),
    colours: {
      background: hex(livery.background, '#0c1115'),
      foreground: hex(livery.foreground, '#e6ecef'),
      accent: hex(livery.accent, '#34d399'),
    },
  }
}

/** `Mon 21 Dec · 10:00–10:45 AM PT`, as the card shows it. Empty with no time. */
export function cardWhen(card: Pick<ShareCard, 'time' | 'start' | 'end'>): string {
  if (!card.time || card.start === undefined || card.end === undefined) return ''
  const zone = card.time.zone
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(card.start)
  const hour = (at: number, name: boolean) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hour: 'numeric',
      minute: '2-digit',
      ...(name ? { timeZoneName: 'short' } : {}),
    }).format(at)
  const from = hour(card.start, false)
  const to = hour(card.end, true)
  // `10:00 AM` and `10:45 AM PST` give `10:00–10:45 AM PST`.
  const samePeriod = from.slice(-2) === to.split(' ')[1]
  return `${day} · ${samePeriod ? from.slice(0, -3) : from}–${to}`
}

/** The lines of `text` in `width` px with the font of `context`, at most `max` lines. */
function wrap(context: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (context.measureText(next).width <= width || !line) line = next
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  if (lines.length > max) {
    lines.length = max
    lines[max - 1] = `${lines[max - 1]!.replace(/\s*\S*$/, '')}…`
  }
  return lines
}

/** Draws the pill at the top right of the card. */
function drawPill(
  context: CanvasRenderingContext2D,
  { background, accent }: ShareCard['colours'],
  font: string,
): void {
  context.font = `600 26px ${font}`
  const pill = 'Video meeting'
  const width = context.measureText(pill).width + 44
  context.fillStyle = accent
  context.beginPath()
  context.roundRect(1200 - 72 - width, 70, width, 52, 26)
  context.fill()
  context.fillStyle = background
  context.fillText(pill, 1200 - 72 - width + 22, 105)
}

/** The picture of `canvas` as a PNG in base64. */
async function pngOf(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'))
  if (!blob) throw new Error('The browser made no picture.')
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The card picture: 1200 x 630, in the colours of the meeting, as a PNG in base64. */
export async function drawCard(
  card: ShareCard,
  font = 'Inter, system-ui, sans-serif',
): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = 1200
  canvas.height = 630
  const context = canvas.getContext('2d')
  if (!context) throw new Error('The browser has no canvas.')
  const { background, foreground } = card.colours
  context.fillStyle = background
  context.fillRect(0, 0, 1200, 630)
  context.textBaseline = 'alphabetic'
  // The brand, at the top left.
  context.fillStyle = foreground
  context.font = `800 44px ${font}`
  context.fillText(card.brand || 'Inlay Meet', 72, 110)
  drawPill(context, card.colours, font)
  // The title and the time, at the bottom.
  context.fillStyle = foreground
  context.font = `700 68px ${font}`
  const when = cardWhen(card)
  const lines = wrap(context, card.title, 1056, 3)
  const bottom = when ? 520 : 558
  lines.forEach((line, index) => {
    context.fillText(line, 72, bottom - (lines.length - 1 - index) * 80)
  })
  if (when) {
    context.globalAlpha = 0.78
    context.font = `500 34px ${font}`
    context.fillText(when, 72, 578)
    context.globalAlpha = 1
  }
  return pngOf(canvas)
}

/** Asks the relay at `relay` for the code of the room of `card`. */
export async function createCode(
  relay: string,
  card: ShareCard,
  image: string | undefined,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const response = await fetcher(`${relay}/api/codes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...card, ...(image ? { image } : {}) }),
  })
  const body = (await response.json().catch(() => ({}))) as { code?: string; error?: string }
  if (!response.ok || !body.code)
    throw new Error(body.error ?? `The relay answered ${response.status}.`)
  return body.code
}

/** The room and the card of `code` on the relay at `relay`, or undefined when it is not known. */
export async function findCode(
  relay: string,
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<ShareInfo | undefined> {
  const response = await fetcher(`${relay}/api/codes/${encodeURIComponent(code)}`)
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`The relay answered ${response.status}.`)
  return (await response.json()) as ShareInfo
}
