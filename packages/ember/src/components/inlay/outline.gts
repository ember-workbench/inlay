import type { TOC } from '@ember/component/template-only'
import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Icon } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember/components/icon'
import { selections, setSelection } from '@inlay-ts/core'
import type {
  DocRecord,
  PeerUser,
  Place,
  PresenceAwareness,
  RecordHistory,
  Records,
} from '@inlay-ts/core'
import { attach } from '../../attach.ts'
import { inkOn } from '../../ink.ts'
import '../../outline.css'

/**
 * What an app can tell an outline to do (`@onReady`), for a row of tools. Each action works on the
 * item with the focus, or the last one that had it. `can` says if the action can do its work now.
 */
export interface OutlineControls {
  /** Adds an item after the item with the focus, or at the end, and starts its edit. */
  add(): void
  /** Adds an item at the end of the outline, and starts its edit. */
  addLast(): void
  run(action: OutlineAction): void
  can(action: OutlineAction): boolean
}

/** An action on one item: move it, or delete it with the items inside it. */
export type OutlineAction = 'out' | 'in' | 'up' | 'down' | 'delete'

export interface OutlineSignature {
  Args: {
    /** The records of the outline: `openDoc(handle, 'outline')`. */
    records: Records
    /** The accessible name of the tree. */
    label: string
    /** The awareness of the document. With it, the outline shows and writes the selection. */
    awareness?: PresenceAwareness
    /** The origin of each move, for example the undo scope of the person. */
    origin?: unknown
    /**
     * True: a person cannot change the items, and the tree has `data-read-only`. The arrows still
     * move the focus, and open and close an item, so a person with a screen reader reads the
     * tree. ARIA does not allow `aria-readonly` on a tree.
     */
    readOnly?: boolean
    /**
     * The undo of the person. Give the records of `history.map` as `@records`. The outline puts
     * each action in one step.
     */
    history?: RecordHistory | undefined
    /** Called with the title of an item after the person deletes it. */
    onDelete?: ((title: string) => void) | undefined
    /** Called one time with the controls of the outline. */
    onReady?: ((controls: OutlineControls) => void) | undefined
  }
  Element: HTMLUListElement
}

/** One visible item of the tree. */
interface Row {
  record: DocRecord
  title: string
  level: number
  size: number
  position: number
  /** The number of children. */
  count: number
  expanded: boolean
}

/** The title of an item. A person can empty a title: only an item with no title shows its id. */
const titleOf = (record: DocRecord) =>
  typeof record['title'] === 'string' ? record['title'] : record.id

const CHEVRON_DOWN: IconNode = [['path', { d: 'm6 9 6 6 6-6' }]]
const CHEVRON_RIGHT: IconNode = [['path', { d: 'm9 6 6 6-6 6' }]]

const firstName = (person: PeerUser) => person.name.trim().split(/\s+/)[0] ?? ''

/** The colour is a hex colour (`selections` checks it), so it is safe in a style. */
const tagStyle = ({ color }: PeerUser) => htmlSafe(`background: ${color}; color: ${inkOn(color)}`)

const itemsText = (count: number) => (count === 1 ? '1 item' : `${count} items`)

/** The focus goes to the field of a new edit, with the caret at the end of the text. */
const startEdit = (field: HTMLElement) => {
  if (!(field instanceof HTMLInputElement)) return undefined
  field.focus()
  field.setSelectionRange(field.value.length, field.value.length)
  return undefined
}

/** The move that a key asks for: Tab and Shift+Tab, or Alt with an arrow. */
function moveOf({ key, altKey, shiftKey }: KeyboardEvent): OutlineAction | undefined {
  if (key === 'Tab') return shiftKey ? 'out' : 'in'
  if (!altKey) return undefined
  return key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : undefined
}

/**
 * The row that gets the focus when the rows `gone` go away from `at`: the row below, or else the row
 * above. An empty item that goes away by itself (`quiet`) gives the focus to the row above first.
 */
