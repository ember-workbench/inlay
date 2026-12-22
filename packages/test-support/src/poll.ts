import { Harness, label, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** `<Inlay::Poll>`: a co-edited poll. `state()` is `open` or `closed`. */
@Harness({ host: testId('inlay-poll') })
export class PollHarness extends InlayHarness {
  /** The question. */
  async question(): Promise<string> {
    return (await this.elementBy(testId('inlay-poll-question')).text()).trim()
  }

  /** Each option with its votes, for example `Tuesday: 1 vote`. */
  async tally(): Promise<string[]> {
    const names = await this.elementBy(testId('inlay-poll-option')).texts()
    const votes = await this.elementBy(testId('inlay-poll-votes')).texts()
    return names.map((name, index) => `${name.trim()}: ${votes[index]?.trim() ?? ''}`)
  }

  /** The label of the option of the vote of the local user, or null. */
  async vote(): Promise<string | null> {
    const checked = await this.elementBy(role('radio')).map(radio =>
      radio.attribute('aria-checked'),
    )
    const names = await this.elementBy(testId('inlay-poll-option')).texts()
    const index = checked.indexOf('true')
    return index === -1 ? null : (names[index]?.trim() ?? null)
  }

  /** Votes for the option with the label `option`. */
  async choose(option: string): Promise<void> {
    await this.elementBy(label(option)).click()
  }

  /** True when the local user can vote. */
  async canVote(): Promise<boolean> {
    return this.elementBy(role('radio')).first().isEnabled()
  }

  /** True when the poll has the button that closes it or opens it again. */
  async canToggle(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-poll-toggle')).count()) > 0
  }

  /** Closes the poll, or opens it again. */
  async toggle(): Promise<void> {
    await this.elementBy(testId('inlay-poll-toggle')).click()
  }
}
