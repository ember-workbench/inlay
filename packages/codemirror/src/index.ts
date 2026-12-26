// @inlay-ts/codemirror: co-edited code in CodeMirror 6 (FR-4). The text is the plain text of the
// engine (`DocHandle.text`, the `code` capability of Dovetail 2.0), and the remote cursors come
// through the awareness of the document. Only the Yjs engine has `code`.
import { EditorState } from '@codemirror/state'
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { requireCapability } from '@dovetail-ts/crdt'
import type { DocHandle } from '@dovetail-ts/crdt'
import { YjsDocHandle } from '@dovetail-ts/crdt-yjs'
import { yCollab } from 'y-codemirror.next'

/** The name of the text of a code document. */
export const CODE_TEXT = 'code'

type YAwareness = YjsDocHandle['yAwareness']

/** A hex colour: y-codemirror.next puts the colour of a person into a `style` attribute. */
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const LIGHT = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const FALLBACK = '#30bced'

/** The first word of a name: the tag on a caret is over the code, so it is short. */
export const firstName = (name: string): string => name.trim().split(/\s+/u)[0] ?? ''

/** The `user` of a state, with a safe `color` and `colorLight`, and with the first name only. */
function safeUser(user: unknown): unknown {
  if (typeof user !== 'object' || user === null) return user
  const color = Reflect.get(user, 'color')
  const light = Reflect.get(user, 'colorLight')
  const safe = typeof color === 'string' && COLOR.test(color) ? color : FALLBACK
  const safeLight = typeof light === 'string' && LIGHT.test(light) ? light : `${safe}33`
  const name: unknown = Reflect.get(user, 'name')
  return {
    ...user,
    ...(typeof name === 'string' ? { name: firstName(name) } : {}),
    color: safe,
    colorLight: safeLight,
  }
}

/**
 * The awareness for `yCollab`: the same object, but `getStates()` gives each user a safe colour.
 * A peer writes its own state, so the relay and the in-page path both pass through this check.
 */
export function safeAwareness(awareness: YAwareness): YAwareness {
  return new Proxy(awareness, {
    get(target, key) {
      if (key === 'getStates') {
        return () =>
          new Map(
            [...target.getStates()].map(([id, state]) => [
              id,
              'user' in state ? { ...state, user: safeUser(state['user']) } : state,
            ]),
          )
      }
      const value: unknown = Reflect.get(target, key, target)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
}

export interface CodeOptions {
  /** The name of the text in the document. Default `code`. */
  name?: string
}

export interface MountCodeOptions extends CodeOptions {
  /** More CodeMirror extensions: a language, a theme or a keymap. */
  extensions?: Extension[]
}

/**
 * The CodeMirror extension that binds the editor to the text `name` of `handle`, with the remote
 * cursors of its awareness. Throws the `CapabilityError` of Dovetail when the engine does not
 * have `code` (Loro and Automerge).
 */
export function codeSync(handle: DocHandle, options: CodeOptions = {}): Extension {
  requireCapability(handle.engine, 'code')
  // Only the Yjs engine has `code`, and the binding needs its `Y.Text` and its awareness.
  if (!(handle instanceof YjsDocHandle)) {
    throw new TypeError(`The code kind needs a Yjs document, not a "${handle.engine.name}" one.`)
  }
  const text = handle.doc.getText(options.name ?? CODE_TEXT)
  return yCollab(text, safeAwareness(handle.yAwareness))
}

/**
 * A function that makes a CodeMirror editor on the text of `handle` in an element, with the
 * accessible name `label`, and gives the function that stops it. Give it to `@mount` of `<Code>` of `@inlay-ts/ember`. The function throws
 * the `CapabilityError` of Dovetail when the engine does not have `code`, so the component can
 * show the message.
 */
export function mountCode(
  handle: DocHandle,
  options: MountCodeOptions = {},
): (element: HTMLElement, label?: string) => () => void {
  return (element, label) => {
    const extension = codeSync(handle, options)
    const text = handle.text(options.name ?? CODE_TEXT)
    const view = new EditorView({
      parent: element,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          extension,
          // The accessible name of the text box.
          ...(label ? [EditorView.contentAttributes.of({ 'aria-label': label })] : []),
          ...(options.extensions ?? []),
        ],
      }),
    })
    return () => view.destroy()
  }
}
