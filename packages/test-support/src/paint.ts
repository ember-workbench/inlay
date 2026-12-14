import type { Query } from '@harnessed-ts/core'

/** A colour of the page: light (a light scheme background) or dark. */
export type Tone = 'light' | 'dark'

/** The tone of the background behind an element, and the tone of its text. */
export interface Paint {
  background: Tone
  text: Tone
}

/** Below this relative luminance (WCAG 2), a colour is dark. It is near the middle grey. */
const DARK_BELOW = 0.18

type Rgba = [number, number, number, number]

/** A CSS colour as sRGB 0..255 and alpha 0..1. The canvas converts each CSS colour space. */
function rgba(colour: string): Rgba {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('paint() needs a 2D canvas.')
  context.clearRect(0, 0, 1, 1)
  context.fillStyle = colour
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data
  return [r, g, b, a / 255]
}

/** `top` on top of the opaque colour `under`. */
function over(top: Rgba, under: Rgba): Rgba {
  const [r, g, b, a] = top
  return [r * a + under[0] * (1 - a), g * a + under[1] * (1 - a), b * a + under[2] * (1 - a), 1]
}

/** The opaque background colour behind `element`: its own and the ones of its ancestors. */
function backgroundOf(element: Element): Rgba {
  const layers: Rgba[] = []
  for (let at: Element | null = element; at; at = at.parentElement) {
    const layer = rgba(getComputedStyle(at).backgroundColor)
    if (layer[3] > 0) layers.push(layer)
    if (layer[3] >= 1) break
  }
  // The body of the page has a background, so this white base shows only when it has none.
  const base: Rgba = [255, 255, 255, 1]
  return layers.reduceRight((under, top) => over(top, under), base)
}

/** The relative luminance of WCAG 2. */
function luminance([r, g, b]: Rgba): number {
  const linear = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

const tone = (colour: Rgba): Tone => (luminance(colour) < DARK_BELOW ? 'dark' : 'light')

/**
 * The element of a query. The drivers of the browser (`@harnessed-ts/dom`, `@harnessed-ts/ember`)
 * find it with their `element()` method; the method is not part of the API of `Query`.
 */
export async function elementOf(query: Query): Promise<Element> {
  const find: unknown = Reflect.get(query, 'element')
  if (typeof find !== 'function') throw new Error('paint() needs a driver that runs in the page.')
  const element: unknown = await find.call(query)
  if (!(element instanceof Element)) throw new Error('paint() found no element.')
  return element
}

/**
 * The tone of the background behind the element of `query`, and the tone of its text. A part of a
 * page in the dark scheme reads `{ background: 'dark', text: 'light' }`.
 */
export async function paintOf(query: Query): Promise<Paint> {
  const element = await elementOf(query)
  const background = backgroundOf(element)
  const text = over(rgba(getComputedStyle(element).color), background)
  return { background: tone(background), text: tone(text) }
}
