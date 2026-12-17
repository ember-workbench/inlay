import { Harness, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'
import { elementOf } from './paint'

/** A field of the form of the booking page. */
export type BookingField = 'name' | 'email' | 'note'

/** The look of the booking page that a host can change: from the colours that the browser computes. */
export interface BookingLook {
  /** The background colour of the book button. */
  accent: string
  /** The corner radius of the book button. */
  radius: string
  /** The font family of the page. */
  font: string
}

/** Text on one line: each run of white space (the narrow space of a time too) is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/**
 * `<Inlay::BookingPage>`: the public page of a booking page. `state()` is `loading`,
 * `unavailable`, `empty`, `choosing`, `submitting`, `taken`, `limited`, `failed` or `booked`.
 * Each method that takes a label finds the day or the time with that label.
 */
@Harness({ host: testId('inlay-booking-page') })
export class BookingPageHarness extends InlayHarness {
  /** The title of the page. */
  async title(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-booking-title')).text())
  }

  /** The line that says the zone of the times. */
  async zone(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-booking-zone')).text())
  }

  /** The labels of the days that have open times. */
  async days(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-booking-day')).texts()).map(oneLine)
  }

  /** The label of the chosen day, or null. */
  async day(): Promise<string | null> {
    return this.#checked(testId('inlay-booking-day-radio'), testId('inlay-booking-day'))
  }

  /** Chooses the day `label`. */
  async chooseDay(label: string): Promise<void> {
    await (await this.#nth(testId('inlay-booking-day-radio'), await this.days(), label)).click()
  }

  /** The labels of the open times of the chosen day. */
  async times(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-booking-time')).texts()).map(oneLine)
  }

  /** The label of the chosen time, or null. */
  async time(): Promise<string | null> {
    return this.#checked(testId('inlay-booking-time-radio'), testId('inlay-booking-time'))
  }

  /** Chooses the time `label`. */
  async chooseTime(label: string): Promise<void> {
    await (await this.#time(label)).click()
  }

  /** Presses `key` (for example `ArrowDown`) on the time `label`. */
  async pressOnTime(label: string, key: string): Promise<void> {
    await (await this.#time(label)).press(key)
  }

  /** The label of the time that has the focus, or null. */
  async focusedTime(): Promise<string | null> {
    const labels = await this.times()
    const radios = await this.elementBy(testId('inlay-booking-time-radio')).all()
    for (const [index, radio] of radios.entries())
      if ((await elementOf(radio)) === document.activeElement) return labels[index] ?? null
    return null
  }

  /** True when the page shows the switch to the zone of the page. */
  async hasZoneSwitch(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-booking-zone-switch')).count()) > 0
  }

  /** Shows the times in the zone of the page, or in the zone of the visitor again. */
  async switchZone(): Promise<void> {
    await this.elementBy(testId('inlay-booking-zone-switch')).click()
  }

  /** Types `value` in the field. */
  async fill(field: BookingField, value: string): Promise<void> {
    await this.elementBy(testId(`inlay-booking-${field}`)).fill(value)
  }

  /** Sends the form. */
  async submit(): Promise<void> {
    await this.elementBy(testId('inlay-booking-submit')).click()
  }

  /** True when the book button accepts a click. */
  async canSubmit(): Promise<boolean> {
    return this.elementBy(testId('inlay-booking-submit')).isEnabled()
  }

  /** The fields that are marked not valid. */
  async invalidFields(): Promise<BookingField[]> {
    const fields: BookingField[] = []
    for (const field of ['name', 'email', 'note'] as const)
      if (
        (await this.elementBy(testId(`inlay-booking-${field}`)).attribute('aria-invalid')) ===
        'true'
      )
        fields.push(field)
    return fields
  }

  /** The text of each problem of the form. */
  async problems(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-booking-problem')).texts()).map(oneLine)
  }

  /** The name of the field that has the focus, or null. */
  async focusedField(): Promise<BookingField | null> {
    for (const field of ['name', 'email', 'note'] as const) {
      const input = this.elementBy(testId(`inlay-booking-${field}`))
      if ((await input.count()) > 0 && (await elementOf(input)) === document.activeElement)
        return field
    }
    return null
  }

  /** The text of the message of the page (no slots, slot taken, too many requests), or null. */
  async message(): Promise<string | null> {
    const message = this.elementBy(testId('inlay-booking-message'))
    return (await message.count()) === 0 ? null : oneLine(await message.text())
  }

  /** The labels of the other open times that the page offers after a slot was taken. */
  async offered(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-booking-offered')).texts()).map(oneLine)
  }

  /** Chooses the offered time `label`. */
  async chooseOffered(label: string): Promise<void> {
    await (await this.#nth(testId('inlay-booking-offered'), await this.offered(), label)).click()
  }

  /** The text of the confirmation. */
  async confirmation(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-booking-confirmation')).text())
  }

  /** The address of the meeting link of the confirmation, or null. */
  async meetingLink(): Promise<string | null> {
    const link = this.elementBy(testId('inlay-booking-meeting'))
    return (await link.count()) === 0 ? null : link.attribute('href')
  }

  /** True when the heading of the confirmation has the focus. */
  async confirmationHasFocus(): Promise<boolean> {
    const heading = this.elementBy(testId('inlay-booking-confirmation-title'))
    return (await heading.count()) > 0 && (await elementOf(heading)) === document.activeElement
  }

  /** Tries to load the page again. */
  async retry(): Promise<void> {
    await this.elementBy(testId('inlay-booking-retry')).click()
  }

  /** The colours, the radius and the font that the browser computes. */
  async look(): Promise<BookingLook> {
    const button = getComputedStyle(await elementOf(this.elementBy(testId('inlay-booking-submit'))))
    const host = getComputedStyle(await elementOf(this.self))
    return {
      accent: button.backgroundColor,
      radius: button.borderTopLeftRadius,
      font: host.fontFamily,
    }
  }

  async #checked(radio: ReturnType<typeof testId>, label: ReturnType<typeof testId>) {
    const checked = await this.elementBy(radio).map(item => item.attribute('aria-checked'))
    const labels = (await this.elementBy(label).texts()).map(oneLine)
    const index = checked.indexOf('true')
    return index === -1 ? null : (labels[index] ?? null)
  }

  async #nth(selector: ReturnType<typeof testId>, labels: string[], label: string) {
    const index = labels.indexOf(label)
    if (index === -1) throw new Error(`The booking page has no "${label}": ${labels.join(', ')}`)
    return this.elementBy(selector).nth(index)
  }

  async #time(label: string): Promise<Query> {
    return this.#nth(testId('inlay-booking-time-radio'), await this.times(), label)
  }
}
