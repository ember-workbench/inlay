import { Harness, nth, role, testId, text } from '@harnessed-ts/core'
import type { Selector } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

const PREFIX = '@inlay-ts/test-support:'

/** Text on one line: each run of white space is one space. */
const oneLine = (value: string) => value.replace(/\s+/gu, ' ').trim()

interface Point {
  clientX: number
  clientY: number
}

/**
 * `<Inlay::BoardCard>`: the content of one card of a board. `state()` is `selected` when a
 * different person selects the card (the card then has a ring and a name tag), else `idle`.
 */
@Harness({ host: testId('inlay-board-card') })
export class BoardCardHarness extends InlayHarness {
  /** The title of the card. */
  async title(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-board-card-title')).text())
  }

  /** The second line, under the title, or null. */
  async subtitle(): Promise<string | null> {
    return this.#textOf('inlay-board-card-subtitle')
  }

  /** The text of the status, or null. */
  async status(): Promise<string | null> {
    return this.#textOf('inlay-board-card-status')
  }

  /** The tone of the status (`neutral`, `good` or `attention`), or null with no status. */
  async statusTone(): Promise<string | null> {
    const status = this.elementBy(testId('inlay-board-card-status'))
    return (await status.count()) > 0 ? status.attribute('data-tone') : null
  }

  /** The parts of the progress bar, or null when the card has no bar. */
  async progress(): Promise<{ done: number; total: number } | null> {
    const bar = this.elementBy(testId('inlay-board-card-progress'))
    if ((await bar.count()) === 0) return null
    const [done, total] = await Promise.all([
      bar.attribute('data-done'),
      bar.attribute('data-total'),
    ])
    return { done: Number(done), total: Number(total) }
  }

  async #textOf(id: string): Promise<string | null> {
    const part = this.elementBy(testId(id))
    return (await part.count()) > 0 ? oneLine(await part.text()) : null
  }

  /** The name of each tag chip, in order. */
  async tags(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-board-card-tag')).texts()).map(oneLine)
  }

  /** The name of the assignee (the `title` of the avatar), or null. */
  async assignee(): Promise<string | null> {
    const avatar = this.elementBy(testId('inlay-board-card-assignee'))
    return (await avatar.count()) > 0 ? avatar.attribute('title') : null
  }

  /** The text of the avatar: the initials of the assignee, or null. */
  async initials(): Promise<string | null> {
    const avatar = this.elementBy(testId('inlay-board-card-assignee'))
    return (await avatar.count()) > 0 ? oneLine(await avatar.text()) : null
  }

  /** The text of the due date, or null. */
  async due(): Promise<string | null> {
    return this.#textOf('inlay-board-card-due')
  }

  /** The text of the name tag of the people who select the card, or null. */
  async ringLabel(): Promise<string | null> {
    return this.#textOf('inlay-board-card-ring')
  }

  /** The colour of the ring (`data-ring`), or null when the card has no ring. */
  async ring(): Promise<string | null> {
    return this.self.attribute('data-ring')
  }

  /** True when the card is dim: it does not match the find text. */
  async isDim(): Promise<boolean> {
    return (await this.self.attribute('data-dim')) === 'true'
  }
}

/**
 * `<Inlay::BoardLaneHeader>`: the content of the title of a lane of a board. It shows the name
 * of the lane, the number of its cards and, with `@onAdd`, the add button.
 */
@Harness({ host: testId('inlay-board-lane-header') })
export class BoardLaneHeaderHarness extends InlayHarness {
  /** The name of the lane. */
  async label(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-board-lane-name')).text())
  }

  /** The number of cards that the title shows. */
  async cardCount(): Promise<number> {
    return Number(oneLine(await this.elementBy(testId('inlay-board-lane-count')).text()))
  }

  /** The text under the name, or null. */
  async description(): Promise<string | null> {
    const text = this.elementBy(testId('inlay-board-lane-description'))
    return (await text.count()) > 0 ? oneLine(await text.text()) : null
  }

  /** The address of the icon, or null. */
  async icon(): Promise<string | null> {
    const icon = this.elementBy(testId('inlay-board-lane-icon'))
    return (await icon.count()) > 0 ? icon.attribute('src') : null
  }

