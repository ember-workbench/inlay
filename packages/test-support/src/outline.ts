import { Harness, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** One visible item of `<Inlay::Outline>`. */
@Harness({ host: role('treeitem') })
export class OutlineItemHarness extends InlayHarness {
  /** The title of the item, or the text of its field while the person writes it. */
  async title(): Promise<string> {
    const field = this.elementBy(testId('inlay-outline-field'))
    if ((await field.count()) > 0) return (await field.inputValue()).trim()
    return (await this.elementBy(testId('inlay-outline-title')).text()).trim()
  }

  /** The first names of the other people who select the item. */
  async people(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-outline-person')).texts()).map(name => name.trim())
  }

  /** Clicks the chevron: the item opens or closes. */
  async toggle(): Promise<void> {
    await this.elementBy(testId('inlay-outline-toggle')).click()
  }

  /** True when the item has a chevron: it has items inside. */
  async hasToggle(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-outline-toggle')).count()) > 0
  }

  /** Clicks the title: the edit starts. */
  async edit(): Promise<void> {
    await this.elementBy(testId('inlay-outline-title')).click()
  }

  /** The level of the item: 1 under the root. */
  async level(): Promise<number> {
    return Number(await this.self.attribute('aria-level'))
  }

  /** The child count that a closed item shows, or null when it shows no count. */
  async childCount(): Promise<string | null> {
    const count = this.elementBy(testId('inlay-outline-count'))
    return (await count.count()) === 0 ? null : count.attribute('data-count')
  }

  /** True for the selected item: it has the tab stop of the tree. */
  async selected(): Promise<boolean> {
    return (await this.self.attribute('aria-selected')) === 'true'
  }
}

/**
 * `<Inlay::Outline>`: a tree of records. `state()` is `ready` or `empty`. Each method that takes
 * a title finds the visible item with that title.
 */
@Harness({ host: testId('inlay-outline') })
export class OutlineHarness extends InlayHarness {
  /** The visible items. */
  items(): OutlineItemHarness {
    return this.childHarness(OutlineItemHarness)
  }

  /** The visible items, in order: each title after two spaces for each level below 1. */
  async lines(): Promise<string[]> {
    return this.items().map(
      async item => `${'  '.repeat((await item.level()) - 1)}${await item.title()}`,
    )
  }

  /** The titles of the visible items, in order. */
  async titles(): Promise<string[]> {
    return this.items().map(item => item.title())
  }

  /** True for a read-only tree (`@readOnly`): its keys do not move an item. */
  async readOnly(): Promise<boolean> {
    return (await this.self.attribute('data-read-only')) === 'true'
  }

  /** The title of the selected item, or null. */
  async selected(): Promise<string | null> {
    const [first] = await this.items().filter(item => item.selected())
    return first ? first.title() : null
  }

  /** The child count that the closed item `title` shows, or null. */
  async childCount(title: string): Promise<string | null> {
    return (await this.item(title)).childCount()
  }

  /** Focuses the item `title`. */
  async focus(title: string): Promise<void> {
    await (await this.item(title)).self.focus()
  }

  /** Moves the focus out of the item `title`, and out of the tree. */
  async blur(title: string): Promise<void> {
    await (await this.item(title)).self.blur()
  }

  /** Presses `key` (for example `Tab`, `Shift+Tab` or `Alt+ArrowUp`) on the item `title`. */
  async press(title: string, key: string): Promise<void> {
    await (await this.item(title)).self.press(key)
  }

  /** The text of the field of the item in edit, or null when no item is in edit. */
  async editing(): Promise<string | null> {
    const field = this.elementBy(testId('inlay-outline-field'))
    return (await field.count()) === 0 ? null : field.inputValue()
  }

  /** Types `text` in the field of the item in edit, in place of its text. */
  async write(text: string): Promise<void> {
    await this.elementBy(testId('inlay-outline-field')).fill(text)
  }

  /** Presses `key` in the field of the item in edit. */
  async key(key: string): Promise<void> {
    await this.elementBy(testId('inlay-outline-field')).press(key)
  }

  /** The visible item `title`. */
  async item(title: string): Promise<OutlineItemHarness> {
    const index = (await this.titles()).indexOf(title)
    if (index === -1) throw new Error(`The outline has no visible item "${title}".`)
    return this.items().nth(index)
  }
}
