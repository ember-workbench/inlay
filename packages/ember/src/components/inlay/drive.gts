import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying } from '@ember/destroyable'
import { concat, fn, get } from '@ember/helper'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import {
  Alert,
  AlertDialog,
  Button,
  Dialog,
  DropdownMenu,
  Icon,
  Input,
  Label,
} from '@ember-joinery/ember'
import type { Kind } from '@inlay-ts/core'
import { fillText } from '../../booking.ts'
import { DEFAULT_DRIVE_KINDS, DEFAULT_DRIVE_TEXTS, driveOrder, isDriveFolder } from '../../drive.ts'
import type {
  DriveDocument,
  DriveEntry,
  DriveKindTexts,
  DriveSource,
  DriveTexts,
} from '../../drive.ts'
import { MORE } from '../../meeting-icons.ts'
import '../../drive.css'

export interface DriveSignature {
  Args: {
    /** The drive: `createDriveClient` or `driveOf` of `@inlay-ts/storage`. */
    drive: DriveSource
    /** The person opens a document. A new document opens too. */
    onOpen: (document: DriveDocument) => void
    /** The kinds that the person can make: the ones that the host can open. */
    kinds: readonly Kind[]
    /** True: the person can read only, so the screen has no control that changes a file. */
    readOnly?: boolean | undefined
    /** The texts of the host. Each text that it does not give is the default text. */
    texts?: Partial<DriveTexts> | undefined
    /** The names of the kinds. Each name that it does not give is the default name. */
    kindTexts?: Partial<DriveKindTexts> | undefined
    /** The locale of the times and of the order. The locale of the browser without it. */
    locale?: string | undefined
    /** The IANA time zone of the times. The zone of the browser without it. */
    timeZone?: string | undefined
  }
  Element: HTMLElement
}

/** The states of the list. `data-state` of the host has the state. */
type Status = 'loading' | 'ready' | 'failed'

/** The form that asks for a name: for a new entry, or for an entry that has one. */
type NameForm = { act: 'create'; type: Kind | 'folder' } | { act: 'rename'; entry: DriveEntry }

const codeOf = (error: unknown): unknown =>
  typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined

/**
 * The files of a person or a team: folders, documents and a trash (ADR 0009). The host opens a
 * document in its room, where the people edit it together.
 */
export default class Drive extends Component<DriveSignature> {
  readonly id = guidFor(this)
  /** One drive for the life of the screen: a change must not go to the drive of another team. */
  readonly drive = this.args.drive

  @tracked status: Status = 'loading'
  /** The folders from the root to the folder that shows. */
  @tracked folders: { id: string; name: string }[] = []
  @tracked inTrash = false
  @tracked entries: DriveEntry[] = []
  /** A change of the list that failed. */
  @tracked notSaved = false
  @tracked form: NameForm | undefined
  @tracked name = ''
  @tracked nameProblem: string | null = null
  @tracked saving = false
  /** The entry that the question about "Delete forever" names. */
  @tracked doomed: DriveEntry | undefined
  /** The button that gets the focus when the form or the question closes. */
  #opener = ''
  /** The entries that a change takes out of the list now. */
  readonly #changing = new Set<string>()
  /** The number of the last request of the list. An older answer has no effect. */
  #request = 0

  constructor(owner: Owner, args: DriveSignature['Args']) {
    super(owner, args)
    void this.load()
  }

  get texts(): DriveTexts {
    return { ...DEFAULT_DRIVE_TEXTS, ...this.args.texts }
  }

  get kindTexts(): DriveKindTexts {
    return { ...DEFAULT_DRIVE_KINDS, ...this.args.kindTexts }
  }

  get newTypes(): (Kind | 'folder')[] {
    return ['folder', ...this.args.kinds]
  }

  get folder(): string | null {
    return this.folders.at(-1)?.id ?? null
  }

  /** The name of the place that shows. */
  get here(): string {
    if (this.inTrash) return this.texts.trash
    return this.folders.at(-1)?.name ?? this.texts.allDocuments
  }

  /** The places above the one that shows. */
  get above(): { name: string; depth: number }[] {
    if (!this.inTrash && this.folders.length === 0) return []
    const folders = this.inTrash ? [] : this.folders.slice(0, -1)
    return [this.texts.allDocuments, ...folders.map(({ name }) => name)].map((name, depth) => ({
      name,
      depth,
    }))
  }

