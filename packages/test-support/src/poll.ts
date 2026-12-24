import { Harness, label, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * `<Inlay::Poll>`: a co-edited poll. `state()` is `empty`, `open` or `closed` for the poll, and
 * `writing`, `asking` or `relabelling` while the person has a form open.
 */
@Harness({ host: testId('inlay-poll') })
export class PollHarness extends InlayHarness {
  /** The question. */
  async question(): Promise<string> {
    return (await this.elementBy(testId('inlay-poll-question')).text()).trim()
  }

  /**
   * Each option with its votes, for example `Tuesday: 1 vote`. While the results are hidden, an
   * item is the name of the option only.
   */
  async tally(): Promise<string[]> {
    const names = await this.elementBy(testId('inlay-poll-option')).texts()
    const votes = await this.elementBy(testId('inlay-poll-votes')).texts()
    return names.map((name, index) =>
      votes[index] === undefined ? name.trim() : `${name.trim()}: ${votes[index].trim()}`,
    )
  }

  /** How many people voted, for example `4 of 6 voted`. */
  async turnout(): Promise<string> {
    return textOf(this.elementBy(testId('inlay-poll-turnout')))
  }

  /** The line that says what the person can do, or null. */
  async help(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-poll-help')))
  }

  /** The line that says who won a closed poll, or null. */
  async result(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-poll-result')))
  }

  /** The line that says who asked, and who can close the poll. */
  async owner(): Promise<string> {
    return textOf(this.elementBy(testId('inlay-poll-owner')))
  }

  /** The initials of the people on the rows, in the order of the options. */
  async faces(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-poll-face')).texts()).map(text => text.trim())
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

  // The form.

  /** The names of the buttons of the poll, in order. */
  async buttons(): Promise<string[]> {
    return (await this.elementBy(role('button')).texts())
      .map(text => text.trim().replace(/\s+/gu, ' '))
      .filter(Boolean)
  }

  /** Clicks the button with the name `name`, for example `Write the poll` or `Edit`. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** The note of the form or of the empty poll: who sees it, or who writes. */
  async note(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-poll-note')))
  }

  /** The problem of the form, or null. */
  async problem(): Promise<string | null> {
    return textOrNull(this.elementBy(role('alert')))
  }

  /** The question in the form. */
  async draftQuestion(): Promise<string> {
    return this.elementBy(label('Question')).inputValue()
  }

  /** Writes the question in the form. */
  async writeQuestion(text: string): Promise<void> {
    await this.elementBy(label('Question')).fill(text)
  }

  /** The text of each option in the form. */
  async draftOptions(): Promise<string[]> {
    const inputs = await this.elementBy(testId('inlay-poll-draft-option')).all()
    return Promise.all(inputs.map(input => input.inputValue()))
  }

  /** Writes option `number` (from 1) in the form. */
  async writeOption(number: number, text: string): Promise<void> {
    await this.elementBy(label(`Option ${number}`)).fill(text)
  }

  /** Removes option `number` (from 1) in the form. */
  async removeOption(number: number): Promise<void> {
    await this.press(`Remove option ${number}`)
  }

  /** Changes a checkbox of the form, by its label. */
  async check(name: string): Promise<void> {
    await this.elementBy(role('checkbox', { name })).click()
  }
}

/** An element that a harness finds. */
type Found = ReturnType<PollHarness['elementBy']>

const textOf = async (element: Found) => (await element.text()).trim().replace(/\s+/gu, ' ')
const textOrNull = async (element: Found) => ((await element.count()) > 0 ? textOf(element) : null)
