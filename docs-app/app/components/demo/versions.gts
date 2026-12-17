// The storage demo: one whiteboard, and its versions in `@inlay-ts/storage`. The storage is
// `createStorage` on a `MemoryTarget`, in the page. A server uses the same calls on a
// `PostgresTarget` (ADR 0008). "Save version" saves the whiteboard as a new version. "Restore"
// loads an old version into a new handle, and saves it as the newest version: no version is lost.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import { openDoc } from '@inlay-ts/core'
import { createStorage, MemoryTarget } from '@inlay-ts/storage'
import type { Storage } from '@inlay-ts/storage'
import { createHandle } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import { WhiteboardPane } from './whiteboard.gts'
import { seedWhiteboard } from './whiteboard-nodes.gts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'
import './versions.css'

/** The owner of the demo. A host takes the owner from its auth, never from a document. */
const OWNER = 'demo'
/** The id of the entry of the whiteboard. */
const ID = 'release-ideas'
/** The person of the window. */
const ANA = { id: 'ana', name: 'Ana', color: '#1d4ed8' }
/** The colors of the notes that "Add a note" adds, in turn. A fourth note covers the first. */
const NOTE_COLORS = ['#fde68a', '#a7f3d0', '#fecdd3', '#bae6fd']

interface Row {
  n: number
  detail: string
  newest: boolean
  restore: () => Promise<void>
}

/** A clock that never gives the same time two times, so each version has its own time. */
function steadyClock(): () => number {
  let last = 0
  return () => (last = Math.max(Date.now(), last + 1))
}

/** The number of nodes on the whiteboard of `handle`. */
function countItems(handle: DocHandle): number {
  return openDoc(handle, 'whiteboard')
    .all()
    .filter(record => record['element'] === 'node').length
}

const items = (count: number) => `${count} ${count === 1 ? 'item' : 'items'}`

/** The whiteboard window and its versions panel. */
class VersionsWorkspace extends Component {
  readonly storage: Storage = createStorage(new MemoryTarget(), { clock: steadyClock() })
  /** The document of the window. A restore puts a new handle here. */
  @tracked handle: DocHandle | null = null
  @tracked rows: Row[] = []
  @tracked dirty = false
  @tracked busy = false
  /** The number and the detail of each saved version, by its time. */
  #saved = new Map<number, { n: number; detail: string }>()
  #stop?: () => void
  #added = 0

  constructor(owner: Owner, args: object) {
    super(owner, args)
    registerDestructor(this, () => {
      this.#stop?.()
      this.handle?.destroy()
    })
    void this.#start()
  }

  /** The whiteboard of the window, in a list: a new handle draws a new whiteboard. */
  get handles(): DocHandle[] {
    return this.handle ? [this.handle] : []
  }

  get newest(): number {
    return this.rows[0]?.n ?? 0
  }

  get status(): string {
    if (this.rows.length === 0) return 'Saving…'
    return this.dirty ? 'Not saved' : `Saved: version ${this.newest}`
  }

  async #start(): Promise<void> {
    const handle = await createHandle('yjs')
    if (isDestroying(this)) return handle.destroy()
    seedWhiteboard(handle)
    this.#show(handle)
    await this.#save(`The sample: ${items(countItems(handle))}`)
  }

  /** Shows `handle` in the window, and marks the whiteboard "Not saved" on each change. */
  #show(handle: DocHandle): void {
    this.#stop?.()
    const old = this.handle
    handle.awareness.setLocalStateField('user', ANA)
    this.handle = handle
    this.#stop = openDoc(handle, 'whiteboard').onChange(() => (this.dirty = true))
    old?.destroy()
  }

  /** Saves the whiteboard as the newest version, with `detail`. */
  async #save(detail: string): Promise<void> {
    const handle = this.handle
    if (!handle) return
    this.busy = true
    try {
      await this.storage.save(OWNER, handle, { id: ID, name: 'Release ideas' })
      const versions = await this.storage.versions(OWNER, ID)
      const newest = versions.at(-1)
      if (newest) this.#saved.set(newest.at, { n: this.newest + 1, detail })
      if (isDestroying(this)) return
      this.dirty = false
      this.rows = versions
        .map(({ at }, index) => {
          const saved = this.#saved.get(at) ?? { n: index + 1, detail: '' }
          return {
            ...saved,
            newest: at === newest?.at,
            restore: () => this.#restore(at, saved.n),
          }
        })
        .reverse()
    } finally {
      if (!isDestroying(this)) this.busy = false
    }
  }

  /** Loads the version of time `at` into a new handle, and saves it as the newest version. */
  async #restore(at: number, n: number): Promise<void> {
    const handle = await createHandle('yjs')
    await this.storage.load(OWNER, ID, handle, at)
    if (isDestroying(this)) return handle.destroy()
    this.#show(handle)
    await this.#save(`Restored from version ${n}: ${items(countItems(handle))}`)
  }

  addNote = () => {
    const handle = this.handle
    if (!handle) return
    const index = this.#added++
    openDoc(handle, 'whiteboard').put({
      id: `added-${index + 1}`,
      element: 'node',
      type: 'sticky',
      // In the free part of the January section, below its notes.
      position: { x: 48 + (index % 3) * 172, y: 232 },
      width: 150,
      height: 70,
      data: { text: 'A new note', color: NOTE_COLORS[index % NOTE_COLORS.length]!, author: 'Ana' },
    })
  }

  save = () => {
    const handle = this.handle
    if (!handle || !this.dirty || this.busy) return
    void this.#save(items(countItems(handle)))
  }

  <template>
    <div class='demo-versions'>
      <div class='demo-versions-pane'>
        <h3 class='demo-pane-name'>Ana</h3>
        {{#each this.handles key='@identity' as |handle|}}
          <AppWindow @app='Whiteboard' @handle={{handle}}>
            <WhiteboardPane @handle={{handle}} @label='Whiteboard' />
          </AppWindow>
        {{/each}}
      </div>
      <section class='demo-versions-panel' aria-label='Versions'>
        <header class='demo-versions-head'>
          <h3>Versions</h3>
          <p class='demo-versions-status' data-test-demo-versions-status>{{this.status}}</p>
        </header>
        <div class='demo-versions-actions'>
          <Button @variant='outline' {{on 'click' this.addNote}}>Add a note</Button>
          <Button disabled={{if this.dirty false true}} {{on 'click' this.save}}>
            Save version
          </Button>
        </div>
        <ol class='demo-versions-list'>
          {{#each this.rows key='n' as |row|}}
            <li class='demo-versions-row {{if row.newest "newest"}}'>
              <div class='demo-versions-text'>
                <span class='demo-versions-name' data-test-demo-version-name>Version
                  {{row.n}}</span>
                <span
                  class='demo-versions-detail'
                  data-test-demo-version-detail
                >{{row.detail}}</span>
              </div>
              {{#if row.newest}}
                <span class='demo-versions-newest'>Newest</span>
              {{else}}
                <Button
                  @variant='outline'
                  @size='sm'
                  aria-label='Restore version {{row.n}}'
                  disabled={{this.busy}}
                  {{on 'click' row.restore}}
                >Restore</Button>
              {{/if}}
            </li>
          {{/each}}
        </ol>
      </section>
    </div>
  </template>
}

/** The storage demo, for a guide page and for a frame of the landing page. */
export const VersionsDemo = <template><VersionsWorkspace /></template>
