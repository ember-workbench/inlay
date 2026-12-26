// The undo keys of a document that is not a text editor: Ctrl+Z and Ctrl+Shift+Z, with Command on
// a Mac. A text field keeps its own undo.

const isText = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

/** What the key asks for, or null. */
export function undoKey(event: KeyboardEvent): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isText(event.target)) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  return key === 'y' && !event.shiftKey ? 'redo' : null
}

/** Runs the undo or the redo that the key asks for. */
export function onUndoKey(
  event: KeyboardEvent,
  history: { undo: () => unknown; redo: () => unknown },
): void {
  const asked = undoKey(event)
  if (!asked) return
  event.preventDefault()
  history[asked]()
}
