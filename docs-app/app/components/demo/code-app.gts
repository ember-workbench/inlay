// The Code app: a tab for each file, with the initials of the people in it, and the editor of the
// open file. Each file is one text of the document, so two people can edit different files, or the
// same file, at the same time.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { concat, fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button, Icon } from '@ember-joinery/ember'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { modifier } from 'ember-modifier'
import type { DocHandle } from '@dovetail-ts/crdt'
import { mountCode } from '@inlay-ts/codemirror'
import { codeLook } from '@inlay-ts/codemirror/look'
import { CodeFiles, setView, views } from '@inlay-ts/core'
import type { CodeFile, PeerUser } from '@inlay-ts/core'
import { Code, initialsOf } from '@inlay-ts/ember'
import EmptyState, { pasteOf } from './empty-state.gts'
import { focusOnce } from './focus-once.ts'
import { inkOn } from './ink-on.ts'
import { CODE, PLUS } from './icons.ts'
import './code-app.css'

/** The extensions of a read-only editor: a person can read the code, and cannot change it. */
const READ_ONLY = [EditorState.readOnly.of(true), EditorView.editable.of(false)]

/** The largest file that a person can drop: a text of a document is not a place for large data. */
const MAX_DROP = 500_000

/** The colour is a hex colour (`views` checks it), so it is safe in a style. */
const faceStyle = ({ color }: PeerUser) => htmlSafe(`background: ${color}; color: ${inkOn(color)}`)

const startNaming = modifier((input: HTMLInputElement) => {
  if (!focusOnce(input, true)) return
  // The end of the name (`.js`) stays: the person types the part before it.
  const end = input.value.lastIndexOf('.')
  input.setSelectionRange(0, end > 0 ? end : input.value.length)
})

/** The key of the editor of a file. */
const keyOf = (file: CodeFile) => `${file.id} ${endOf(file.name)}`

/** The end of the name chooses the language: `.js` of `main.js`. */
const endOf = (name: string) => /\.[a-z0-9]+$/iu.exec(name)?.[0]?.toLowerCase() ?? ''

/**
 * Keeps the accessible name of the editor equal to the name of the file. A new name makes no new
 * editor, so a different person who writes in the file keeps their caret.
 */
const nameEditor = modifier((element: HTMLElement, [label]: [string]) => {
  element.querySelector('.cm-content')?.setAttribute('aria-label', label)
})

interface CodePaneSignature {
  Args: {
    handle: DocHandle
    name: string
    /**
     * True: the text shows, and a person cannot change it. The stage of the meet page: it shows the
     * file that the presenter has open, and it has no tabs.
     */
    readOnly?: boolean
  }
  Element: HTMLElement
}

export class CodePane extends Component<CodePaneSignature> {
  readonly #files: CodeFiles
  @tracked files: CodeFile[]
  @tracked private openId: string | null = null
  /** The id of the file whose name the person writes. */
  @tracked naming: string | null = null
  /** True when the person started an empty document: the editor shows with no text. */
  @tracked private started = false
  @tracked private blank: boolean
  /** Changes at each change of the awareness, so the tabs read the people again. */
  @tracked private presence = 0
  readonly #mounts = new Map<string, ReturnType<typeof mountCode>>()

  constructor(owner: Owner, args: CodePaneSignature['Args']) {
    super(owner, args)
    this.#files = new CodeFiles(args.handle)
    this.files = this.#files.list()
    this.blank = this.#files.empty
    const read = () => {
      this.files = this.#files.list()
      this.blank = this.#files.empty
    }
    const stops = [
      this.#files.onChange(read),
      // The first text of an empty document, from this person or from a different one.
      args.handle.text('code').onChange(() => {
        if (this.blank) read()
      }),
      args.handle.awareness.onChange(() => this.presence++),
    ]
    registerDestructor(this, () => stops.forEach(stop => stop()))
    if (!args.readOnly) this.#tell()
  }

  get empty(): boolean {
    return this.blank && !this.started
  }

  get file(): CodeFile {
    const id = this.args.readOnly ? this.#shownId : this.openId
    return this.files.find(file => file.id === id) ?? this.files[0]!
  }

