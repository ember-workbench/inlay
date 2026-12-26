// Livery (DEC-9, part of work item WI-B8): the look and the texts of the meetings of one tenant,
// as data. A function writes the theme file from it: CSS custom properties that the meeting
// components read. Each function here is pure, so a server, a build step and a page can use it.

/** The look and the texts of the meetings of one tenant. Each colour is a hex colour `#rrggbb`. */
export interface Livery {
  /** The tenant id (DEC-9). The theme file is `livery/<tenant>.css`. */
  tenant: string
  /** The name that the guest sees, for example in the browser tab. */
  brand: string
  /** One or two letters that show when there is no logo. */
  mark: string
  /** The colour of the buttons and the marks. One accent only. */
  accent: string
  /** The text on the accent. */
  accentForeground: string
  background: string
  /** The text on the background. */
  foreground: string
  /** The colour of a video tile with no video. */
  tile: string
  /** The radius of the corners, a CSS length, for example `3px`. */
  radius: string
  /** A CSS font family, for example `Georgia, serif`. */
  font: string
  /** The name of the font, as the setup page shows it. */
  fontName: string
  /** The texts of the host. Each text that it does not give is the default text. */
  texts: Readonly<Record<string, string>>
}

/** The lowest contrast ratio of text on a colour (WCAG 2, level AA, normal text). */
export const CONTRAST_LIMIT = 4.5

/** The default livery: plain, with the name Inlay until the host names a brand. */
export const DEFAULT_LIVERY: Readonly<Livery> = Object.freeze({
  tenant: 'inlay',
  brand: 'Inlay',
  mark: 'I',
  accent: '#047857',
  accentForeground: '#ffffff',
  background: '#ffffff',
  foreground: '#172026',
  tile: '#f4f7f8',
  radius: '8px',
  font: 'system-ui, sans-serif',
  fontName: 'The system sans',
  texts: Object.freeze({}),
})

const HEX = /^#[0-9a-f]{6}$/i
const TENANT = /^[a-z0-9]+(-[a-z0-9]+)*$/
const RADIUS = /^(0|\d+(\.\d+)?(px|rem|em))$/
const FONT = /^[\w\s,'"-]+$/

/** What a host can change in the look of a room. The brand and the texts are not the look. */
const LOOK = [
  'accent',
  'accentForeground',
  'background',
  'foreground',
  'tile',
  'radius',
  'font',
] as const satisfies readonly (keyof Livery)[]

/** True when the host changed no part of the look. */
export function hasDefaultLook(livery: Livery): boolean {
  return LOOK.every(part => livery[part] === DEFAULT_LIVERY[part])
}

/** `value` in lower case. Throws for a value that is not a hex colour `#rrggbb`. */
export function hexColour(value: string): string {
  if (!HEX.test(value)) throw new Error(`"${value}" is not a hex colour of the form #rrggbb.`)
  return value.toLowerCase()
}

function channels(hex: string): [number, number, number] {
  const value = hexColour(hex)
  return [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16)) as [number, number, number]
}