function rowAfter(
  rows: readonly Row[],
  at: number,
  gone: ReadonlySet<string>,
  quiet: boolean,
): Row | undefined {
  const above = rows[at - 1]
  const below = rows.slice(at).find(({ record }) => !gone.has(record.id))
  return quiet ? (above ?? below) : (below ?? above)
}

/**
 * A co-edited outline (FR-3, NFR-3): a tree of records with the `tree` and `treeitem` roles.
 *
 * - ArrowUp and ArrowDown move the focus. ArrowRight opens an item, ArrowLeft closes it.
 * - Tab makes the item a child of the item above it. Shift+Tab moves it after its parent.
 * - Alt+ArrowUp and Alt+ArrowDown move the item before or after its sibling.
 * - Enter or F2 starts the edit of the title, and so does a click on it. In an edit, Enter adds an
 *   item below, Tab and Shift+Tab move the item, and Escape ends the edit.
 * - Delete removes the item and the items inside it. Backspace in an empty title does the same.
 *
 * An item with no text at the end of its edit goes away. A closed item shows the number of its
 * children. The tree reads the records with the read rule
 * of `Records`, so each record shows one time, with no loop.
 */
export default class Outline extends Component<OutlineSignature> {
  /** Changes at each change of the records, so the getters read them again. */
  @tracked private changes = 0
  /** The ids of the closed items. This is local state: it is not in the document. */
  @tracked private closed = new Set<string>()
  /** The id of the item with the tab stop. */
  @tracked private active: string | null = null
  /** The id of the item in edit. */
  @tracked private editing: string | null = null
  /** The id of the item in edit when this person added it: its text belongs to the same step. */
  #fresh: string | null = null
  /** True from a change of the records to the end of the render that shows it. */
  #changed = false
  /** Changes at each change of the awareness, so the rings read it again. */
  @tracked private presence = 0
  /** True while the awareness has the selection of this outline. */
  #selects = false
  /** True after the focus left the tree, until an item has the focus again. */
  #left = false

