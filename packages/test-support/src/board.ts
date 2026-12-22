import { Harness, role, text } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * One lane of a Lattice board (`<LatticeBoard>` of `@ember-lattice/ember`) on Inlay cards. Use
 * `BoardLaneHarness.at(env, role('listbox', { name: 'To do' }))` for the lane `To do`.
 */
@Harness({ host: role('listbox') })
export class BoardLaneHarness extends InlayHarness {
  /** The text of each card of the lane, in order. */
  async cards(): Promise<string[]> {
    return (await this.elementBy(role('option')).texts()).map(card => card.trim())
  }

  /** Clicks the card with the accessible name `title`: the card gets the focus. */
  async select(title: string): Promise<void> {
    await this.elementBy(role('option', { name: title })).click()
  }

  /**
   * Presses `key` on the card with the accessible name `title`. Space picks up the card, an
   * arrow moves it, and Space or Enter puts it down: a move with the keyboard.
   */
  async press(title: string, key: string): Promise<void> {
    await this.elementBy(role('option', { name: title })).press(key)
  }

  /**
   * Waits until the card with `title` shows. The lane renders its cards after it measures its
   * height, and the Ember test waiters do not wait for that measure.
   */
  async waitForCard(title: string, timeout?: number): Promise<void> {
    await this.elementBy(text(title)).waitFor('visible', { timeout })
  }
}
