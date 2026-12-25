import Component from '@glimmer/component'
import { cached, tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Badge } from '@ember-joinery/ember'
import { setSelection } from '@inlay-ts/core'
import type { DocRecord, PresenceAwareness, Records } from '@inlay-ts/core'
import PresenceRing from './presence-ring.gts'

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
     * True: the keys do not move an item, and the tree has `data-read-only`. The arrows still
     * move the focus, and open and close an item, so a person with a screen reader reads the
     * tree. ARIA does not allow `aria-readonly` on a tree.
     */
    readOnly?: boolean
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

const titleOf = (record: DocRecord) =>
  typeof record['title'] === 'string' && record['title'] !== '' ? record['title'] : record.id

/**
 * A co-edited outline (FR-3, NFR-3): a tree of records with the `tree` and `treeitem` roles.
 *
 * - ArrowUp and ArrowDown move the focus. ArrowRight opens an item, ArrowLeft closes it.
 * - Tab makes the item a child of the item above it. Shift+Tab moves it after its parent.
 * - Alt+ArrowUp and Alt+ArrowDown move the item before or after its sibling.
 *
 * A closed item shows the number of its children. The tree reads the records with the read rule
 * of `Records`, so each record shows one time, with no loop.
 */
export default class Outline extends Component<OutlineSignature> {
  /** Changes at each change of the records, so the getters read them again. */
  @tracked private changes = 0
  /** The ids of the closed items. This is local state: it is not in the document. */
  @tracked private closed = new Set<string>()
  /** The id of the item with the tab stop. */
  @tracked private active: string | null = null
  /** True while the awareness has the selection of this outline. */
  #selects = false
  /** True after the focus left the tree, until an item has the focus again. */
  #left = false

  constructor(owner: Owner, args: OutlineSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.records.onChange(() => this.changes++),
    )
    const { awareness } = args
    // The awareness can live longer than the outline.
    if (awareness)
      registerDestructor(this, () => {
        if (this.#selects) setSelection(awareness, null)
      })
  }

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

  indent = (row: Row) => htmlSafe(`padding-inline-start: ${(row.level - 1) * 1.5 + 0.5}rem`)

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
    const handled = this.#key(id, event)
    if (!handled) return
    event.preventDefault()
    // A move or a new focus changes the DOM: focus the item again after the render, which
    // runs in a microtask before this task.
    setTimeout(() => {
      const target = this.active ?? id
      tree?.querySelector<HTMLElement>(`[data-id="${CSS.escape(target)}"]`)?.focus()
    }, 0)
  }

  /** Runs the key of `event` on the item `id`. True when the outline used the key. */
  #key(id: string, event: KeyboardEvent): boolean {
    const records = this.args.records
    const rows = this.rows
    const index = rows.findIndex(row => row.record.id === id)
    const row = rows[index]
    if (!row) return false
    const parent = records.parentOf(id)
    const siblings = records.children(parent)
    const at = siblings.findIndex(record => record.id === id)
    const { key, altKey, shiftKey } = event
    if (key === 'Tab' || (altKey && (key === 'ArrowUp' || key === 'ArrowDown'))) {
      if (this.args.readOnly) return false
      const [above, below] = [siblings[at - 1], siblings[at + 1]]
      if (key === 'Tab') return shiftKey ? this.#outdent(id, parent) : this.#indent(id, above)
      const place = key === 'ArrowUp' ? above && { before: above.id } : below && { after: below.id }
      if (place) records.move(id, place, this.args.origin)
      return place !== undefined
    }
    if (key === 'ArrowUp') return this.#focusOn(rows[index - 1])
    if (key === 'ArrowDown') return this.#focusOn(rows[index + 1])
    if (key === 'ArrowRight') return this.#into(row, rows[index + 1])
    return key === 'ArrowLeft' && this.#outOf(row, parent)
  }

  /** Makes the item the last child of the item `above` it. */
  #indent(id: string, above: DocRecord | undefined): boolean {
    if (!above) return false
    this.args.records.move(id, { parent: above.id }, this.args.origin)
    this.#open(above.id)
    return true
  }

  /** Moves the item after its `parent`. */
  #outdent(id: string, parent: string | null): boolean {
    if (parent === null) return false
    this.args.records.move(id, { after: parent }, this.args.origin)
    return true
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
      role='tree'
      aria-label={{@label}}
      data-read-only={{if @readOnly 'true'}}
      data-test-inlay-outline
      data-state={{if this.rows.length 'ready' 'empty'}}
      style='list-style: none; margin: 0; padding: 0'
      ...attributes
      {{on 'focusout' this.focusout}}
    >
      {{#each this.rows key='record.id' as |row|}}
        <li
          role='treeitem'
          aria-level={{row.level}}
          aria-setsize={{row.size}}
          aria-posinset={{row.position}}
          aria-expanded={{if row.count (if row.expanded 'true' 'false')}}
          aria-selected={{if (this.isTabStop row) 'true' 'false'}}
          tabindex={{if (this.isTabStop row) '0' '-1'}}
          data-id={{row.record.id}}
          data-test-inlay-outline-item
          style={{this.indent row}}
          {{on 'focus' (fn this.focused row.record.id)}}
          {{on 'keydown' (fn this.keydown row.record.id)}}
        >
          {{#if @awareness}}
            <PresenceRing @awareness={{@awareness}} @target={{row.record.id}} @kind='outline'>
              <span data-test-inlay-outline-title>{{row.title}}</span>
              {{#if row.count}}
                {{#unless row.expanded}}
                  <Badge @variant='secondary' data-test-inlay-outline-count>{{row.count}}</Badge>
                {{/unless}}
              {{/if}}
            </PresenceRing>
          {{else}}
            <span data-test-inlay-outline-title>{{row.title}}</span>
            {{#if row.count}}
              {{#unless row.expanded}}
                <Badge @variant='secondary' data-test-inlay-outline-count>{{row.count}}</Badge>
              {{/unless}}
            {{/if}}
          {{/if}}
        </li>
      {{/each}}
    </ul>
  </template>
}