  constructor(owner: Owner, args: OutlineSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.records.onChange(() => {
        this.changes++
        this.#changed = true
        setTimeout(() => (this.#changed = false), 0)
      }),
    )
    const { awareness } = args
    // The awareness can live longer than the outline.
    if (awareness)
      registerDestructor(
        this,
        awareness.onChange(() => this.presence++),
      )
    if (awareness)
      registerDestructor(this, () => {
        if (this.#selects) setSelection(awareness, null)
      })
    args.onReady?.({ add: this.add, addLast: this.addLast, run: this.run, can: this.can })
  }

  /** The other people who select each item, by the id of the item, one time each. */
  @cached
  private get peers(): Map<string, PeerUser[]> {
    void this.presence
    const peers = new Map<string, PeerUser[]>()
    if (!this.args.awareness) return peers
    for (const { user, value } of selections(this.args.awareness)) {
      if (!('ids' in value) || value.kind !== 'outline') continue
      for (const id of value.ids) {
        const people = peers.get(id) ?? []
        if (!people.some(person => person.id === user.id)) peers.set(id, [...people, user])
      }
    }
    return peers
  }

  peopleOn = (row: Row): PeerUser[] => this.peers.get(row.record.id) ?? []
  ringOf = (row: Row): string | undefined => this.peopleOn(row)[0]?.color

  isEditing = (row: Row) => this.editing === row.record.id

  /** One read of the map for each change: the tree, in one pass (review 5). */
  @cached
  get rows(): Row[] {
    void this.changes
    const rows: Row[] = []
    const tree = this.args.records.tree()
    const walk = (parent: string | null, level: number) => {
      const children = tree.get(parent) ?? []
      children.forEach((record, index) => {
        const count = tree.get(record.id)?.length ?? 0
        const expanded = count > 0 && !this.closed.has(record.id)
        rows.push({
          record,
          title: titleOf(record),
          level,
          size: children.length,
          position: index + 1,
          count,
          expanded,
        })
        if (expanded) walk(record.id, level + 1)
      })
    }
    walk(null, 1)
    return rows
  }

  @cached
  get tabStop(): string | null {
    const rows = this.rows
    return rows.some(row => row.record.id === this.active)
      ? this.active
      : (rows[0]?.record.id ?? null)
  }

  /** The level of the row and the colour of its ring, for the styles. */
  styleOf = (row: Row) => {
    const ring = this.ringOf(row)
    const level = `--inlay-outline-level: ${row.level - 1}`
    return htmlSafe(ring === undefined ? level : `${level}; --inlay-outline-ring: ${ring}`)
  }

  isTabStop = (row: Row) => row.record.id === this.tabStop

  focused = (id: string) => {
    this.active = id
    if (!this.args.awareness) return
    this.#left = false
    this.#selects = true
    setSelection(this.args.awareness, { kind: 'outline', ids: [id] })
  }

  /** The focus leaves the tree: the selection presence goes (review 13). */
  focusout = (event: FocusEvent) => {
    const tree = event.currentTarget as HTMLElement
    const next = event.relatedTarget
    if (next instanceof Node && tree.contains(next)) return
    const { awareness } = this.args
    if (!awareness) return
    // The browser sends this event in a render when the tree goes, so the write waits for the end
    // of the render. A focus that comes back before that keeps the selection. A window that loses
    // the focus sends this event too, and the item stays the active element of the page.
    this.#left = true
    void Promise.resolve().then(() => {
      if (!this.#selects || !this.#left) return
      this.#selects = false
      setSelection(awareness, null)
    })
  }

  keydown = (id: string, event: KeyboardEvent) => {
    const tree = (event.currentTarget as HTMLElement).closest('[role="tree"]')
    const handled = this.editing === id ? this.#editKey(id, event) : this.#key(id, event)
    if (!handled) return
    event.preventDefault()
    this.#refocus(tree)
  }

  /**
   * Gives the focus back to the active item after the render, or to its field in an edit: a move or
   * a new item changes the DOM. The render runs in a microtask before this task.
   */
  #refocus(tree: Element | null | undefined) {
    setTimeout(() => {
      const id = this.active
      const item = tree?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id ?? '')}"]`)
      if (this.editing !== null && this.editing === id) item?.querySelector('input')?.focus()
      else item?.focus()
    }, 0)
  }

  /** The element of the tree, for the focus after an action of the app. */
  #tree: HTMLElement | null = null
  takeTree = (tree: HTMLElement) => {
    this.#tree = tree
    return () => (this.#tree = null)
  }

  /** One action of the person: one undo takes back all its writes. */
  #step(run: () => void): void {
    if (this.args.history) this.args.history.step(run)
    else run()
  }

