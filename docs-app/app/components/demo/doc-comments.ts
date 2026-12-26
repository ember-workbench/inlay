// The comments of a doc: the list in the map `demo:comments` of the document, and the marks on the
// text of the editor. A comment on some text keeps two anchors that follow the edits of each
// person. A comment of an older version has no anchors: it is a comment on the whole document.
import { tracked } from '@glimmer/tracking'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Editor } from '@tiptap/core'
import type { DocHandle, JsonValue } from '@dovetail-ts/crdt'
import { yjsBinding } from '@dovetail-ts/tiptap/yjs'
import { FALLBACK_COLOR } from '@inlay-ts/core'
import { localUser } from './people.ts'

/** The map of the comments. A name with `demo:` is of the demos, not of a kind. */
export const COMMENTS = 'demo:comments'

const HEX = /^#[0-9a-f]{6}$/i
/** The most characters of the text that a comment repeats. */
const QUOTE = 60

export interface Comment {
  id: string
  name: string
  text: string
  at: number
  /** The colour of the person when the comment started. */
  color: string
  /** The text that the comment is about, when it started. Empty: the whole document. */
  quote: string
  from: JsonValue | undefined
  to: JsonValue | undefined
  /** True: `from` is one character after the start of the text (see `aim`). */
  inside: boolean
  /** The id of the comment that this one answers, or empty. */
  parent: string
  resolved: boolean
}

/** A comment and its answers, the oldest first. */
export interface CommentThread extends Comment {
  answers: Comment[]
}

function short(words: string): string {
  const text = words.trim()
  return text.length > QUOTE ? `${text.slice(0, QUOTE)}…` : text
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '')

/** A remote value is not trusted: a value that is not a comment does not show. */
export function readComment(value: unknown): Comment | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { id, name, text, at, color, quote, from, to, inside, parent, resolved } = value as {
    [key: string]: JsonValue | undefined
  }
  if (typeof id !== 'string' || typeof name !== 'string' || typeof text !== 'string') return null
  return {
    id,
    name,
    text,
    at: typeof at === 'number' ? at : 0,
    color: typeof color === 'string' && HEX.test(color) ? color : FALLBACK_COLOR,
    quote: textOf(quote),
    from,
    to,
    inside: inside === true,
    parent: textOf(parent),
    resolved: resolved === true,
  }
}

/** The text that a new comment is about: the place in the editor, and the words. */
interface Target {
  from: JsonValue
  to: JsonValue
  inside: boolean
  quote: string
}

const key = new PluginKey('inlay-doc-comments')

/** The parts of a comment that give its place in the text. */
interface Anchors {
  from?: JsonValue | undefined
  to?: JsonValue | undefined
  inside: boolean
}

/** The place of a comment in the text now, or null when the text is not there. */
function placeOf(
  state: EditorState,
  { from, to, inside }: Anchors,
): { from: number; to: number } | null {
  if (from === undefined || to === undefined) return null
  try {
    const [start, end] = [yjsBinding.resolve(state, from), yjsBinding.resolve(state, to)]
    if (start === null || end === null || end > state.doc.content.size || start > end) return null
    const first = inside ? Math.max(start - 1, state.doc.resolve(start).start()) : start
    return first < end ? { from: first, to: end } : null
  } catch {
    // An anchor of a peer is not trusted: a value that is not an anchor marks nothing.
    return null
  }
}

/** The comments of one document, and the marks of the comments in one editor. */
export class DocComments {
  readonly #handle: DocHandle
  readonly #stop: () => void
  #editor: Editor | null = null
  /** Changes at each change of the comments. */
  @tracked private changes = 0
  /** The text of the comment that the person writes now. */
  @tracked target: Target | null = null
  /** The comment that the person clicked in the text. */
  @tracked picked: string | null = null
  /** Called when the person clicks a mark in the text. */
  onPick: (() => void) | undefined

