// The focus of a field that a person starts to write in, for example the title of a new card. A
// focus event runs code that reads the state of the app, so a modifier that moves the focus runs
// again at a change of that state. This moves the focus one time only, so it never takes the focus
// from the next field, and it does not select the text that the person types.
const started = new WeakMap<HTMLElement, unknown>()

/**
 * Moves the focus to `field`, one time for each `key`. A new key is a new start: the id of a new
 * slide, for example. With no key, there is no start. True when the focus moved.
 */
export function focusOnce(field: HTMLElement, key: string | number | true | null | undefined) {
  if (key === null || key === undefined || started.get(field) === key) return false
  started.set(field, key)
  field.focus({ preventScroll: true })
  return true
}