  /** The item and its neighbours, for a move. */
  #around(id: string) {
    const records = this.args.records
    const parent = records.parentOf(id)
    const siblings = records.children(parent)
    const at = siblings.findIndex(record => record.id === id)
    return { parent, above: siblings[at - 1], below: siblings[at + 1], known: at !== -1 }
  }

  /** The place that the action gives to the item, or undefined when it cannot move so. */
  #placeOf(id: string, action: OutlineAction): Place | undefined {
    const { parent, above, below } = this.#around(id)
    if (action === 'in') return above && { parent: above.id }
    if (action === 'out') return parent === null ? undefined : { after: parent }
    if (action === 'up') return above && { before: above.id }
    return action === 'down' && below ? { after: below.id } : undefined
  }

  /** True when the action can do its work on the item with the focus. */
  can = (action: OutlineAction): boolean => {
    void this.changes
    const id = this.active
    if (id === null || this.args.readOnly || !this.#around(id).known) return false
    return action === 'delete' || this.#placeOf(id, action) !== undefined
  }

  /** Runs an action of the tools on the item with the focus. */
  run = (action: OutlineAction): void => {
    if (!this.can(action) || this.active === null) return
    if (action === 'delete') this.#remove(this.active)
    else this.#move(this.active, action)
    this.#refocus(this.#tree)
  }

  #move(id: string, action: OutlineAction): boolean {
    const place = this.#placeOf(id, action)
    if (!place) return false
    this.#step(() => this.args.records.move(id, place, this.args.origin))
    if (typeof place.parent === 'string') this.#open(place.parent)
    return true
  }

  /** The item and all the items inside it: the records leave the items inside at the root. */
  #inside(id: string): string[] {
    const tree = this.args.records.tree()
    const ids = [id]
    for (const next of ids) for (const child of tree.get(next) ?? []) ids.push(child.id)
    return ids
  }

  /** Deletes the item with the items inside it. The focus goes to the row above, or below. */
  #remove(id: string, quiet = false): void {
    const rows = this.rows
    const at = rows.findIndex(row => row.record.id === id)
    const row = rows[at]
    if (!row) return
    const gone = new Set(this.#inside(id))
    this.active = rowAfter(rows, at, gone, quiet)?.record.id ?? null
    if (this.editing === id) this.editing = null
    const remove = () => {
      for (const one of gone) this.args.records.remove(one, this.args.origin)
    }
    // A new item with no text is not a step: there is nothing to undo.
    if (quiet && this.#fresh === id && this.args.history) this.args.history.more(remove)
    else this.#step(remove)
    this.#fresh = null
    if (!quiet) this.args.onDelete?.(row.title)
  }

  /** Starts the edit of an item. The focus goes to its field when the field shows. */
  edit = (id: string): void => {
    if (this.args.readOnly || this.editing === id) return
    this.#endEdit()
    this.active = id
    this.editing = id
    this.focused(id)
  }

  /** Ends the edit. An item with no text goes away. */
  #endEdit(): void {
    const id = this.editing
    if (id === null) return
    this.editing = null
    if (this.#isEmpty(id)) this.#remove(id, true)
    this.#fresh = null
  }

  /** True for an item with no text and with no items inside: it goes away. */
  #isEmpty(id: string): boolean {
    const record = this.args.records.get(id)
    return record !== undefined && titleOf(record).trim() === '' && this.#inside(id).length === 1
  }

  /** Puts a new item with no text at `place`, and starts its edit. */
  #insert(place: Place): void {
    const id = crypto.randomUUID()
    this.#step(() => this.args.records.put({ id, title: '' }, place, this.args.origin))
    this.active = id
    this.editing = id
    this.#fresh = id
    this.focused(id)
  }

  /** Adds an item below the item `id`: its first child when it is open, else after it. */
  #addBelow(id: string): void {
    const row = this.rows.find(({ record }) => record.id === id)
    const first = row?.expanded ? this.args.records.children(id)[0] : undefined
    this.#insert(first ? { before: first.id } : { after: id })
  }

  add = (): void => {
    if (this.args.readOnly) return
    const id = this.active
    this.#endEdit()
    if (id !== null && this.args.records.get(id)) this.#addBelow(id)
    else this.#insert({})
  }

  addLast = (): void => {
    if (this.args.readOnly) return
    this.#endEdit()
    this.#insert({})
  }

  /** Writes only the title, at each key, so the other people see the text and a move stays. */
  type = (id: string, event: Event): void => {
    const { records, origin, history } = this.args
    const title = (event.target as HTMLInputElement).value
    const write = () => records.setField(id, 'title', title, origin)
    if (history && this.#fresh === id) history.more(write)
    else write()
  }

  /**
   * The focus leaves the field: the edit ends. When the item moves, by this person or by a different
   * one, the browser takes the focus from the field in the render: then the field gets it back.
   */
  leave = (id: string, event: FocusEvent): void => {
    if (this.editing !== id) return
    if (!this.#changed) return this.#endEdit()
    const field = event.currentTarget as HTMLElement
    setTimeout(() => field.isConnected && this.editing === id && field.focus(), 0)
  }

  /** Runs a key of the item in edit. True when the outline used the key. */
  #editKey(id: string, event: KeyboardEvent): boolean {
    const { key } = event
    const field = event.target as HTMLInputElement
    // An input method of the system uses Enter to choose a word.
    if (event.isComposing) return false
    const action = moveOf(event)
    if (action) return this.#move(id, action)
    if (key === 'Escape') {
      // The item takes the focus before the field goes, so the next key is never lost.
      field.closest<HTMLElement>('[role="treeitem"]')?.focus()
      this.#endEdit()
      return true
    }
    if (key === 'Enter') {
      const text = field.value.trim()
      this.#endEdit()
      if (text !== '') this.#addBelow(id)
      return true
    }
    if (key !== 'Backspace' || field.value !== '' || !this.#isEmpty(id)) return false
    this.#remove(id, true)
    return true
  }

  /** Runs the key of `event` on the item `id`. True when the outline used the key. */
  #key(id: string, event: KeyboardEvent): boolean {
    const index = this.rows.findIndex(row => row.record.id === id)
    if (index === -1) return false
    if (!this.args.readOnly && this.#changeKey(id, event)) return true
    return !event.altKey && this.#walkKey(index, event.key)
  }

  /** Runs a key that changes the item `id`. */
  #changeKey(id: string, event: KeyboardEvent): boolean {
    const { key } = event
    const action = moveOf(event)
    if (action) return this.#move(id, action)
    if (key === 'Enter' || key === 'F2') {
      this.edit(id)
      return true
    }
    if (key !== 'Delete' && key !== 'Backspace') return false
    this.#remove(id)
    return true
  }

  /** Runs a key that goes to a different item, or that opens or closes the item at `index`. */
  #walkKey(index: number, key: string): boolean {
    const rows = this.rows
    const row = rows[index]
    if (!row) return false
    if (key === 'ArrowUp') return this.#focusOn(rows[index - 1])
    if (key === 'ArrowDown') return this.#focusOn(rows[index + 1])
    if (key === 'ArrowRight') return this.#into(row, rows[index + 1])
    return key === 'ArrowLeft' && this.#outOf(row, this.args.records.parentOf(row.record.id))
  }

  /** The chevron opens and closes the item. The arrows of the keyboard do the same. */
  toggle = (row: Row): void => {
    if (row.expanded) this.#close(row.record.id)
    else this.#open(row.record.id)
  }

  #focusOn(row: Row | undefined): boolean {
    if (!row) return false
    this.active = row.record.id
    return true
  }

  /** Opens the item, or goes to its first child: the `next` row. */
  #into(row: Row, next: Row | undefined): boolean {
    if (row.count === 0) return false
    if (row.expanded) this.active = next?.record.id ?? row.record.id
    else this.#open(row.record.id)
    return true
  }

  /** Closes the item, or goes to its parent. */
  #outOf(row: Row, parent: string | null): boolean {
    if (row.expanded) this.#close(row.record.id)
    else if (parent !== null) this.active = parent
    else return false
    return true
  }

  #open(id: string) {
    const closed = new Set(this.closed)
    closed.delete(id)
    this.closed = closed
  }

  #close(id: string) {
    this.closed = new Set([...this.closed, id])
  }

  <template>
    <ul
      class='inlay-outline'
      role='tree'
      aria-label={{@label}}
      data-read-only={{if @readOnly 'true'}}
      data-test-inlay-outline
      data-state={{if this.rows.length 'ready' 'empty'}}
      ...attributes
      {{attach this.takeTree}}
      {{on 'focusout' this.focusout}}
    >
      {{#each this.rows key='record.id' as |row|}}
        <OutlineItem @outline={{this}} @row={{row}} />
      {{/each}}
    </ul>
  </template>
}

/** One item of the outline. */
const OutlineItem: TOC<{ Args: { outline: Outline; row: Row } }> = <template>
  <li
    class='inlay-outline-item'
    role='treeitem'
    aria-level={{@row.level}}
    aria-setsize={{@row.size}}
    aria-posinset={{@row.position}}
    aria-expanded={{if @row.count (if @row.expanded 'true' 'false')}}
    aria-selected={{if (@outline.isTabStop @row) 'true' 'false'}}
    tabindex={{if (@outline.isTabStop @row) '0' '-1'}}
    data-id={{@row.record.id}}
    data-ring={{@outline.ringOf @row}}
    data-editing={{if (@outline.isEditing @row) 'true'}}
    data-test-inlay-outline-item
    style={{@outline.styleOf @row}}
    {{on 'focus' (fn @outline.focused @row.record.id)}}
    {{on 'keydown' (fn @outline.keydown @row.record.id)}}
  >
    <OutlineMark @outline={{@outline}} @row={{@row}} />
    <OutlineText @outline={{@outline}} @row={{@row}} />
    <OutlineCount @row={{@row}} />
    <OutlinePeople @outline={{@outline}} @row={{@row}} />
  </li>
</template>

/** The mark of an item: a button that opens it, or a dot. */
const OutlineMark: TOC<{ Args: { outline: Outline; row: Row } }> = <template>
  {{#if @row.count}}
    {{#if @outline.args.readOnly}}
      {{! A tree that a person only reads has no buttons. The arrow keys open an item. }}
      <span class='inlay-outline-mark' aria-hidden='true'><Icon
          @icon={{if @row.expanded CHEVRON_DOWN CHEVRON_RIGHT}}
          @size={{14}}
        /></span>
    {{else}}
      <button
        type='button'
        class='inlay-outline-mark'
        tabindex='-1'
        aria-label='{{if @row.expanded "Close" "Open"}} {{@row.title}}'
        data-test-inlay-outline-toggle
        {{on 'click' (fn @outline.toggle @row)}}
      >
        <Icon @icon={{if @row.expanded CHEVRON_DOWN CHEVRON_RIGHT}} @size={{14}} />
      </button>
    {{/if}}
  {{else}}
    <span class='inlay-outline-mark' aria-hidden='true'>
      <svg width='5' height='5' viewBox='0 0 5 5' fill='currentColor'><circle
          cx='2.5'
          cy='2.5'
          r='2.5'
        ></circle></svg>
    </span>
  {{/if}}
</template>

/** The text of an item, or the field that edits it. */
const OutlineText: TOC<{ Args: { outline: Outline; row: Row } }> = <template>
  {{#if (@outline.isEditing @row)}}
    <input
      class='inlay-outline-field'
      aria-label='Text of the item'
      placeholder='New item'
      autocomplete='off'
      value={{@row.title}}
      data-test-inlay-outline-field
      {{attach startEdit}}
      {{on 'input' (fn @outline.type @row.record.id)}}
      {{on 'blur' (fn @outline.leave @row.record.id)}}
    />
  {{else}}
    {{! Enter on the item does the same as the click. }}
    <span
      class='inlay-outline-title'
      data-empty='New item'
      data-test-inlay-outline-title
      {{on 'click' (fn @outline.edit @row.record.id)}}
    >{{@row.title}}</span>
  {{/if}}
</template>

/** The number of the items in a closed item. */
const OutlineCount: TOC<{ Args: { row: Row } }> = <template>
  {{#if @row.count}}
    {{#unless @row.expanded}}
      <span
        class='inlay-outline-count'
        data-count={{@row.count}}
        data-test-inlay-outline-count
      >{{itemsText @row.count}}</span>
    {{/unless}}
  {{/if}}
</template>

/** The people who are on an item. */
const OutlinePeople: TOC<{ Args: { outline: Outline; row: Row } }> = <template>
  {{#if (@outline.ringOf @row)}}
    <span class='inlay-outline-people'>
      {{#each (@outline.peopleOn @row) key='id' as |person|}}
        <span
          class='inlay-outline-person'
          style={{tagStyle person}}
          title={{person.name}}
          data-test-inlay-outline-person
        >{{firstName person}}</span>
      {{/each}}
    </span>
  {{/if}}
</template>
