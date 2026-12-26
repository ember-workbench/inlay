// The parts of the meeting setup page and of the room, found by role, by label or by the
// `data-test-*` attributes of the components. Not by look: the look of the page can change.
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/** The demo page of the guide: the setup page, and the room below it after "Open the room". */
export const DEMO = 'guide/demos/meeting-setup.md'

/** The address of a story of the stories page, on its own canvas. */
export const story = (name: string) => `stories/?jig-canvas&story=${encodeURIComponent(name)}`

/** The element of the test attribute `data-test-<id>`. */
export const test = (scope: Page | Locator, id: string, value?: string): Locator =>
  scope.locator(value === undefined ? `[data-test-${id}]` : `[data-test-${id}="${value}"]`)

/** The text of an element on one line: each run of white space is one space. */
export async function line(locator: Locator): Promise<string> {
  return (await locator.innerText()).replace(/\s+/gu, ' ').trim()
}

/** The texts of each element, each on one line. */
export async function lines(locator: Locator): Promise<string[]> {
  return (await locator.allInnerTexts()).map(text => text.replace(/\s+/gu, ' ').trim())
}

/** Waits until the texts of `locator`, each on one line, are `expected`. */
export async function expectLines(locator: Locator, expected: string[]): Promise<void> {
  await expect.poll(() => lines(locator)).toEqual(expected)
}

/** Waits until the text of `locator`, on one line, is `expected`. */
export async function expectLine(locator: Locator, expected: string | RegExp): Promise<void> {
  if (typeof expected === 'string') await expect.poll(() => line(locator)).toBe(expected)
  else await expect.poll(() => line(locator)).toMatch(expected)
}

/** The value of the custom property `name` as the browser computes it on `locator`. */
export function computed(locator: Locator, name: string): Promise<string> {
  return locator.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property).trim(),
    name,
  )
}

/** A computed style of `locator`, for example `background-color`. */
export function style(locator: Locator, name: string): Promise<string> {
  return locator.evaluate(
    (element, property) => getComputedStyle(element).getPropertyValue(property),
    name,
  )
}

/** `#rrggbb` as the browser writes a computed colour: `rgb(r, g, b)`. */
export function rgb(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255})`
}

/** The setup page and its parts. */
export class SetupPage {
  readonly root: Locator

  constructor(readonly page: Page) {
    this.root = test(page, 'inlay-meeting-setup')
  }

  /** Opens the demo of the guide and waits for the setup page. */
  async open(): Promise<this> {
    await this.page.goto(DEMO)
    await expect(this.root).toBeVisible()
    return this
  }

  /** A region of the page. The guide adds a link to each heading, so the name starts with it. */
  region(name: string): Locator {
    return this.root.getByRole('region', { name: new RegExp(`^${name}`) })
  }

  get form(): Locator {
    return this.region('This meeting')
  }

  get livery(): Locator {
    return this.region('Look')
  }

  /** Clicks Change, and opens the other choices of the look and the field for hex codes. */
  async openLook(): Promise<void> {
    await this.livery.getByRole('button', { name: 'Change the look' }).click()
    await this.livery.getByRole('button', { name: 'Paste hex codes' }).click()
    await this.livery.getByText('More choices').click()
    await expect(this.field('Corners')).toBeVisible()
  }

  get preview(): Locator {
    return test(this.root, 'inlay-setup-room')
  }

  get interview(): Locator {
    return this.region('Interview')
  }

  /** Searches for a time zone by its city, and chooses the first one. */
  async chooseZone(city: string): Promise<void> {
    // The list has the same label while it is open, so the role finds the field.
    const zone = this.root.getByRole('combobox', { name: 'Time zone', exact: true })
    await zone.fill(city)
    await zone.press('Enter')
    await expect(zone).toHaveValue(new RegExp(city))
  }

  /** The summary of the meeting: in the interview, the last one; at the check step, the only one. */
  get summary(): Locator {
    return test(this.root, 'inlay-setup-summary').last()
  }

  /** The rows of the summary, as `Name Q1 planning`. */
  summaryRows(): Promise<string[]> {
    return lines(test(this.summary, 'inlay-setup-summary-row'))
  }

  mode(name: 'With the agent' | 'By hand'): Locator {
    return this.root
      .getByRole('group', { name: 'How to set up the meeting' })
      .getByRole('button', { name })
  }

  field(label: string): Locator {
    return this.root.getByLabel(label, { exact: true })
  }

  /** Each agenda item of the form, as `title, N min`. */
  async agenda(): Promise<string[]> {
    const rows = test(this.form, 'inlay-setup-item')
    const items: string[] = []
    for (const row of await rows.all())
      items.push(
        `${await line(test(row, 'inlay-setup-item-title'))}, ${await line(test(row, 'inlay-setup-item-minutes'))}`,
      )
    return items
  }

  /** Each document of the form, as `Kind title, linked` or `Kind title, new`. */
  async documents(): Promise<string[]> {
    const rows = test(this.form, 'inlay-setup-document')
    const documents: string[] = []
    for (const row of await rows.all()) {
      const kind = await line(test(row, 'inlay-setup-document-kind'))
      const title = await line(test(row, 'inlay-setup-document-title'))
      documents.push(`${kind} ${title}, ${await line(test(row, 'inlay-setup-document-from'))}`)
    }
    return documents
  }

  /** Types an answer in the box under the interview, and presses Enter to send it. */
  async answer(text: string): Promise<void> {
    const box = this.root.getByRole('textbox', { name: 'Message to the agent' })
    const [first, ...rest] = text.split('\n')
    await box.pressSequentially(first ?? '')
    for (const next of rest) {
      await box.press('Shift+Enter')
      await box.pressSequentially(next)
    }
    await box.press('Enter')
  }

  /** The five colours of the look, in order. */
  tokens(): Promise<string[]> {
    return Promise.all(
      ['accent', 'accentForeground', 'background', 'foreground', 'tile'].map(key =>
        test(this.livery, 'inlay-setup-colour', key).inputValue(),
      ),
    )
  }

  /** The lines of the theme file. The demo of the guide shows it below the setup page. */
  async themeFile(): Promise<string[]> {
    const text = await test(this.page, 'meeting-setup-theme-file').textContent()
    return (text ?? '').split('\n')
  }
}
