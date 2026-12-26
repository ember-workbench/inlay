// The place of the bar of the selected node. The bar is below its node. Near the bottom of the
// board there is no space below, so the bar goes above the node.

/** The space between the bar and its node, and the smallest space to the tools, in pixels. */
const GAP = 8

/** The side of the bar, and how far it moves to the side to stay on the board. */
export interface BarPlace {
  side: 'top' | 'bottom'
  shift: number
}

/** The box of an element, in pixels. */
export interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

/** The place of a bar for the node `node` on the part `board` that has no tools over it. */
export function barPlace(board: Box, node: Box, bar: { width: number; height: number }): BarPlace {
  const need = GAP + bar.height + GAP
  const below = board.bottom - node.bottom >= need
  const above = node.top - board.top >= need
  const middle = (node.left + node.right) / 2
  const [first, last] = [board.left + GAP + bar.width / 2, board.right - GAP - bar.width / 2]
  const place = Math.max(first, Math.min(last, middle))
  return { side: !below && above ? 'top' : 'bottom', shift: Math.round(place - middle) }
}

/** Puts the bar of the selected node of `pane` in its place. Without a bar, it does nothing. */
export function placeBar(pane: HTMLElement): void {
  const bar = pane.querySelector<HTMLElement>('.wbd-row')
  const node = bar?.closest('[data-id]')?.getBoundingClientRect()
  if (!bar || !node) return
  const { left, right, top, bottom } = pane.getBoundingClientRect()
  const tools = pane.querySelector('.wbd-tools')?.getBoundingClientRect().top
  const board = { left, right, top, bottom: tools ?? bottom }
  // The sizes of the layout, because the bar keeps its size at each zoom.
  const { side, shift } = barPlace(board, node, {
    width: bar.offsetWidth,
    height: bar.offsetHeight,
  })
  pane.dataset['bar'] = side
  pane.style.setProperty('--wbd-bar-shift', `${shift}px`)
}
