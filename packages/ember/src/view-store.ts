// The choices of the meeting view that a host app keeps between visits (hide self, the background).

import { readChoice } from './background.ts'
import type { BackgroundChoice } from './background.ts'

/** Where a host app keeps the choices of the view: `localStorage`, or a fake in a test. */
export type ViewStore = Pick<Storage, 'getItem' | 'setItem'>

/** The choices of the view that the join screen and the call keep for the next visit. */
export interface KeptView {
  selfHidden: boolean
  /** The background, or undefined for the plain camera. */
  effect: BackgroundChoice | undefined
}

const VIEW_KEY = 'inlay:meeting:view'

/** The choices in `store`. A missing or other text gives the defaults. */
export function readView(store: ViewStore | undefined): KeptView {
  let kept: unknown
  try {
    kept = JSON.parse(store?.getItem(VIEW_KEY) ?? 'null')
  } catch {
    kept = null
  }
  const fields = typeof kept === 'object' && kept !== null ? (kept as Record<string, unknown>) : {}
  return {
    selfHidden: fields['selfHidden'] === true,
    effect: readChoice(fields['effect']),
  }
}

/**
 * Writes `changes` into the choices in `store`, and keeps the other choices. A store that is full
 * or that the browser blocks keeps nothing: the choice then ends with the visit.
 */
export function keepView(store: ViewStore | undefined, changes: Partial<KeptView>): void {
  try {
    store?.setItem(VIEW_KEY, JSON.stringify({ ...readView(store), ...changes }))
  } catch {
    // The view works without the store.
  }
}