  /** True when the title has the add button. */
  async canAdd(): Promise<boolean> {
    return (await this.elementBy(role('button')).count()) > 0
  }

  /** Clicks the add button. */
  async add(): Promise<void> {
    await this.elementBy(role('button')).click()
  }
}

/**
 * One lane of a Lattice board (`<LatticeBoard>` of `@ember-lattice/ember`) on Inlay cards. Use
 * `BoardLaneHarness.at(env, role('listbox', { name: 'To do' }))` for the lane `To do`.
 */
@Harness({ host: role('listbox') })
export class BoardLaneHarness extends InlayHarness {
  /**
   * The title of each card of the lane, in order. A card with no `<Inlay::BoardCard>` gives its
   * text.
   */
  async cards(): Promise<string[]> {
    const titles = this.elementBy(testId('inlay-board-card-title'))
    if ((await titles.count()) > 0) return (await titles.texts()).map(oneLine)
    return (await this.elementBy(role('option')).texts()).map(oneLine)
  }

  /**
   * The harness of the card with `title` in this lane. The title of the card is exactly `title`:
   * `Card 1` does not find `Card 12`. With two cards of one title, the first one. The harness is
   * of the card at that place in the lane, so get it again after a move of a card.
   */
  async card(title: string): Promise<BoardCardHarness> {
    return BoardCardHarness.at(this._env, testId('inlay-board-card'), [
      ...this._scope,
      await this.#option(title),
    ])
  }

  /**
   * Clicks the card with `title`: the card gets the focus. The title of the card is exactly
   * `title`.
   */
  async select(title: string): Promise<void> {
    await this.elementBy(await this.#option(title)).click()
  }

  /** The option of the first card whose title is exactly `title`, on one line. */
  async #option(title: string): Promise<Selector> {
    const index = (await this.cards()).indexOf(oneLine(title))
    if (index === -1) throw new Error(`${PREFIX} the lane has no card "${title}".`)
    return nth(role('option'), index)
  }

  /**
   * Presses `key` on the card with `title`. Space (`' '`) picks up the card, an arrow moves it,
   * and Space or Enter puts it down: a move with the keyboard. The title of the card is exactly
   * `title`.
   */
  async press(title: string, key: string): Promise<void> {
    await this.elementBy(await this.#option(title)).press(key)
  }

  /**
   * Waits until the card with `title` shows. The lane renders its cards after it measures its
   * height, and the Ember test waiters do not wait for that measure.
   */
  async waitForCard(title: string, timeout?: number): Promise<void> {
    await this.elementBy(text(title)).waitFor('visible', { timeout })
  }
}

/**
 * A Lattice board with the Inlay look (`<LatticeBoard @dropPlace='gap'>` and the styles of
 * `@inlay-ts/ember/board.css`). Use `BoardHarness.at(env, role('region', { name }))` for one
 * board. `state()` is the phase of a pointer drag: `idle`, `dragging` or `dropping`.
 *
 * The reads of the lanes and the drag actions use the DOM, so they need a driver that runs in
 * the page (`@harnessed-ts/ember`, `@harnessed-ts/dom`).
 */
@Harness({ host: role('region') })
export class BoardHarness extends InlayHarness {
  /** The phase of a pointer drag: `idle`, `dragging` or `dropping`. */
  override async state(): Promise<string> {
    return (await this.self.attribute('data-drag-phase')) ?? 'idle'
  }

  /** How a drag shows the drop place: `gap` or `line`. */
  async dropPlace(): Promise<string> {
    return (await this.self.attribute('data-drop-place')) ?? 'line'
  }

  /** The harness of the lane with the name `name`. */
  lane(name: string): BoardLaneHarness {
    return BoardLaneHarness.at(this._env, role('listbox', { name }), this._scope)
  }

  /** The name of each lane, in order. */
  async lanes(): Promise<string[]> {
    return this.#lanes().map(lane => this.#laneName(lane))
  }

  /**
   * The harness of the title of the lane `name`: the `<Inlay::BoardLaneHeader>` that shows exactly
   * that name.
   */
  async header(name: string): Promise<BoardLaneHeaderHarness> {
    const headers = this.childHarness(BoardLaneHeaderHarness)
    const index = (await headers.map(header => header.label())).indexOf(oneLine(name))
    if (index === -1)
      throw new Error(`${PREFIX} the board has no <Inlay::BoardLaneHeader> "${name}".`)
    return headers.nth(index)
  }

