// The look of the features on the map: dark lines, and the colour of a person only on the feature
// that this person edits. The colours change with the scheme of the page and with each selection.
import type { DrawFeature, DrawSignature } from '@meridian-ts/draw'
import { tracked } from '@glimmer/tracking'
import { selections } from '@inlay-ts/core'
import type { PresenceAwareness } from '@inlay-ts/core'

type Modes = NonNullable<DrawSignature['Args']['modes']>
type DrawApi = Parameters<NonNullable<DrawSignature['Args']['onReady']>>[0]
type Hex = `#${string}`

/** The lines and the points of a feature, in the light and the dark scheme of the page. */
const INK: Record<'light' | 'dark', Hex> = { light: '#172026', dark: '#e6ecef' }
/** The inside of a point that a person edits. */
const PAPER: Record<'light' | 'dark', Hex> = { light: '#ffffff', dark: '#172026' }

const isHex = (color: unknown): color is Hex =>
  typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)

/** The colour of each other person on the feature that this person edits. A peer is not trusted. */
export function editorColors(awareness: PresenceAwareness): Map<string, Hex> {
  const colors = new Map<string, Hex>()
  for (const { user, value } of selections(awareness)) {
    if (
      !('kind' in value) ||
      value.kind !== 'feature' ||
      !Array.isArray(value.ids) ||
      !isHex(user.color)
    )
      continue
    for (const id of value.ids) if (typeof id === 'string') colors.set(id, user.color)
  }
  return colors
}

const schemeOfPage = () => (document.documentElement.classList.contains('dark') ? 'dark' : 'light')

/** The styles of the features of one map. */
export class MapLook {
  /** The scheme of the page. The streets change with it. */
  @tracked scheme: 'light' | 'dark' = schemeOfPage()
  #colors: Map<string, Hex>
  #draw: DrawApi | undefined
  readonly #stops: (() => void)[]

  constructor(awareness: PresenceAwareness) {
    this.#colors = editorColors(awareness)
    const scheme = new MutationObserver(() => {
      const next = schemeOfPage()
      // Other classes of the page change too, and a new value makes a new map.
      if (next !== this.scheme) this.scheme = next
      this.#paint()
    })
    scheme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    const stop = awareness.onChange(() => {
      const next = editorColors(awareness)
      // The awareness changes at each move of a pointer: paint only when the editors change.
      if (String([...next]) === String([...this.#colors])) return
      this.#colors = next
      this.#paint()
    })
    this.#stops = [stop, () => scheme.disconnect()]
  }

  stop(): void {
    for (const stop of this.#stops) stop()
    this.#draw = undefined
  }

  /** Keeps the drawing of the map, to paint it again. */
  attach(draw: DrawApi): void {
    this.#draw = draw
  }

  #paint(): void {
    // New styles make terra-draw read the colours of all the features again.
    if (this.#draw?.enabled) this.#draw.updateModeOptions('point', { styles: {} })
  }

  /** The colour of the lines of a feature: of the person who edits it, or dark. */
  ink = (feature?: Pick<DrawFeature, 'id'>): Hex =>
    this.#colors.get(String(feature?.id)) ?? INK[this.scheme]

  /** The inside of a point: clear while a different person edits it. */
  #dot = (feature: DrawFeature): Hex =>
    this.#colors.has(String(feature.id)) ? PAPER[this.scheme] : INK[this.scheme]

  /** `@modes` of `<Draw>`: the modes that the tools use, and those of older features. */
  modes: Modes = lib => {
    const { ink } = this
    const editable = {
      feature: {
        draggable: true,
        coordinates: { midpoints: true, draggable: true, deletable: true },
      },
    }
    const corner = (resizable: 'opposite' | 'center') => ({
      feature: { draggable: true, coordinates: { resizable } },
    })
    const area = { fillColor: ink, fillOpacity: 0.12, outlineColor: ink, outlineWidth: 2 }
    const closing = { closingPointColor: ink, closingPointOutlineColor: ink }
    return [
      new lib.TerraDrawSelectMode({
        flags: {
          point: { feature: { draggable: true } },
          linestring: editable,
          polygon: editable,
          freehand: editable,
          rectangle: corner('opposite'),
          circle: corner('center'),
        },
        styles: {
          selectedPolygonColor: ink,
          selectedPolygonFillOpacity: 0.16,
          selectedPolygonOutlineColor: ink,
          selectedPolygonOutlineWidth: 2.5,
          selectedLineStringColor: ink,
          selectedLineStringWidth: 4,
          selectedPointColor: ink,
          selectedPointWidth: 8,
          selectedPointOutlineColor: () => PAPER[this.scheme],
          selectedPointOutlineWidth: 2,
          selectionPointColor: () => INK[this.scheme],
          selectionPointOutlineColor: () => INK[this.scheme],
          selectionPointWidth: 5,
          midPointColor: () => PAPER[this.scheme],
          midPointOutlineColor: () => INK[this.scheme],
          midPointOutlineWidth: 1.5,
          midPointWidth: 4,
        },
      }),
      new lib.TerraDrawPointMode({
        styles: {
          pointColor: this.#dot,
          pointWidth: 7,
          pointOutlineColor: feature =>
            this.#colors.has(String(feature.id)) ? ink(feature) : PAPER[this.scheme],
          pointOutlineWidth: feature => (this.#colors.has(String(feature.id)) ? 4 : 1),
        },
      }),
      new lib.TerraDrawLineStringMode({
        styles: { lineStringColor: ink, lineStringWidth: 3, ...closing },
      }),
      new lib.TerraDrawPolygonMode({ styles: { ...area, ...closing } }),
      new lib.TerraDrawRectangleMode({ styles: area }),
      new lib.TerraDrawCircleMode({ styles: area }),
      new lib.TerraDrawFreehandMode({ styles: area }),
    ]
  }
}
