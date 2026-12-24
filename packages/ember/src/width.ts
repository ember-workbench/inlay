// The modifier of the call view that tells the width of an element, now and at each change.
import { capabilities, setModifierManager } from '@ember/modifier'

interface WidthState {
  stop: (() => void) | undefined
}

interface WidthArgs {
  positional: [(width: number) => void, ((element: HTMLElement) => void)?]
}

/**
 * Calls `tell` with the width of `element` now and at each change. Gives the function that
 * stops it. The call is in the next frame: a change of the layout in the callback of the
 * observer makes the browser report a `ResizeObserver` loop.
 */
function watch(
  element: HTMLElement,
  tell: (width: number) => void,
  ready?: (element: HTMLElement) => void,
): (() => void) | undefined {
  ready?.(element)
  if (typeof ResizeObserver === 'undefined') return undefined
  let frame: number | undefined
  const observer = new ResizeObserver(entries => {
    const width = entries[0]?.contentRect.width
    if (width === undefined) return
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => {
      frame = undefined
      tell(width)
    })
  })
  observer.observe(element)
  return () => {
    observer.disconnect()
    if (frame !== undefined) cancelAnimationFrame(frame)
  }
}

/**
 * `{{watchWidth this.setWidth}}`: calls the function with the width of the element in pixels.
 * A second function gets the element one time, when the element is in the page.
 */
export const watchWidth = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: (): WidthState => ({ stop: undefined }),
    installModifier(state: WidthState, element: HTMLElement, args: WidthArgs) {
      state.stop = watch(element, args.positional[0], args.positional[1])
    },
    updateModifier() {},
    destroyModifier(state: WidthState) {
      state.stop?.()
    },
  }),
  watch,
)
