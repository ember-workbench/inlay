import { Harness, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** Text on one line: each run of white space (the narrow space of a time too) is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/**
 * `<Inlay::Drive>`: the files of a person or a team. `state()` is `loading`, `ready` or `failed`.
 * Each method that takes a name finds the row with that name.
 */
@Harness({ host: testId('inlay-drive') })
export class DriveHarness extends InlayHarness {
  /** The names of the folders and the documents, in order. */
  async names(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-drive-name')).texts()).map(oneLine)
  }

  /** The kind of the entry and the time of its last save. */
  async details(name: string): Promise<string> {
    return oneLine(await (await this.#part('details', name)).text())
  }

  /** The place that shows, after the places above it. */
  async path(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-drive-place')).texts()).map(oneLine)
  }

  /** The text in place of the list, or null. */
  async message(): Promise<string | null> {
    return this.#textOrNull('message')
  }

  /** The text of a change that failed, or null. */
  async problem(): Promise<string | null> {
    return this.#textOrNull('problem')
  }

  /** The text of the question about "Delete forever". */
  async question(): Promise<string> {
    return oneLine(await this.#out('question').text())
  }

  /** True when the screen has a control that changes a file. */
  async canChange(): Promise<boolean> {
    const controls = ['new', 'actions'].map(part =>
      this.elementBy(testId(`inlay-drive-${part}`)).count(),
    )
    return (await Promise.all(controls)).some(count => count > 0)
  }

  /** Closes the open form with the Escape key. */
  async cancelForm(): Promise<void> {
    await this.#out('name-field').press('Escape')
  }

  /** True when the form that asks for a name is open. */
  async hasForm(): Promise<boolean> {
    return (await this.#out('name-field').count()) > 0
  }

  /** Puts the focus on the row of the entry. */
  async focus(name: string): Promise<void> {
    await (await this.#part('name', name)).focus()
  }

  /** The label of the control that has the focus, or null. */
  async focused(): Promise<string | null> {
    const element = document.activeElement
    if (!element || element === document.body) return null
    return element.getAttribute('aria-label') ?? oneLine(element.textContent ?? '')
  }

  /** Opens the document or the folder. */
  async open(name: string): Promise<void> {
    await (await this.#part('name', name)).click()
  }

  /** Goes to a place above the one that shows. */
  async goTo(place: string): Promise<void> {
    const index = (await this.path()).indexOf(place)
    if (index === -1) throw new Error(`The path has no place "${place}".`)
    await this.elementBy(testId('inlay-drive-place')).nth(index).click()
  }

  async showTrash(): Promise<void> {
    await this.elementBy(testId('inlay-drive-trash')).click()
  }

  /** Reads the files again after a failure. */
  async retry(): Promise<void> {
    await this.elementBy(testId('inlay-drive-retry')).click()
  }

  /** Chooses `kind` (for example `Whiteboard`) in the New menu, and gives the name. */
  async newDocument(kind: string, name: string): Promise<void> {
    await this.elementBy(testId('inlay-drive-new')).click()
    await this.#press('choice', kind)
    await this.typeName(name)
  }

  async newFolder(name: string): Promise<void> {
    await this.newDocument('Folder', name)
  }

  /** Chooses `action` in the menu of the entry. */
  async choose(name: string, action: string): Promise<void> {
    await (await this.#part('actions', name)).click()
    await this.#press('choice', action)
  }

  async rename(name: string, next: string): Promise<void> {
    await this.choose(name, 'Rename')
    await this.typeName(next)
  }

  /** Types the name in the open form, and sends the form. */
  async typeName(name: string): Promise<void> {
    await this.#out('name-field').fill(name)
    await this.#out('save').click()
  }

  /** Answers the question about "Delete forever" with the button `answer`. */
  async answer(answer: string): Promise<void> {
    await this.#press('answer', answer)
  }

  /** A part of an open menu or dialog. It is in the top layer, so it can be out of the host. */
  #out(part: string) {
    return InlayHarness.at(this._env, testId(`inlay-drive-${part}`)).self
  }

  async #press(part: string, text: string): Promise<void> {
    const texts = (await this.#out(part).texts()).map(oneLine)
    const index = texts.indexOf(text)
    if (index === -1) throw new Error(`"${text}" is not in: ${texts.join(', ')}.`)
    await this.#out(part).nth(index).click()
  }

  async #part(part: string, name: string) {
    const names = await this.names()
    const index = names.indexOf(name)
    if (index === -1) throw new Error(`"${name}" is not in: ${names.join(', ')}.`)
    return this.elementBy(testId(`inlay-drive-${part}`)).nth(index)
  }

  async #textOrNull(part: string): Promise<string | null> {
    const element = this.#out(part)
    return (await element.count()) === 0 ? null : oneLine(await element.first().text())
  }
}
