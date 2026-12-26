// The look of a code file in CodeMirror: the line numbers, the active line, the colours of the
// syntax, and the first name of each other person beside their caret while they type. It is a part
// of its own (`@inlay-ts/codemirror/look`), so an app with its own theme does not load it.
import { javascript } from '@codemirror/lang-javascript'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import type { Extension } from '@codemirror/state'
import {
  EditorView,
  ViewPlugin,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yUndoManagerKeymap } from 'y-codemirror.next'
import { firstName } from './index'

/** The time in ms that a name shows after the person moves or types. */
const NAME_MS = 2000

/**
 * Four colours: keywords, texts, numbers and comments. Each one is a CSS variable with the light
 * value, so an app can give its own. The contrast of each value is 4.5 to 1 or more on the page and
 * on the active line.
 */
const colours = HighlightStyle.define([
  {
    tag: [
      tags.keyword,
      tags.modifier,
      tags.controlKeyword,
      tags.moduleKeyword,
      tags.definitionKeyword,
      tags.operatorKeyword,
      tags.self,
      tags.null,
    ],
    color: 'var(--inlay-code-keyword)',
  },
  {
    tag: [tags.string, tags.special(tags.string), tags.regexp],
    color: 'var(--inlay-code-string)',
  },
  { tag: [tags.number, tags.bool], color: 'var(--inlay-code-number)' },
  { tag: tags.comment, color: 'var(--inlay-code-comment)' },
])

const theme = EditorView.theme({
  '&': {
    '--inlay-code-keyword': '#8a2d6b',
    '--inlay-code-string': '#0b6e4f',
    '--inlay-code-number': '#9a4a00',
    '--inlay-code-comment': '#5d6b73',
    fontSize: '14px',
  },
  '.dark &': {
    '--inlay-code-keyword': '#e79bcb',
    '--inlay-code-string': '#63d2a8',
    '--inlay-code-number': '#f0ab6c',
    '--inlay-code-comment': '#98a8ae',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    lineHeight: '26px',
  },
  '.cm-content': { padding: '14px 0' },
  '.cm-line': { padding: '0 16px 0 0' },
  '.cm-gutters': {
    border: '0',
    background: 'transparent',
    color: 'var(--muted-foreground, #66747c)',
  },
  // The numbers have 52px: a number of three digits has space on its two sides.
  '.cm-lineNumbers .cm-gutterElement': {
    boxSizing: 'border-box',
    minWidth: '52px',
    padding: '0 20px 0 8px',
  },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '&.cm-focused :is(.cm-activeLine, .cm-activeLineGutter)': {
    backgroundColor: 'var(--muted, #f4f7f8)',
    color: 'var(--foreground, #172026)',
  },
  // The caret of a different person: a line of 2px, and the name at its right.
  '.cm-ySelectionCaretDot': { display: 'none' },
  '.cm-ySelectionCaret': { borderInlineWidth: '1px' },
  '.cm-ySelectionInfo': {
    top: '50%',
    left: '4px',
    zIndex: '2',
    padding: '0 6px',
    borderRadius: '3px',
    font: '500 12px/18px Inter, system-ui, sans-serif',
    transform: 'translateY(-50%)',
    transition: 'opacity 0.4s',
  },
  '.cm-ySelectionCaret[data-shown] > .cm-ySelectionInfo': { opacity: '1' },
  '@media (prefers-reduced-motion: reduce)': { '.cm-ySelectionInfo': { transition: 'none' } },
})

interface Change {
  added: string[]
  updated: string[]
}

/** Dark or white: the ink that a person can read on the colour `rgb(…)` of the name of a person. */
function inkOn(background: string): string {
  const [r = 0, g = 0, b = 0] = (background.match(/\d+(?:\.\d+)?/gu) ?? []).map(Number)
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0b1215' : '#ffffff'
}

/** The name and the caret of a client, as one text: it changes when the person moves or types. */
function caretOf(
  state: Record<string, unknown> | undefined,
): { name: string; caret: string } | null {
  const user = state?.['user']
  const cursor = state?.['cursor']
  if (typeof user !== 'object' || user === null || cursor === null || cursor === undefined)
    return null
  const name: unknown = Reflect.get(user, 'name')
  return typeof name === 'string' ? { name: firstName(name), caret: JSON.stringify(cursor) } : null
}

/**
 * Shows the name on the caret of a person while the person moves or types, and for 2 seconds after
 * that. The pointer on the caret shows it at any time.
 */
const names = (handle: DocHandle): Extension =>
  ViewPlugin.define(view => {
    const carets = new Map<string, string>()
    /** The end of the time of each name. */
    const until = new Map<string, number>()
    let timer: ReturnType<typeof setTimeout> | undefined
    const paint = () => {
      const now = Date.now()
      for (const caret of view.contentDOM.querySelectorAll('.cm-ySelectionCaret')) {
        const label = caret.querySelector<HTMLElement>('.cm-ySelectionInfo')
        const name = label?.textContent ?? ''
        if (label) label.style.color = inkOn(getComputedStyle(label).backgroundColor)
        caret.toggleAttribute('data-shown', (until.get(name) ?? 0) > now)
      }
    }
    const later = () => {
      // The binding draws the carets in the same task, after its own listener.
      queueMicrotask(paint)
      clearTimeout(timer)
      timer = setTimeout(paint, NAME_MS + 20)
    }
    const stop = handle.awareness.onChange(({ added, updated }: Change) => {
      const states = handle.awareness.getStates()
      for (const id of [...added, ...updated]) {
        if (id === handle.awareness.clientId) continue
        const found = caretOf(states.get(id))
        if (!found || carets.get(id) === found.caret) continue
        carets.set(id, found.caret)
        until.set(found.name, Date.now() + NAME_MS)
        later()
      }
    })
    return {
      update: () => queueMicrotask(paint),
      destroy: () => {
        stop()
        clearTimeout(timer)
      },
    }
  })

/** The language of a file, from the end of its name. A file with no known end has no colours. */
export function codeLanguage(name: string): Extension {
  const end = /\.([cm]?[jt]sx?)$/iu.exec(name)?.[1]?.toLowerCase()
  if (!end) return []
  return javascript({ typescript: end.includes('t'), jsx: end.endsWith('x') || !end.includes('t') })
}

/**
 * The extensions of a file of `handle` with the name `name`: give them to `mountCode`. Control or
 * Command with Z takes back only the changes of this person.
 */
export function codeLook(handle: DocHandle, name: string): Extension[] {
  return [
    lineNumbers(),
    highlightActiveLine(),
    highlightActiveLineGutter(),
    syntaxHighlighting(colours),
    codeLanguage(name),
    keymap.of(yUndoManagerKeymap),
    names(handle),
    theme,
  ]
}
