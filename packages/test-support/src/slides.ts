import { Harness, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * `<Inlay::Slides>`: a deck of slides with follow mode. `state()` is `idle` or `following`. Each
 * method that takes a title finds the slide with that title.
 */
@Harness({ host: testId('inlay-slides') })
export class SlidesHarness extends InlayHarness {
  /** The titles of the slides, in order. */
  async titles(): Promise<string[]> {
    const count = await this.#slides().count()
    return Promise.all(
      Array.from({ length: count }, (_, index) => this.#titleOf(this.#slides().nth(index))),
    )
  }

  /** The title of the slide that the deck shows. */
  async current(): Promise<string | null> {
    const [first] = await this.#slides().filter(
      async slide => (await slide.attribute('aria-current')) === 'true',
    )
    return first ? this.#titleOf(first) : null
  }

  /** The text of the body of the slide that the deck shows (the block of the app), on one line. */
  async body(): Promise<string> {
    return (await this.elementBy(testId('inlay-slides-body')).text()).replace(/\s+/g, ' ').trim()
  }

  /** Shows the slide `title`. */
  async choose(title: string): Promise<void> {
    await (await this.#slide(title)).click()
  }

  /** Presses `key` (for example `Alt+ArrowUp`) on the slide `title`. */
  async press(title: string, key: string): Promise<void> {
    await (await this.#slide(title)).press(key)
  }

  /**
   * Chooses the action `action` (`Duplicate`, `Move up`, `Move down` or `Delete`) in the menu of
   * the slide `title`.
   */
  async act(title: string, action: string): Promise<void> {
    await this.openMenu(title)
    await this.elementBy(role('menuitem', { name: new RegExp(`^${action}`) })).click()
  }

  /** Opens the menu of the slide `title`. */
  async openMenu(title: string): Promise<void> {
    await this.elementBy(testId('inlay-slides-menu'))
      .nth(await this.#index(title))
      .click()
  }

  /** The actions of the open menu that a person can choose, in order. */
  async actions(): Promise<string[]> {
    const items = await this.elementBy(role('menuitem')).filter(
      async item => (await item.attribute('aria-disabled')) !== 'true',
    )
    return Promise.all(
      items.map(async item =>
        (await item.text())
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/ Alt .$/, ''),
      ),
    )
  }

  /** True when the slides have a menu: a person can move, copy and delete them. */
  async editable(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-slides-menu')).count()) > 0
  }

  /** False for the stage form of the deck (`@presenter`), which has no list of slides. */
  async hasList(): Promise<boolean> {
    return (await this.elementBy(role('list')).count()) > 0
  }

  /** The place of the shown slide in the deck, as `{ slide: 2, of: 3 }`. */
  async place(): Promise<{ slide: number; of: number }> {
    const body = this.elementBy(testId('inlay-slides-body'))
    return {
      slide: Number(await body.attribute('data-slide')),
      of: Number(await body.attribute('data-slides')),
    }
  }

  /** The names of the people that the user can follow. */
  async people(): Promise<string[]> {
    return this.elementBy(testId('inlay-slides-person')).texts()
  }

  /** Follows the person `name`. */
  async follow(name: string): Promise<void> {
    const index = (await this.people()).indexOf(name)
    if (index === -1) throw new Error(`The deck has nobody named "${name}" to follow.`)
    await this.elementBy(testId('inlay-slides-follow')).nth(index).click()
  }

  /** Stops follow. */
  async unfollow(): Promise<void> {
    await this.elementBy(testId('inlay-slides-unfollow')).click()
  }

  /** The status of follow, for example `Following Ben`. Empty when idle. */
  async status(): Promise<string> {
    return (await this.elementBy(testId('inlay-slides-status')).text()).trim()
  }

  #slides() {
    return this.elementBy(testId('inlay-slides-slide'))
  }

  async #slide(title: string) {
    return this.#slides().nth(await this.#index(title))
  }

  async #index(title: string): Promise<number> {
    const index = (await this.titles()).indexOf(title)
    if (index === -1) throw new Error(`The deck has no slide "${title}".`)
    return index
  }

  /** The title of a slide of the list. A list with pictures has the title in the attribute only. */
  async #titleOf(slide: { attribute(name: string): Promise<string | null> }): Promise<string> {
    return (await slide.attribute('data-title')) ?? ''
  }
}