  /** The number that the title of the lane `name` shows. */
  async cardCount(name: string): Promise<number> {
    return (await this.header(name)).cardCount()
  }

  /** Clicks the add button of the lane `name`. */
  async add(name: string): Promise<void> {
    await (await this.header(name)).add()
  }

  /** The name of the lane that holds the drop place of a drag (`data-drop-target`), or null. */
  async dropTarget(): Promise<string | null> {
    const lane = this.#lanes().find(el => el.hasAttribute('data-drop-target'))
    return lane === undefined ? null : this.#laneName(lane)
  }

  /**
   * The slot of the gap: the name of its lane, and the index that a drop gives. Null when no
   * slot shows.
   */
  async slot(): Promise<{ lane: string; index: number } | null> {
    const lane = this.#lanes().find(el => el.querySelector(':scope > .lt-board-drop-slot'))
    const slot = lane?.querySelector(':scope > .lt-board-drop-slot')
    if (lane === undefined || !slot) return null
    const top = slot.getBoundingClientRect().top
    const above = this.#options(lane).filter(option => {
      if (option.querySelector('[data-drag-source]')) return false
      const box = option.getBoundingClientRect()
      const ratio = option.offsetHeight === 0 ? 1 : box.height / option.offsetHeight
      return box.top + shiftOf(option) * ratio < top - 1
    })
    return { lane: this.#laneName(lane), index: above.length }
  }