/** The relative luminance of a hex colour (WCAG 2). */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map(channel => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The contrast ratio of two hex colours (WCAG 2), from 1 to 21. The order does not matter. */
export function contrast(a: string, b: string): number {
  const x = luminance(a)
  const y = luminance(b)
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** The colour `amount` (0 to 1) of the way from `from` to `to`. */
export function mixColours(from: string, to: string, amount: number): string {
  const a = channels(from)
  const b = channels(to)
  return (
    '#' +
    a
      .map((channel, index) => Math.round(channel + (b[index]! - channel) * amount))
      .map(channel => channel.toString(16).padStart(2, '0'))
      .join('')
  )
}

/** The custom properties of the theme file, in order: the seven `--inlay-meeting-*` values. */
export function themeVariables(livery: Livery): [string, string][] {
  const values: [string, string][] = [
    ['accent', hexColour(livery.accent)],
    ['accent-foreground', hexColour(livery.accentForeground)],
    ['background', hexColour(livery.background)],
    ['foreground', hexColour(livery.foreground)],
    ['tile', hexColour(livery.tile)],
    ['radius', check(livery.radius, RADIUS, 'radius')],
    ['font', check(livery.font, FONT, 'font')],
  ]
  return values.map(([name, value]) => [`--inlay-meeting-${name}`, value])
}

/**
 * The theme file of the tenant: `livery/<tenant>.css`. The meeting components read its custom
 * properties. Throws for a value that could end a declaration, so a file never carries other CSS.
 */
export function themeFile(livery: Livery): string {
  const tenant = check(livery.tenant, TENANT, 'tenant')
  return [
    `/* livery/${tenant}.css · tenant ${tenant} */`,
    ':root {',
    ...themeVariables(livery).map(([name, value]) => `  ${name}: ${value};`),
    '}',
    '',
  ].join('\n')
}

function check(value: string, form: RegExp, name: string): string {
  if (!form.test(value)) throw new Error(`The ${name} "${value}" is not valid.`)
  return value
}

/** The tenant id of a brand: its letters and digits in lower case, with `-` between words. */
export function tenantOf(brand: string): string {
  const slug = brand
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'default'
}

/** The role of one dropped colour in a livery. `ratio` is white text on the colour. */
export type LiveryDrop =
  | { hex: string; role: 'accent' | 'background' | 'tile' | 'foreground'; ratio: number }
  | {
      hex: string
      role: 'unused'
      /** `contrast`: white text on it is under 4.5:1. `accent`: there is one accent only. */
      reason: 'contrast' | 'accent'
      ratio: number
    }

export interface LiveryProposal {
  livery: Livery
  /** Each dropped colour, in the order of the drop, with its role. */
  drops: LiveryDrop[]
  /** False when no colour passes with white text: the first colour is the accent then. */
  accentFound: boolean
}

/** The role of each colour in `livery`. A colour that the livery does not use is `unused`. */
export function colourRoles(colours: readonly string[], livery: Livery): LiveryDrop[] {
  const roles: [string, 'accent' | 'background' | 'tile' | 'foreground'][] = [
    [hexColour(livery.accent), 'accent'],
    [hexColour(livery.background), 'background'],
    [hexColour(livery.tile), 'tile'],
    [hexColour(livery.foreground), 'foreground'],
  ]
  return colours.map(hexColour).map((hex): LiveryDrop => {
    const ratio = contrast(hex, WHITE)
    const role = roles.find(([value]) => value === hex)?.[1]
    if (role) return { hex, role, ratio }
    return { hex, role: 'unused', reason: ratio >= CONTRAST_LIMIT ? 'accent' : 'contrast', ratio }
  })
}

const WHITE = '#ffffff'
/** The text colours of a proposal: dark text on a light background, light text on a dark one. */
const DARK_TEXT = '#172026'
const LIGHT_TEXT = '#e6f1f4'

/**
 * Proposes a livery from dropped hex colours, on `base` (the brand, the corners, the font and
 * the texts stay). The accent is the first colour that passes with white text (4.5:1); with no
 * such colour, the first colour, with the text colour that reads best on it. One accent only.
 * The background is the first other colour that is very light, else very dark, else white. The
 * text is dark on a light background and light on a dark one, and the tile is 8% of the way from
 * the background to the text.
 */
export function proposeLivery(
  colours: readonly string[],
  base: Livery = DEFAULT_LIVERY,
): LiveryProposal {
  const hexes = [...new Set(colours.map(hexColour))]
  if (hexes.length === 0) return { livery: base, drops: [], accentFound: false }
  const passing = hexes.find(hex => contrast(hex, WHITE) >= CONTRAST_LIMIT)
  const accent = passing ?? hexes[0]!
  const rest = hexes.filter(hex => hex !== accent)
  const background =
    rest.find(hex => luminance(hex) >= 0.8) ?? rest.find(hex => luminance(hex) <= 0.03) ?? WHITE
  const foreground = luminance(background) > 0.4 ? DARK_TEXT : LIGHT_TEXT
  const livery: Livery = {
    ...base,
    accent,
    accentForeground: contrast(accent, WHITE) >= contrast(accent, DARK_TEXT) ? WHITE : DARK_TEXT,
    background,
    foreground,
    tile: mixColours(background, foreground, 0.08),
  }
  return { livery, drops: colourRoles(hexes, livery), accentFound: passing !== undefined }
}

// The livery of one room (added on 2026-12-17, the maintainer approved it for the demo meet page).
// The setup page writes it into the meeting document, and the page of each guest puts it in a
// style. Each person can write the meeting document, so a reader takes a value only when it is
// one that the setup page can give: hex colours, and the corners and the fonts of its lists.

/** The most characters in the brand name of a room. */
export const ROOM_BRAND_LIMIT = 60

/** The corners that a room can have: the corners of the setup page. */
export const ROOM_RADII: readonly string[] = Object.freeze(['0px', '3px', '8px', '14px'])

/** The fonts that a room can have: the fonts of the setup page, with their names. */
export const ROOM_FONTS: readonly { font: string; name: string }[] = Object.freeze([
  Object.freeze({ font: 'system-ui, sans-serif', name: 'The system sans' }),
  Object.freeze({ font: 'Georgia, serif', name: 'Georgia, serif' }),
])

/** The livery of a room as the meeting document keeps it. */
export interface RoomLiveryValue {
  brand: string
  accent: string
  accentForeground: string
  background: string
  foreground: string
  tile: string
  radius: string
  font: string
}

const ROOM_COLOURS = ['accent', 'accentForeground', 'background', 'foreground', 'tile'] as const

/** A control character, a format character (for example a change of the text direction), or a line break. */
const NOT_TEXT = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

/** `value` as the document keeps it, or undefined when it is not valid for `field`. */
function roomText(field: keyof RoomLiveryValue, value: string): string | undefined {
  switch (field) {
    case 'brand':
      return value.length <= ROOM_BRAND_LIMIT && !NOT_TEXT.test(value) ? value : undefined
    case 'radius':
      return ROOM_RADII.find(radius => radius === value)
    case 'font':
      return ROOM_FONTS.find(entry => entry.font === value)?.font
    default:
      return HEX.test(value) ? value.toLowerCase() : undefined
  }
}

/** The value of `field`, or the reason why it is not valid. */
function roomField(field: keyof RoomLiveryValue, value: unknown): string | Error {
  const text = typeof value === 'string' ? roomText(field, value) : undefined
  return text ?? new Error(`The ${field} "${String(value)}" of the room livery is not valid.`)
}

/** The fields of a room livery, each checked; the first problem when one is not valid. */
function roomFields(source: Record<string, unknown>): RoomLiveryValue | Error {
  const value: Partial<RoomLiveryValue> = {}
  for (const field of ['brand', ...ROOM_COLOURS, 'radius', 'font'] as const) {
    const checked = roomField(field, source[field])
    if (checked instanceof Error) return checked
    value[field] = checked
  }
  return value as RoomLiveryValue
}

/**
 * The value that the meeting document keeps for the livery of a room: the brand, the five
 * colours, the corners and the font. Throws for a value that a reader would not take.
 */
export function roomLiveryValue(livery: Livery): RoomLiveryValue {
  const value = roomFields({ ...livery })
  if (value instanceof Error) throw value
  return value
}

/**
 * The livery of a room from the value of the meeting document. Undefined when the value is not
 * valid in any part: the page then keeps its own look. The tenant and the mark come from the
 * brand, and the texts are the default texts.
 */
export function roomLivery(value: unknown): Livery | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const fields = roomFields(value as Record<string, unknown>)
  if (fields instanceof Error) return undefined
  const brand = fields.brand
  return {
    ...fields,
    tenant: tenantOf(brand),
    mark: (Array.from(brand.trim())[0] ?? 'M').toUpperCase(),
    fontName: ROOM_FONTS.find(entry => entry.font === fields.font)!.name,
    texts: {},
  }
}
