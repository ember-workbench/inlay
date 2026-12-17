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

/** The default livery: plain, with no brand. */
export const DEFAULT_LIVERY: Readonly<Livery> = Object.freeze({
  tenant: 'default',
  brand: 'Meetings',
  mark: 'M',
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

/** What the proposal did with one dropped colour. */
export type LiveryDrop =
  | { hex: string; role: 'accent' | 'background' | 'tile'; ratio: number }
  | {
      hex: string
      role: 'unused'
      /** `contrast`: white text on it is under 4.5:1. `accent`: there is one accent only. */
      reason: 'contrast' | 'accent'
      ratio: number
    }

export interface LiveryProposal {
  livery: Livery
  /** Each dropped colour, in the order of the drop. `ratio` is white text on the colour. */
  drops: LiveryDrop[]
  /** False when no colour passes with white text, so the accent of the base stays. */
  accentFound: boolean
}

/** A colour so light or so dark that it is a background. */
const isBackground = (hex: string) =>
  contrast(hex, '#000000') >= 15 || contrast(hex, '#ffffff') >= 15

/**
 * Proposes a livery from dropped hex colours. The accent is the first colour that passes with
 * white text (4.5:1). A very light or very dark colour is the background. A colour that is the
 * tile of `base` is the tile. Each other colour is not used. The text and the tile colours come
 * from `base` when they pass on the background, else from the background.
 */
export function proposeLivery(
  colours: readonly string[],
  base: Livery = DEFAULT_LIVERY,
): LiveryProposal {
  const hexes = colours.map(hexColour)
  const white = (hex: string) => contrast(hex, '#ffffff')
  let accent: string | undefined
  let background: string | undefined
  const drops = hexes.map((hex): LiveryDrop => {
    const ratio = white(hex)
    if (hex === hexColour(base.tile)) return { hex, role: 'tile', ratio }
    if (accent === undefined && ratio >= CONTRAST_LIMIT) {
      accent = hex
      return { hex, role: 'accent', ratio }
    }
    if (background === undefined && isBackground(hex)) {
      background = hex
      return { hex, role: 'background', ratio }
    }
    return { hex, role: 'unused', reason: ratio >= CONTRAST_LIMIT ? 'accent' : 'contrast', ratio }
  })
  const newBackground = background ?? hexColour(base.background)
  const dark = luminance(newBackground) < 0.2
  const foreground =
    contrast(base.foreground, newBackground) >= CONTRAST_LIMIT
      ? base.foreground
      : mixColours(newBackground, dark ? '#ffffff' : '#000000', 0.9)
  const tile =
    newBackground === hexColour(base.background)
      ? base.tile
      : mixColours(newBackground, foreground, 0.08)
  const livery: Livery = {
    ...base,
    accent: accent ?? base.accent,
    accentForeground: accent === undefined ? base.accentForeground : '#ffffff',
    background: newBackground,
    foreground,
    tile,
  }
  return { livery, drops, accentFound: accent !== undefined }
}
