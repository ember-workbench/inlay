// The rich text of the Docs and Slides demos: a Tiptap editor on one field of a Dovetail Yjs
// document, through `@dovetail-ts/tiptap`. The text merges character by character, and each
// editor shows the carets of the other people.
import { tracked } from '@glimmer/tracking'
import { Editor, getSchema } from '@tiptap/core'
import type { JSONContent } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { DOMSerializer } from '@tiptap/pm/model'
import {
  prosemirrorJSONToYXmlFragment,
  yUndoPluginKey,
  yXmlFragmentToProseMirrorRootNode,
} from '@tiptap/y-tiptap'
import type { DocHandle } from '@dovetail-ts/crdt'
import { YjsDocHandle, yjsEngine } from '@dovetail-ts/crdt-yjs'
import { createDovetail } from '@dovetail-ts/tiptap'
import type { Dovetail } from '@dovetail-ts/tiptap'
import { yjsBinding } from '@dovetail-ts/tiptap/yjs'
import { localUser } from './people.ts'

/** The heading levels of an editor. */
const LEVELS = [2, 3, 4] as const
type Level = (typeof LEVELS)[number]

/**
 * The extensions of each editor. The document has its own undo, so StarterKit has none. The page
 * has the only heading of level 1, so the headings of an editor start at level 2.
 */
const extensions = () => [
  StarterKit.configure({ undoRedo: false, link: false, heading: { levels: [...LEVELS] } }),
]

/** The Yjs document of a handle. The rich text demos use only the Yjs engine. */
function yjsHandle(handle: DocHandle): YjsDocHandle {
  if (handle instanceof YjsDocHandle) return handle
  throw new Error('The rich text demos need a document of @dovetail-ts/crdt-yjs.')
}

/**
 * A copy of `handle` that gets each change of `handle`, and gives no change back. A read-only
 * editor shows the copy: the sync of the editor writes its own form of the text to the document
 * at each change of the view (a click is sufficient), and on the copy that write stays on this
 * page. Returns the copy and the function that stops it.
 */
function oneWayCopy(handle: DocHandle): { copy: DocHandle; stop: () => void } {
  const copy = yjsEngine().create()
  copy.applyUpdate(handle.encodeUpdate())
  const stop = handle.onUpdate(update => copy.applyUpdate(update))
  return {
    copy,
    stop: () => {
      stop()
      copy.destroy()
    },
  }
}

/** Writes `content` to the field `field` of an empty document: the sample of a demo. */
export function writeRichText(handle: DocHandle, field: string, content: JSONContent): void {
  const fragment = yjsHandle(handle).doc.getXmlFragment(field)
  prosemirrorJSONToYXmlFragment(getSchema(extensions()), content, fragment)
}

/** Copies the text of the field `from` to the empty field `to` of the same document. */
export function copyRichText(handle: DocHandle, from: string, to: string): void {
  const fragment = yjsHandle(handle).doc.getXmlFragment(from)
  const content: JSONContent = yXmlFragmentToProseMirrorRootNode(
    fragment,
    getSchema(extensions()),
  ).toJSON()
  if (content.content?.length) writeRichText(handle, to, content)
}

/**
 * Draws the text of the field in `element`, with no editor, and draws it again after each change:
 * the small picture of a slide. Returns the stop.
 */
export function drawRichText(element: HTMLElement, handle: DocHandle, field: string): () => void {
  const fragment = yjsHandle(handle).doc.getXmlFragment(field)
  const schema = getSchema(extensions())
  const serializer = DOMSerializer.fromSchema(schema)
  let frame = 0
  const draw = () => {
    const root = yXmlFragmentToProseMirrorRootNode(fragment, schema)
    element.replaceChildren(serializer.serializeFragment(root.content))
  }
  const later = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(draw)
  }
  draw()
  fragment.observeDeep(later)
  return () => {
    cancelAnimationFrame(frame)
    fragment.unobserveDeep(later)
  }
}

/** A paragraph of plain text, for the samples. */
export const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
})

/** A heading of plain text, for the samples. */
export const heading = (level: Level, text: string): JSONContent => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
})

/** A list of plain text items, for the samples. */
export const bullets = (...items: string[]): JSONContent => ({
  type: 'bulletList',
  content: items.map(item => ({ type: 'listItem', content: [paragraph(item)] })),
})

/** The block styles of the toolbar. */
export const STYLES = [
  { value: 'paragraph', label: 'Body' },
  { value: 'h2', label: 'Title' },
  { value: 'h3', label: 'Heading' },
  { value: 'h4', label: 'Subheading' },
] as const

/** The part of the undo manager of Yjs that tells how many steps there are. */
interface UndoStack {
  undoStack: readonly unknown[]
}

export type Mark = 'bold' | 'italic' | 'strike'
export type Block = 'bulletList' | 'orderedList' | 'blockquote'

