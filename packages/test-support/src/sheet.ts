import { Harness, role, testId, text } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * A Lattice sheet (`LatticeSheet` of `@ember-lattice/sheet/surface`) on an Inlay sheet document.
 * Its root is a `group` with the name of the sheet: use
 * `SheetHarness.at(env, role('group', { name }))` when a page has two sheets.
 */
@Harness({ host: role('group') })
export class SheetHarness extends InlayHarness {
  /** The text of each cell in view, row by row. */
  async cells(): Promise<string[]> {
    return (await this.elementBy(role('gridcell')).texts()).map(text => text.trim())
  }

  /**
   * Waits until a cell with `value` shows. The first wait is long: the worker loads IronCalc
   * before the sheet shows.
   */
  async waitForCell(value: string, timeout = 20000): Promise<void> {
    await this.elementBy(text(value)).waitFor('visible', { timeout })
  }

  /** The text of each cell in a range (`aria-selected=true`), row by row. */
  async rangeCells(): Promise<string[]> {
    const cells = await this.elementBy(role('gridcell')).all()
    const texts: string[] = []
    for (const cell of cells) {
      if ((await cell.attribute('aria-selected')) === 'true') texts.push((await cell.text()).trim())
    }
    return texts
  }

  /**
   * A mouse drag from the cell with the text `from` to the cell with the text `to`. A script
   * event does not move the page selection, so the drag sets it as a real mouse drag does. A
   * press on a cell with `user-select: none` starts no page selection. A press on another cell
   * selects the page text from the first cell to the last cell. In-page only.
   */
  async dragRange(from: string, to: string): Promise<void> {
    const start = await this.#cellElement(from)
    const end = await this.#cellElement(to)
    const init = { bubbles: true, cancelable: true, button: 0 }
    start.dispatchEvent(new MouseEvent('mousedown', init))
    end.dispatchEvent(new MouseEvent('mouseover', init))
    const selection = start.ownerDocument.getSelection()
    if (getComputedStyle(start).userSelect === 'none') selection?.removeAllRanges()
    else selection?.setBaseAndExtent(start, 0, end, end.childNodes.length)
    end.dispatchEvent(new MouseEvent('mouseup', init))
    await this.self.waitFor('visible')
  }

  /** The text of the page selection (`getSelection().toString()`). In-page only. */
  async pageSelectionText(): Promise<string> {
    return globalThis.document.getSelection()?.toString() ?? ''
  }

  /** Clicks the cell with the text `value`: it gets the cursor of this person. */
  async select(value: string): Promise<void> {
    await this.elementBy(role('gridcell', { name: value })).click()
  }

  /** The value `property` of the style that the browser computes for a cell. In-page only. */
  async cellStyle(value: string, property: string): Promise<string> {
    return getComputedStyle(await this.#cellElement(value)).getPropertyValue(property)
  }

  /** Writes `value` in the formula field, and leaves the field open. */
  async typeFormula(value: string): Promise<void> {
    await this.elementBy(role('combobox', { name: 'Formula' })).fill(value)
  }

  /**
   * How many times the text of the formula field shows. Lattice puts a copy with colours over the
   * input: 2 when the styles do not hide the text of the input below the copy. An error when no
   * reference of the formula has a colour. In-page only.
   */
  async formulaTextLayers(): Promise<number> {
    const { x, y } = await this.elementBy(role('combobox', { name: 'Formula' })).boundingBox()
    const input = [...globalThis.document.querySelectorAll('input')].find(element => {
      const rect = element.getBoundingClientRect()
      return rect.x === x && rect.y === y
    })
    if (!input) throw new Error('The sheet has no formula field.')
    const copy = input.parentElement?.querySelector('.lt-sheet-refs')
    if (!copy?.querySelector('[data-ref]')) throw new Error('No reference has a colour.')
    const fill = getComputedStyle(input).getPropertyValue('-webkit-text-fill-color')
    return fill === 'rgba(0, 0, 0, 0)' ? 1 : 2
  }

  /** The cell element of this sheet with the text `value`. In-page only. */
  async #cellElement(value: string): Promise<HTMLElement> {
    const cells = await this.elementBy(role('gridcell')).all()
    for (const cell of cells) {
      if ((await cell.text()).trim() !== value) continue
      const box = await cell.boundingBox()
      const found = [
        ...globalThis.document.querySelectorAll<HTMLElement>('[role="gridcell"]'),
      ].find(element => {
        const rect = element.getBoundingClientRect()
        return element.textContent?.trim() === value && rect.x === box.x && rect.y === box.y
      })
      if (found) return found
    }
    throw new Error(`No cell with the text "${value}" in the sheet.`)
  }

  /** Waits until the pane shows its error: the document did not load. */
  async waitForError(timeout = 20000): Promise<void> {
    await this.elementBy(testId('inlay-sheet-error')).waitFor('visible', { timeout })
  }

  /** The error of the pane, on one line, or null when there is no error. */
  async error(): Promise<string | null> {
    const error = this.elementBy(testId('inlay-sheet-error'))
    return (await error.count()) === 0 ? null : (await error.text()).replace(/\s+/g, ' ').trim()
  }

  /** Each other user on the sheet: the name, then the place of the cursor. */
  async people(): Promise<string[]> {
    return (await this.elementBy(role('listitem')).texts()).map(text =>
      text.replace(/\s+/g, ' ').trim(),
    )
  }
}
