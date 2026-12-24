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
    return this.#slides().texts()
  }

  /** The title of the slide that the deck shows. */
  async current(): Promise<string | null> {
    const [first] = await this.#slides().filter(
      async slide => (await slide.attribute('aria-current')) === 'true',
    )
    return first ? (await first.text()).trim() : null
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
    const index = (await this.titles()).indexOf(title)
    if (index === -1) throw new Error(`The deck has no slide "${title}".`)
    return this.#slides().nth(index)
  }
}
