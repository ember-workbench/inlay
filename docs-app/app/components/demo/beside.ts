// Puts an element beside an other element in the same pane: the editor of a card beside the card.
import { modifier } from 'ember-modifier'

export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** The space between the two elements, and to the edge of the pane, in px. */
const GAP = 12

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high))

/**
 * The place of an element of `size` beside `anchor`, in the coordinates of the pane: at its right,
 * or at its left when there is no space at the right. Null when it does not fit at a side: then the
 * element is a sheet at the bottom of the pane.
 */
export function placeBeside(
  anchor: Box,
  pane: Pick<Box, 'width' | 'height'>,
  size: Pick<Box, 'width' | 'height'>,
): Pick<Box, 'left' | 'top'> | null {
  const right = anchor.left + anchor.width + GAP
  const before = anchor.left - GAP - size.width
  const left = right + size.width + GAP <= pane.width ? right : before
  if (left < GAP) return null
  return { left, top: clamp(anchor.top, GAP, Math.max(GAP, pane.height - size.height - GAP)) }
}

/**
 * Keeps the element beside the element that `find` gives in the pane (the offset parent). `change`
 * is any value that can move the anchor: the modifier reads the place again when it changes.
 * `data-sheet` is on the element while it is a sheet.
 */
export const beside = modifier(
  (
    element: HTMLElement,
    [find, _change]: [find: (pane: HTMLElement) => Element | null, _: unknown],
  ) => {
    const pane = element.offsetParent
    if (!(pane instanceof HTMLElement)) return
    let frame = 0
    const place = () => {
      const anchor = find(pane)?.getBoundingClientRect()
      if (!anchor || anchor.width === 0) return
      const outer = pane.getBoundingClientRect()
      // A sheet is as wide as the pane: measure the element as it is at a side.
      element.removeAttribute('data-sheet')
      const at = placeBeside(
        {
          left: anchor.left - outer.left,
          top: anchor.top - outer.top,
          width: anchor.width,
          height: anchor.height,
        },
        outer,
        { width: element.offsetWidth, height: element.offsetHeight },
      )
      element.toggleAttribute('data-sheet', at === null)
      element.style.left = at ? `${at.left}px` : ''
      element.style.top = at ? `${at.top}px` : ''
    }
    // The board puts a moved card in its new lane after this render.
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        place()
        frame = requestAnimationFrame(place)
      })
    }
    place()
    later()
    const sizes = new ResizeObserver(later)
    sizes.observe(pane)
    sizes.observe(element)
    pane.addEventListener('scroll', later, true)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      pane.removeEventListener('scroll', later, true)
    }
  },
)