  constructor(handle: DocHandle) {
    this.#handle = handle
    this.#stop = handle.map(COMMENTS).onChange(() => {
      this.changes++
      this.#paint()
    })
  }

  stop(): void {
    this.#stop()
    this.#editor = null
  }

  get #all(): Comment[] {
    void this.changes
    return this.#handle
      .map(COMMENTS)
      .entries()
      .flatMap(([, value]) => readComment(value) ?? [])
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  }

  #threads(resolved: boolean): CommentThread[] {
    const all = this.#all
    return all
      .filter(comment => !comment.parent && comment.resolved === resolved)
      .map(comment => ({
        ...comment,
        answers: all.filter(({ parent }) => parent === comment.id),
      }))
  }

  /** The comments that nobody resolved. */
  get open(): CommentThread[] {
    return this.#threads(false)
  }

  get resolved(): CommentThread[] {
    return this.#threads(true)
  }

  #write(fields: Record<string, JsonValue>): void {
    const user = localUser(this.#handle.awareness)
    const id = crypto.randomUUID()
    this.#handle.map(COMMENTS).set(id, {
      id,
      name: user?.name ?? 'Guest',
      color: user?.color ?? FALLBACK_COLOR,
      at: Date.now(),
      ...fields,
    })
  }

  /** Adds the comment `text` on the target. */
  add(text: string): void {
    const { target } = this
    if (!target || !text.trim()) return
    this.target = null
    this.#write({ text: text.trim(), ...target })
  }

  answer(parent: string, text: string): void {
    if (text.trim()) this.#write({ text: text.trim(), parent })
  }

  /** Resolves a comment, or opens it again. The comment stays in the document. */
  setResolved(id: string, resolved: boolean): void {
    const map = this.#handle.map(COMMENTS)
    const value = map.get(id)
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return
    map.set(id, { ...value, resolved })
    if (this.picked === id) this.picked = null
  }

  /** The words that the person selects in the editor now, or empty. */
  get selected(): string {
    const state = this.#editor?.state
    if (!state) return ''
    return short(state.doc.textBetween(state.selection.from, state.selection.to, ' '))
  }

  /** Makes the selection of the editor the text of a new comment. False with no selection. */
  aim = (): boolean => {
    const editor = this.#editor
    if (!editor) return false
    const { state } = editor
    const { from, to } = state.selection
    const quote = this.selected
    if (!quote) return false
    // An anchor at the start of a paragraph is on the paragraph, and not on its first character, so
    // a text that a person writes before it goes in the mark. Then the anchor is one character on.
    const at = state.doc.resolve(from)
    const inside = at.parent.isTextblock && at.parentOffset === 0
    this.target = {
      from: yjsBinding.anchor(state, inside ? from + 1 : from),
      to: yjsBinding.anchor(state, to),
      inside,
      quote,
    }
    this.#paint()
    return true
  }

  drop = (): void => {
    this.target = null
    this.#paint()
  }

  /** Shows the text of a comment: the editor selects it and scrolls to it. */
  show(comment: Comment): void {
    const editor = this.#editor
    const place = editor && placeOf(editor.state, comment)
    if (place) editor.chain().setTextSelection(place).scrollIntoView().run()
  }

  /** Puts the marks in `editor`. Returns the function that removes them. */
  attach(editor: Editor): () => void {
    this.#editor = editor
    editor.registerPlugin(
      new Plugin({
        key,
        props: {
          decorations: state => this.#marks(state),
          handleClick: (_view, _pos, event) => {
            const mark = event.target instanceof Element && event.target.closest('[data-comment]')
            this.picked = (mark && mark.getAttribute('data-comment')) || null
            if (this.picked) this.onPick?.()
            return false
          },
        },
      }),
    )
    return () => {
      if (!editor.isDestroyed) editor.unregisterPlugin(key)
      if (this.#editor === editor) this.#editor = null
    }
  }

  #marks(state: EditorState): DecorationSet {
    const color = localUser(this.#handle.awareness)?.color ?? FALLBACK_COLOR
    const comments: (Anchors & { id: string; color: string })[] = [...this.open]
    if (this.target) comments.push({ id: '', color, ...this.target })
    return DecorationSet.create(
      state.doc,
      comments.flatMap(comment => {
        const place = placeOf(state, comment)
        if (!place) return []
        return Decoration.inline(place.from, place.to, {
          class: 'doc-mark',
          style: `--doc-mark: ${comment.color}`,
          'data-comment': comment.id,
          'data-test-doc-mark': '',
        })
      }),
    )
  }

  /** Draws the marks again: the text did not change, but the comments did. */
  #paint(): void {
    const editor = this.#editor
    if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(key, true))
  }
}
