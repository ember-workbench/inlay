import { Harness, label, role, testId, text } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** `<Inlay::Code>`: a co-edited code editor. `state()` is `ready` or `error`. */
@Harness({ host: testId('inlay-code') })
export class CodeHarness extends InlayHarness {
  /**
   * The text of the editor, without the names on the remote cursors. The lines follow each other
   * with no line break.
   */
  async code(): Promise<string> {
    // y-codemirror.next puts each name between word joiners (U+2060).
    return (await this.#editor().text()).replace(/\u2060+[^\u2060]*\u2060/g, '')
  }

  /** Clicks in the editor: it gets the focus and a cursor, which goes to the other people. */
  async click(): Promise<void> {
    await this.#editor().click()
  }

  /** True when the editor shows the remote cursor of the person `name`. */
  async hasCursor(name: string): Promise<boolean> {
    return (
      (await this.elementBy(testId('inlay-code-editor')).count()) > 0 &&
      (await this.elementBy(text(name)).count()) > 0
    )
  }

  /** The message of the error, on one line, or null when there is no error. */
  async error(): Promise<string | null> {
    const error = this.elementBy(testId('inlay-code-error'))
    return (await error.count()) === 0 ? null : (await error.text()).replace(/\s+/g, ' ').trim()
  }

  #editor() {
    return this.elementBy(role('textbox'))
  }
}

/**
 * The files of the Code app of the demos: a tab for each file. Use
 * `CodeFilesHarness.at(env, role('tablist', { name }))` for the files of one person.
 */
@Harness({ host: role('tablist') })
export class CodeFilesHarness extends InlayHarness {
  /** The name of each file, in order. */
  async names(): Promise<string[]> {
    return this.elementBy(testId('code-file-name')).texts()
  }

  /** The name of the open file. */
  async open(): Promise<string | null> {
    const [tab] = await this.#tabs().filter(
      async tab => (await tab.attribute('aria-selected')) === 'true',
    )
    return tab ? this.#nameOf(await tab.text()) : null
  }

  /** Opens the file `name`. */
  async choose(name: string): Promise<void> {
    await this.#tabs()
      .nth(await this.#index(name))
      .click()
  }

  /** Gives the open file the name `name`: F2, the text and Enter. */
  async rename(name: string): Promise<void> {
    await this.#tabs()
      .nth(await this.#index((await this.open()) ?? ''))
      .press('F2')
    await this.name(name)
  }

  /** Types the name of a new file, and presses Enter. */
  async name(name: string): Promise<void> {
    const field = this.elementBy(label('Name of the file'))
    await field.fill(name)
    await field.press('Enter')
  }

  /** The initials of the other people who have the file `name` open. */
  async people(name: string): Promise<string[]> {
    const text = await this.#tabs()
      .nth(await this.#index(name))
      .text()
    return text.replace(/\s+/g, ' ').trim().split(' ').slice(name.split(' ').length)
  }

  #tabs() {
    return this.elementBy(testId('code-file'))
  }

  #nameOf(text: string): string {
    return text.trim().split(/\s+/)[0] ?? ''
  }

  async #index(name: string): Promise<number> {
    const index = (await this.names()).indexOf(name)
    if (index === -1) throw new Error(`There is no file "${name}".`)
    return index
  }
}