/**
 * The editor of one rich text field, and the state that the toolbar reads. The pane makes it, so
 * the toolbar in the title bar and the editor in the body share it.
 */
export class RichTextState {
  @tracked editor: Editor | null = null
  /** Changes at each transaction of the editor, so the getters read it again. */
  @tracked changes = 0
  #dovetail: Dovetail | null = null
  /** True: a person cannot change the text. The stage of the meet page sets it. */
  readonly readOnly: boolean
  /** Called at each change of the text by this person, also by an undo. */
  readonly #onEdit: (() => void) | undefined

  constructor(options: { readOnly?: boolean; onEdit?: () => void } = {}) {
    this.readOnly = options.readOnly === true
    this.#onEdit = options.onEdit
  }

  /**
   * Starts an editor in `element` on the field `field` of `handle`. Returns the stop. The editor
   * starts, and a stopped editor goes, after a microtask: a modifier calls this while Ember
   * renders, and the editor changes tracked state and the awareness, which the render reads.
   */
  start(element: HTMLElement, handle: DocHandle, field: string, label: string): () => void {
    let editor: Editor | null = null
    let stopped = false
    // A read-only editor shows a one-way copy: it cannot write to the document of each person.
    const copy = this.readOnly ? oneWayCopy(handle) : null
    void Promise.resolve().then(() => {
      if (!stopped)
        editor = this.#start(element, { handle, shown: copy?.copy ?? handle, field, label })
    })
    return () => {
      stopped = true
      void Promise.resolve().then(() => {
        editor?.destroy()
        copy?.stop()
      })
    }
  }

  /** The editor on `shown`: `handle`, or its one-way copy. The user is the user of `handle`. */
  #start(
    element: HTMLElement,
    {
      handle,
      shown,
      field,
      label,
    }: Record<'handle' | 'shown', DocHandle> & Record<'field' | 'label', string>,
  ): Editor {
    const user = localUser(handle.awareness) ?? { id: 'guest', name: 'Guest', color: '#6b7280' }
    const dovetail = createDovetail({ handle: yjsHandle(shown), binding: yjsBinding, user, field })
    const editor = new Editor({
      element,
      extensions: [...extensions(), dovetail.extension],
      editable: !this.readOnly,
      editorProps: {
        attributes: {
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': label,
          ...(this.readOnly ? { 'aria-readonly': 'true' } : {}),
          class: 'demo-rich-text-editor',
        },
      },
      onTransaction: ({ transaction }) => {
        this.changes++
        if (transaction.docChanged && !yjsBinding.isRemote(transaction)) this.#onEdit?.()
      },
    })
    this.#dovetail = dovetail
    this.editor = editor
    return editor
  }

  /** The editor, when it runs. */
  get #live(): Editor | null {
    const editor = this.editor
    return editor && !editor.isDestroyed ? editor : null
  }

  /** The number of words of the text. */
  get words(): number {
    void this.changes
    const text = this.#live?.getText({ blockSeparator: ' ' }) ?? ''
    return text.split(/\s+/).filter(Boolean).length
  }

  /** True when the selection has the mark or is in the block `name`. */
  isActive = (name: Mark | Block): boolean => {
    void this.changes
    return this.#live?.isActive(name) ?? false
  }

  /** The block style of the selection: a value of `STYLES`. */
  get style(): string {
    void this.changes
    for (const level of LEVELS) {
      if (this.#live?.isActive('heading', { level })) return `h${level}`
    }
    return 'paragraph'
  }

  toggle = (name: Mark | Block): void => {
    const chain = this.#live?.chain().focus()
    if (!chain) return
    const commands: Record<Mark | Block, () => boolean> = {
      bold: () => chain.toggleBold().run(),
      italic: () => chain.toggleItalic().run(),
      strike: () => chain.toggleStrike().run(),
      bulletList: () => chain.toggleBulletList().run(),
      orderedList: () => chain.toggleOrderedList().run(),
      blockquote: () => chain.toggleBlockquote().run(),
    }
    commands[name]()
  }

  setStyle = (value: string): void => {
    const chain = this.#live?.chain().focus()
    if (!chain) return
    const level = LEVELS.find(level => `h${level}` === value)
    if (level) chain.setHeading({ level }).run()
    else chain.setParagraph().run()
  }

  /**
   * Undoes the last change of this person only: the changes of the other people stay. False when
   * there is no change of this person in the text.
   */
  undo = (): boolean => {
    const done = this.#dovetail?.undo() ?? false
    this.changes++
    return done
  }

  /** The number of steps of this person that `undo` can take back. */
  get depth(): number {
    const state = this.#live?.state
    const undo =
      state && (yUndoPluginKey.getState(state) as { undoManager?: UndoStack } | undefined)
    return undo?.undoManager?.undoStack.length ?? 0
  }

  redo = (): boolean => {
    const done = this.#dovetail?.redo() ?? false
    this.changes++
    return done
  }
}