  /** The px that the gap moves the card with `title` from its place. A lower card is positive. */
  async shift(title: string): Promise<number> {
    return shiftOf(this.#option(title))
  }

  /** The title of the card that a pointer drag moves (it is out of its lane), or null. */
  async dragSource(): Promise<string | null> {
    const source = this.#board().querySelector('.lt-board-card[data-drag-source]')
    return source === null ? null : titleOf(source)
  }

  /** The title of the card that was dropped a short time ago (`data-landed`), or null. */
  async landed(): Promise<string | null> {
    const card = this.#board().querySelector('.lt-board-card[data-landed]')
    return card === null ? null : titleOf(card)
  }

  /**
   * The preview of the drag: `lifted` while it follows the pointer, `dropping` in the put-down,
   * or null with no drag.
   */
  async preview(): Promise<'lifted' | 'dropping' | null> {
    const preview = this.#preview()
    if (preview === null) return null
    return preview.hasAttribute('data-dropping') ? 'dropping' : 'lifted'
  }

  /** The title of the card in the preview, or null. */
  async previewTitle(): Promise<string | null> {
    const preview = this.#preview()
    return preview === null ? null : titleOf(preview)
  }

  /** The tilt of the preview (`--lt-board-drag-tilt`, from -1 to 1), or null. */
  async tilt(): Promise<number | null> {
    const preview = this.#preview()
    return preview === null
      ? null
      : Number(preview.style.getPropertyValue('--lt-board-drag-tilt') || 0)
  }

  /** Starts a pointer drag of the card with `title`: a press at its center, then a small move. */
  async startDrag(title: string): Promise<void> {
    const option = this.#option(title)
    const at = center(option.querySelector('.lt-board-card') ?? option)
    this.#drag = { title, at }
    await this.#pointer(option, 'pointerdown', at)
    await this.#pointer(document.documentElement, 'pointermove', {
      ...at,
      clientY: at.clientY + 6,
    })
  }

  /**
   * Moves the pointer of the drag to the place `index` of the lane `name` (the index after the
   * move). It does not drop the card.
   */
  async moveDrag(name: string, index: number): Promise<void> {
    const drag = this.#drag
    if (drag === undefined) throw new Error(`${PREFIX} no drag started.`)
    drag.at = this.#dropPoint(this.#option(drag.title), this.#lane(name), index)
    await this.#pointer(document.documentElement, 'pointermove', drag.at)
  }

  /** Releases the pointer of the drag where it is: the card drops. */
  async endDrag(): Promise<void> {
    const drag = this.#drag
    if (drag === undefined) throw new Error(`${PREFIX} no drag started.`)
    this.#drag = undefined
    await this.#pointer(document.documentElement, 'pointerup', drag.at)
  }

  /** Drags the card with `title` to the place `index` of the lane `name`, and drops it. */
  async drag(title: string, name: string, index: number): Promise<void> {
    await this.startDrag(title)
    await this.moveDrag(name, index)
    await this.endDrag()
  }

  #drag: { title: string; at: Point } | undefined

  /** A point that drops at `index`: in the top part of the card that is at that place now. */
  #dropPoint(source: HTMLElement, lane: HTMLElement, index: number): Point {
    const same = source.closest('.lt-board-lane') === lane
    const from = Number(source.dataset['index'])
    const before = same && from <= index ? index + 1 : index
    const options = this.#options(lane).filter(option => option !== source)
    const next = options.find(option => Number(option.dataset['index']) === before)
    if (next) {
      const box = next.getBoundingClientRect()
      return { clientX: box.left + box.width / 2, clientY: box.top + Math.min(2, box.height / 4) }
    }
    const prev = options.find(option => Number(option.dataset['index']) === before - 1)
    if (prev) {
      const box = prev.getBoundingClientRect()
      return { clientX: box.left + box.width / 2, clientY: box.bottom - 1 }
    }
    const list = lane.querySelector('.lt-list-root')
    if (options.length === 0 && index === 0 && list) {
      const box = list.getBoundingClientRect()
      return { clientX: box.left + box.width / 2, clientY: box.top + 4 }
    }
    throw new Error(`${PREFIX} the place ${index} of the lane is not rendered.`)
  }

  async #pointer(target: Element, type: string, at: Point): Promise<void> {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        button: 0,
        bubbles: true,
        cancelable: true,
        composed: true,
        ...at,
      }),
    )
    await this.self.waitFor('visible')
  }

  #board(): HTMLElement {
    if (globalThis.document === undefined)
      throw new Error(`${PREFIX} this read needs a driver that runs in the page.`)
    const host = [...this._scope].reverse().find(selector => selector.type === 'role')
    const name = host?.type === 'role' ? host.options?.name : undefined
    const boards = [...document.querySelectorAll<HTMLElement>('.lt-board[role="region"]')].filter(
      board => {
        const label = board.getAttribute('aria-label') ?? ''
        if (name === undefined) return true
        return name instanceof RegExp ? name.test(label) : label === name
      },
    )
    if (boards.length !== 1)
      throw new Error(`${PREFIX} expected 1 board with the name "${String(name)}".`)
    return boards[0]!
  }

  #preview(): HTMLElement | null {
    return this.#board().querySelector<HTMLElement>(':scope > .lt-board-drag-preview')
  }

  #lanes(): HTMLElement[] {
    return [...this.#board().querySelectorAll<HTMLElement>('.lt-board-lane')]
  }

  #laneName(lane: HTMLElement): string {
    return lane.querySelector('.lt-list')?.getAttribute('aria-label') ?? ''
  }

  #lane(name: string): HTMLElement {
    const lane = this.#lanes().find(el => this.#laneName(el) === name)
    if (lane === undefined) throw new Error(`${PREFIX} the board has no lane "${name}".`)
    return lane
  }

  #options(lane: HTMLElement): HTMLElement[] {
    return [...lane.querySelectorAll<HTMLElement>('.lt-list-item')].sort(
      (a, b) => Number(a.dataset['index']) - Number(b.dataset['index']),
    )
  }

  #option(title: string): HTMLElement {
    const option = [...this.#board().querySelectorAll<HTMLElement>('.lt-list-item')].find(
      el => titleOf(el) === title,
    )
    if (option === undefined) throw new Error(`${PREFIX} the card "${title}" is not rendered.`)
    return option
  }
}

/** The title of the card in an element: the title of `<Inlay::BoardCard>`, or the text. */
function titleOf(element: Element): string {
  const title = element.querySelector('[data-test-inlay-board-card-title]') ?? element
  return oneLine(title.textContent ?? '')
}

/** The px of the inline `translateY` that Lattice sets on the card of an option. */
function shiftOf(option: HTMLElement): number {
  const transform = option.querySelector<HTMLElement>('.lt-board-card')?.style.transform ?? ''
  return Number(/translateY\((-?[\d.]+)px\)/u.exec(transform)?.[1] ?? 0)
}

function center(element: Element): Point {
  const box = element.getBoundingClientRect()
  return { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }
}