  /** The file that a different person has open: the presenter, on the stage. */
  get #shownId(): string | undefined {
    return this.files.find(file => this.peopleIn(file).length > 0)?.id
  }

  /** The open file as a list of one item: a different file, or a new language, makes a new editor. */
  get open(): { file: CodeFile; key: string }[] {
    return this.empty ? [] : [{ file: this.file, key: keyOf(this.file) }]
  }

  /** Tells the others which file is open. The write waits: a tab can read the people in a render. */
  #tell(): void {
    const { awareness } = this.args.handle
    const { id } = this.file
    void Promise.resolve().then(() => {
      if (!this.isDestroying) setView(awareness, { file: id })
    })
  }

  choose = (file: CodeFile) => {
    this.openId = file.id
    this.#tell()
  }

  isOpen = (file: CodeFile) => file.id === this.file.id
  isNaming = (file: CodeFile) => file.id === this.naming

  /** The other people who have the file open, one time each. */
  peopleIn = (file: CodeFile): PeerUser[] => {
    void this.presence
    const people = new Map<string, PeerUser>()
    for (const { user, value } of views(this.args.handle.awareness))
      if (
        typeof value === 'object' &&
        value !== null &&
        !Array.isArray(value) &&
        value['file'] === file.id
      )
        people.set(user.id, user)
    return [...people.values()]
  }

  /** One mount function for each editor, so a render does not make the editor again. */
  mountOf = (file: CodeFile) => {
    const key = keyOf(file)
    const made = this.#mounts.get(key)
    if (made) return made
    const { handle, readOnly } = this.args
    const mount = mountCode(handle, {
      name: file.text,
      // A long line wraps, so the editor has no horizontal scroll region.
      extensions: [
        ...codeLook(handle, file.name),
        EditorView.lineWrapping,
        ...(readOnly ? READ_ONLY : []),
      ],
    })
    this.#mounts.set(key, mount)
    return mount
  }

  /** Adds a file, opens it, and starts its name. In an empty document, the first file starts. */
  add = () => {
    const file = this.empty ? this.file : this.#files.add('untitled.js')
    this.started = true
    this.choose(file)
    this.naming = file.id
  }

  /** A double click on a tab, or F2, starts the name of the file. */
  startName = (file: CodeFile) => {
    if (!this.args.readOnly) this.naming = file.id
  }

  endName = (file: CodeFile, event: Event) => {
    if (this.naming !== file.id) return
    this.naming = null
    this.#files.rename(file.id, (event.target as HTMLInputElement).value)
  }

  nameKey = (file: CodeFile, event: KeyboardEvent) => {
    event.stopPropagation()
    if (event.key === 'Enter') this.endName(file, event)
    else if (event.key === 'Escape') this.naming = null
  }

  /** The keys of the tabs: the arrows open the next file, and F2 starts the name. */
  tabKey = (event: KeyboardEvent) => {
    if (event.key === 'F2') return this.startName(this.file)
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (step === undefined) return
    const at = this.files.findIndex(({ id }) => id === this.file.id)
    const next = this.files[(at + step + this.files.length) % this.files.length]!
    event.preventDefault()
    this.choose(next)
    const list = event.currentTarget as HTMLElement
    list.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`)?.focus()
  }

  /** Puts a pasted or a dropped text in the first file of an empty document. */
  #fill(name: string, text: string): void {
    const file = this.file
    this.#files.rename(file.id, name)
    this.args.handle.text(file.text).insert(0, text)
  }

  paste = (event: ClipboardEvent) => {
    const text = this.empty && !this.args.readOnly ? pasteOf(event) : null
    if (!text) return
    event.preventDefault()
    this.#fill('untitled.js', text)
  }

  allowDrop = (event: DragEvent) => {
    if (!this.args.readOnly && event.dataTransfer?.types.includes('Files')) event.preventDefault()
  }

  /** A dropped file is a new file of the document, or the first file of an empty one. */
  drop = async (event: DragEvent) => {
    const [dropped] = event.dataTransfer?.files ?? []
    if (!dropped || this.args.readOnly) return
    event.preventDefault()
    if (dropped.size > MAX_DROP) return
    const text = await dropped.text()
    // A file with a zero byte is not a text.
    if (this.isDestroying || text.includes('\0')) return
    if (this.empty) return this.#fill(dropped.name, text)
    const file = this.#files.add(dropped.name)
    this.args.handle.text(file.text).insert(0, text)
    this.choose(file)
  }

  <template>
    <div
      class='code-app'
      role='group'
      aria-label='Code of {{@name}}'
      tabindex='-1'
      ...attributes
      {{on 'paste' this.paste}}
      {{on 'dragover' this.allowDrop}}
      {{on 'drop' this.drop}}
    >
      <div class='doc-tools code-app-tools'>
        {{#if @readOnly}}
          <span class='code-app-shown'>{{this.file.name}}</span>
        {{else}}
          <div
            class='code-app-tabs'
            role='tablist'
            aria-label='Files of {{@name}}'
            {{on 'keydown' this.tabKey}}
          >
            {{#each this.files key='id' as |file|}}
              {{#if (this.isNaming file)}}
                <input
                  class='code-app-name'
                  aria-label='Name of the file'
                  autocomplete='off'
                  spellcheck='false'
                  maxlength='80'
                  value={{file.name}}
                  {{startNaming}}
                  {{on 'keydown' (fn this.nameKey file)}}
                  {{on 'blur' (fn this.endName file)}}
                />
              {{else}}
                <button
                  type='button'
                  class='code-app-tab'
                  role='tab'
                  aria-selected={{if (this.isOpen file) 'true' 'false'}}
                  tabindex={{if (this.isOpen file) '0' '-1'}}
                  data-id={{file.id}}
                  data-test-code-file
                  {{on 'click' (fn this.choose file)}}
                  {{on 'dblclick' (fn this.startName file)}}
                >
                  <span data-test-code-file-name>{{file.name}}</span>
                  {{#each (this.peopleIn file) key='id' as |person|}}
                    <span
                      class='code-app-face'
                      style={{faceStyle person}}
                      title={{person.name}}
                      data-test-code-file-person
                    >{{initialsOf person.name}}</span>
                  {{/each}}
                </button>
              {{/if}}
            {{/each}}
          </div>
          <Button
            @variant='ghost'
            @size='icon-sm'
            aria-label='New file'
            title='New file'
            {{on 'click' this.add}}
          ><Icon @icon={{PLUS}} @size={{16}} /></Button>
        {{/if}}
      </div>
      {{#each this.open key='key' as |one|}}
        <Code
          class='code-app-editor'
          @label='{{@name}}: {{one.file.name}}'
          @mount={{this.mountOf one.file}}
          {{nameEditor (concat @name ': ' one.file.name)}}
        />
      {{else}}
        <EmptyState
          class='code-app-empty'
          @icon={{CODE}}
          @title='No code yet'
          @hint={{if @readOnly 'The first text shows here' 'Paste a snippet, or drop a file'}}
          @action='New file'
          @onStart={{unless @readOnly this.add}}
        />
      {{/each}}
    </div>
  </template>
}

export default CodePane
