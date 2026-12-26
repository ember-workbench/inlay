import { Harness, role, testId, text } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * A co-edited rich text field of a demo page of the guide: a Tiptap editor on a field of a
 * Dovetail document, with the carets of the other people. `state()` is `loading` or `ready`.
 */
@Harness({ host: testId('demo-rich-text') })
export class RichTextHarness extends InlayHarness {
  /**
   * The text of the editor, on one line. The name on the caret of each other person is a part of
   * the text, so compare with `contain`.
   */
  async content(): Promise<string> {
    return (await this.#editor().text()).replace(/\s+/g, ' ').trim()
  }

  /** Types `value` in the editor, in place of its text. */
  async fill(value: string): Promise<void> {
    await this.#editor().fill(value)
  }

  /** Clicks in the editor: it gets the focus and a caret, which goes to the other people. */
  async click(): Promise<void> {
    await this.#editor().click()
  }

  /** Presses `key` in the editor, for example `Control+a` to select all the text. */
  async press(key: string): Promise<void> {
    await this.#editor().press(key)
  }

  /** True when the editor shows the caret of the person `name`. */
  async hasCaret(name: string): Promise<boolean> {
    return (await this.#editor().count()) > 0 && (await this.elementBy(text(name)).count()) > 0
  }

  /** The words that have the mark of a comment. */
  async marks(): Promise<string[]> {
    return this.elementBy(testId('doc-mark')).texts()
  }

  #editor() {
    return this.elementBy(role('textbox'))
  }
}

/**
 * The formatting toolbar of a rich text field: a button for each format, with `aria-pressed`
 * when the selection has the format.
 */
@Harness({ host: testId('demo-format-toolbar') })
export class FormatToolbarHarness extends InlayHarness {
  /** Clicks the button with the accessible name `name`, for example `Bold`. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** The names of the buttons that are on, for the selection now. */
  async pressed(): Promise<string[]> {
    const on = await this.elementBy(role('button')).filter(
      async button => (await button.attribute('aria-pressed')) === 'true',
    )
    return Promise.all(on.map(async button => (await button.attribute('aria-label')) ?? ''))
  }
}