  get rows() {
    const when = new Intl.DateTimeFormat(this.args.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: this.args.timeZone,
    })
    return driveOrder(this.entries, this.args.locale).map(entry => ({
      entry,
      kind: this.kindTexts[entry.type],
      saved: isDriveFolder(entry) || !entry.savedAt ? '' : when.format(entry.savedAt),
      actions: fillText(this.texts.actions, { name: entry.name }),
    }))
  }

  get isLoading(): boolean {
    return this.status === 'loading'
  }

  get hasFailed(): boolean {
    return this.status === 'failed'
  }

  get emptyText(): string | null {
    if (this.status !== 'ready' || this.entries.length > 0) return null
    return this.inTrash ? this.texts.emptyTrash : this.texts.empty
  }

  get canCreate(): boolean {
    return !this.args.readOnly && !this.inTrash
  }

  get formTitle(): string {
    if (this.form?.act !== 'create') return this.texts.renameTitle
    return fillText(this.texts.newTitle, { kind: this.kindTexts[this.form.type] })
  }

  get formButton(): string {
    return this.form?.act === 'create' ? this.texts.create : this.texts.save
  }

  get question(): string {
    return fillText(this.texts.purgeQuestion, { name: this.doomed?.name ?? '' })
  }

  load = async (): Promise<void> => {
    const request = ++this.#request
    try {
      const entries = await this.#read()
      if (isDestroying(this) || request !== this.#request) return
      this.entries = entries
      this.status = 'ready'
    } catch {
      if (!isDestroying(this) && request === this.#request) this.status = 'failed'
    }
  }

  async #read(): Promise<DriveEntry[]> {
    const { drive } = this
    if (this.inTrash) return drive.trash()
    if (this.folder !== null) return drive.list(this.folder)
    // The root has the folders. The documents that are in no folder show next to them.
    return (await Promise.all([drive.list(null), drive.unfiled()])).flat()
  }

  /** Shows a place. The control that the person used can go away, so the title gets the focus. */
  #go(folders: { id: string; name: string }[], inTrash = false) {
    this.folders = folders
    this.inTrash = inTrash
    this.entries = []
    this.notSaved = false
    this.status = 'loading'
    this.#focusTitle()
    void this.load()
  }

  #focusTitle() {
    document.getElementById(`${this.id}-title`)?.focus()
  }

  /** The menu item that opened the dialog is gone, so the focus goes to the button of the menu. */
  returnFocus = (event: Event) => {
    event.preventDefault()
    const opener = document.getElementById(this.#opener)
    if (opener) opener.focus()
    else this.#focusTitle()
  }

  goUp = (depth: number) => this.#go(this.folders.slice(0, depth))
  showTrash = () => this.#go([], true)

  retry = () => {
    this.status = 'loading'
    this.#focusTitle()
    void this.load()
  }

  open = (entry: DriveEntry) => {
    if (isDriveFolder(entry)) this.#go([...this.folders, { id: entry.id, name: entry.name }])
    else this.args.onOpen(entry)
  }

  #ask(form: NameForm, name: string) {
    this.form = form
    this.#opener = `${this.id}-${form.act === 'create' ? 'new' : form.entry.id}`
    this.name = name
    this.nameProblem = null
  }

  create = (type: Kind | 'folder') => this.#ask({ act: 'create', type }, '')
  rename = (entry: DriveEntry) => this.#ask({ act: 'rename', entry }, entry.name)
  setName = (value: string) => (this.name = value)

  setFormOpen = (open: boolean) => {
    // A save in progress owns the form: it closes the form, or shows its error there.
    if (!open && !this.saving) this.form = undefined
  }

  submit = async (event: Event) => {
    event.preventDefault()
    const { form } = this
    if (!form || this.saving) return
    if (this.name.trim() === '') {
      this.nameProblem = this.texts.nameProblem
      return
    }
    this.saving = true
    try {
      const entry = await this.#save(form, this.name.trim())
      if (isDestroying(this)) return
      this.form = undefined
      void this.load()
      if (form.act === 'create' && !isDriveFolder(entry)) this.args.onOpen(entry)
    } catch (error) {
      if (isDestroying(this)) return
      const badName = codeOf(error) === 'bad-name'
      this.nameProblem = badName ? this.texts.nameProblem : this.texts.notSaved
    } finally {
      if (!isDestroying(this)) this.saving = false
    }
  }

  #save(form: NameForm, name: string): Promise<DriveEntry> {
    const { drive } = this
    if (form.act === 'rename') return drive.rename(form.entry.id, name)
    if (form.type === 'folder') return drive.newFolder(name, this.folder)
    return drive.newDocument(name, form.type, this.folder)
  }

  /** Does a change that takes a row out of the list. */
  async #takeOut(entry: DriveEntry, change: (id: string) => Promise<unknown>) {
    if (this.#changing.has(entry.id)) return
    this.#changing.add(entry.id)
    this.notSaved = false
    try {
      await change(entry.id)
      if (isDestroying(this)) return
      await this.load()
      if (isDestroying(this)) return
      // The focus goes to the title from the row that goes away, its menu and the question, and
      // not from a different control.
      const from = document.activeElement
      const row = document.getElementById(`${this.id}-row-${entry.id}`)
      if (from === document.body || row?.contains(from) || from?.closest('[role="alertdialog"]'))
        this.#focusTitle()
    } catch {
      if (!isDestroying(this)) this.notSaved = true
    } finally {
      this.#changing.delete(entry.id)
    }
  }

  remove = (entry: DriveEntry) => void this.#takeOut(entry, id => this.drive.remove(id))
  restore = (entry: DriveEntry) => void this.#takeOut(entry, id => this.drive.restore(id))
  askPurge = (entry: DriveEntry) => {
    this.doomed = entry
    this.#opener = `${this.id}-${entry.id}`
  }

  setQuestionOpen = (open: boolean) => {
    if (!open) this.doomed = undefined
  }

  purge = () => {
    if (this.doomed) void this.#takeOut(this.doomed, id => this.drive.purge(id))
  }

  <template>
    <section
      class='inlay-drive'
      aria-labelledby='{{this.id}}-title'
      aria-busy={{if this.isLoading 'true'}}
      data-state={{this.status}}
      data-test-inlay-drive
      ...attributes
    >
      <div class='inlay-drive__bar'>
        <nav aria-label={{this.texts.path}}>
          <ol class='inlay-drive__path'>
            {{#each this.above key='depth' as |place|}}
              <li>
                <Button
                  @variant='ghost'
                  @size='sm'
                  dir='auto'
                  data-test-inlay-drive-place
                  {{on 'click' (fn this.goUp place.depth)}}
                >{{place.name}}</Button>
              </li>
            {{/each}}
            <li>
              <h2
                id='{{this.id}}-title'
                tabindex='-1'
                dir='auto'
                data-test-inlay-drive-place
              >{{this.here}}</h2>
            </li>
          </ol>
        </nav>
        <div class='inlay-drive__bar'>
          {{#unless this.inTrash}}
            <Button @variant='ghost' data-test-inlay-drive-trash {{on 'click' this.showTrash}}>
              {{this.texts.trash}}
            </Button>
          {{/unless}}
          {{#if this.canCreate}}
            <DropdownMenu as |m|>
              <Button
                id='{{this.id}}-new'
                data-test-inlay-drive-new
                {{m.trigger}}
              >{{this.texts.new}}</Button>
              <m.Content @align='end'>
                {{#each this.newTypes as |type|}}
                  <m.Item @onSelect={{fn this.create type}} data-test-inlay-drive-choice>
                    {{get this.kindTexts type}}
                  </m.Item>
                {{/each}}
              </m.Content>
            </DropdownMenu>
          {{/if}}
        </div>
      </div>

      {{#if this.notSaved}}
        <Alert @variant='destructive' data-test-inlay-drive-problem as |a|>
          <a.Description>{{this.texts.notSaved}}</a.Description>
        </Alert>
      {{/if}}

      {{#if this.hasFailed}}
        <Alert @variant='destructive' data-test-inlay-drive-message as |a|>
          <a.Description>{{this.texts.failed}}</a.Description>
        </Alert>
        <div>
          <Button @variant='outline' data-test-inlay-drive-retry {{on 'click' this.retry}}>
            {{this.texts.retry}}
          </Button>
        </div>
      {{else}}
        <div role='status'>
          {{#if this.isLoading}}
            <p class='inlay-drive__message'>{{this.texts.loading}}</p>
          {{else if this.emptyText}}
            <p class='inlay-drive__message' data-test-inlay-drive-message>{{this.emptyText}}</p>
          {{/if}}
        </div>
        {{#if this.rows.length}}
          <ul class='inlay-drive__list'>
            {{#each this.rows key='entry.id' as |row|}}
              <li
                id='{{this.id}}-row-{{row.entry.id}}'
                class='inlay-drive__row'
                data-test-inlay-drive-row
              >
                {{#if this.inTrash}}
                  <span
                    class='inlay-drive__name'
                    dir='auto'
                    data-test-inlay-drive-name
                  >{{row.entry.name}}</span>
                {{else}}
                  <button
                    type='button'
                    class='inlay-drive__name'
                    dir='auto'
                    data-test-inlay-drive-name
                    {{on 'click' (fn this.open row.entry)}}
                  >{{row.entry.name}}</button>
                {{/if}}
                <span class='inlay-drive__details' data-test-inlay-drive-details>
                  <span>{{row.kind}}</span>
                  {{#if row.saved}}
                    <span>{{row.saved}}</span>
                  {{/if}}
                </span>
                {{#unless @readOnly}}
                  <DropdownMenu as |m|>
                    <Button
                      @variant='ghost'
                      @size='icon'
                      id='{{this.id}}-{{row.entry.id}}'
                      aria-label={{row.actions}}
                      data-test-inlay-drive-actions
                      {{m.trigger}}
                    ><Icon @icon={{MORE}} @size={{16}} /></Button>
                    <m.Content @align='end'>
                      {{#if this.inTrash}}
                        <m.Item
                          @onSelect={{fn this.restore row.entry}}
                          data-test-inlay-drive-choice
                        >{{this.texts.restore}}</m.Item>
                        <m.Item
                          @variant='destructive'
                          @onSelect={{fn this.askPurge row.entry}}
                          data-test-inlay-drive-choice
                        >{{this.texts.purge}}</m.Item>
                      {{else}}
                        <m.Item
                          @onSelect={{fn this.rename row.entry}}
                          data-test-inlay-drive-choice
                        >{{this.texts.rename}}</m.Item>
                        <m.Item
                          @onSelect={{fn this.remove row.entry}}
                          data-test-inlay-drive-choice
                        >{{this.texts.remove}}</m.Item>
                      {{/if}}
                    </m.Content>
                  </DropdownMenu>
                {{/unless}}
              </li>
            {{/each}}
          </ul>
        {{/if}}
      {{/if}}

      <Dialog @open={{if this.form true false}} @onOpenChange={{this.setFormOpen}} as |d|>
        <d.Content @onCloseAutoFocus={{this.returnFocus}}>
          <d.Header>
            <d.Title>{{this.formTitle}}</d.Title>
          </d.Header>
          <form
            novalidate
            class='inlay-drive__form'
            data-test-inlay-drive-form
            {{on 'submit' this.submit}}
          >
            <Label for='{{this.id}}-name'>{{this.texts.name}}</Label>
            <Input
              id='{{this.id}}-name'
              @value={{this.name}}
              @onValueChange={{this.setName}}
              dir='auto'
              autocomplete='off'
              maxlength='200'
              aria-invalid={{if this.nameProblem 'true'}}
              aria-describedby={{if this.nameProblem (concat this.id '-name-problem')}}
              data-test-inlay-drive-name-field
            />
            {{#if this.nameProblem}}
              <p
                id='{{this.id}}-name-problem'
                role='alert'
                class='inlay-drive__problem'
                data-test-inlay-drive-problem
              >{{this.nameProblem}}</p>
            {{/if}}
            <d.Footer>
              <Button type='button' @variant='outline' {{d.close}}>{{this.texts.cancel}}</Button>
              <Button
                type='submit'
                aria-disabled={{if this.saving 'true'}}
                data-test-inlay-drive-save
              >
                {{this.formButton}}
              </Button>
            </d.Footer>
          </form>
        </d.Content>
      </Dialog>

      <AlertDialog
        @open={{if this.doomed true false}}
        @onOpenChange={{this.setQuestionOpen}}
        as |d|
      >
        <d.Content @onCloseAutoFocus={{this.returnFocus}} data-test-inlay-drive-question>
          <d.Header>
            <d.Title>{{this.question}}</d.Title>
            <d.Description>{{this.texts.purgeWarning}}</d.Description>
          </d.Header>
          <d.Footer>
            <d.Cancel data-test-inlay-drive-answer>{{this.texts.cancel}}</d.Cancel>
            <d.Action
              data-test-inlay-drive-answer
              {{on 'click' this.purge}}
            >{{this.texts.purge}}</d.Action>
          </d.Footer>
        </d.Content>
      </AlertDialog>
    </section>
  </template>
}
