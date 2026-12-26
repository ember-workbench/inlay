// The harnesses of "present a document on the stage" of the meet page
// (docs-app/app/components/demo/meet-present.gts): the Present menu, the bar of the presenter,
// the stage of the audience and the take-over question.
import { Harness, role, testId } from '@harnessed-ts/core'
import type { Selector } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'
import { elementOf } from './paint'

/** Text on one line: each run of white space is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/** The menu "Present to the meeting": a row for each document of the meeting, then the screen. */
@Harness({ host: testId('meet-present-menu') })
export class MeetPresentMenuHarness extends InlayHarness {
  /** Each row in order, as `Slides: Slides, open now`. The screen row is last, when the menu has it. */
  async rows(): Promise<string[]> {
    const titles = await this.elementBy(testId('meet-present-row-title')).texts()
    const notes = await this.elementBy(testId('meet-present-row-note')).texts()
    const rows = titles.map((title, index) => `${oneLine(title)}: ${oneLine(notes[index] ?? '')}`)
    const screen = this.elementBy(testId('meet-present-screen'))
    if ((await screen.count()) === 0) return rows
    const note = await this.elementBy(testId('meet-present-screen-note')).text()
    return [...rows, `Your screen: ${oneLine(note)}`]
  }

  /** Chooses the row of the document `title`. */
  async choose(title: string): Promise<void> {
    const titles = (await this.elementBy(testId('meet-present-row-title')).texts()).map(oneLine)
    const index = titles.indexOf(title)
    if (index === -1) throw new Error(`The Present menu has no document "${title}".`)
    await this.elementBy(testId('meet-present-row')).nth(index).click()
  }

  /** Chooses the row "Your screen". */
  async chooseScreen(): Promise<void> {
    await this.elementBy(testId('meet-present-screen')).click()
  }
}

/** The bar of the presenter, below the document tabs. */
@Harness({ host: testId('meet-presenter-bar') })
export class MeetPresenterBarHarness extends InlayHarness {
  /** For example `Ben and Chidi see this`. */
  async message(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-presenter-text')).text())
  }

  /** The names of the buttons of the bar, in order. */
  async buttons(): Promise<string[]> {
    return (await this.elementBy(role('button')).texts()).map(oneLine)
  }

  /** Uses "Present this document", which shows while the presenter looks at a different tab. */
  async presentThis(): Promise<void> {
    await this.elementBy(testId('meet-present-this')).click()
  }

  /** Uses "Stop presenting". */
  async stop(): Promise<void> {
    await this.elementBy(testId('meet-stop-presenting')).click()
  }
}

/**
 * The stage of the audience, in the place of the workspace. `state()` is `opening`, `shown` or
 * `failed`.
 */
@Harness({ host: testId('meet-stage') })
export class MeetStageHarness extends InlayHarness {
  /** For example `Ana is presenting Slides.` */
  async title(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-stage-title')).text())
  }

  /** `Slide 2 of 3.` for a slides document, else null. */
  async place(): Promise<string | null> {
    const place = this.elementBy(testId('meet-stage-place'))
    return (await place.count()) === 0 ? null : oneLine(await place.text())
  }

  /** The rule of the stage: `You can look, not edit.` */
  async mark(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-stage-mark')).text())
  }

  /** Uses Look around: the page has the view of before. */
  async lookAround(): Promise<void> {
    await this.elementBy(testId('meet-look-around')).click()
  }

  /** The kind of the presented document, or null while the stage has no document. */
  async kind(): Promise<string | null> {
    const document = this.elementBy(testId('meet-stage-document'))
    return (await document.count()) === 0 ? null : document.attribute('data-kind')
  }

  /** The text of the stage while it has no document: it opens, or the relay did not give it. */
  async message(): Promise<string | null> {
    for (const id of ['meet-stage-opening', 'meet-stage-failed']) {
      const message = this.elementBy(testId(id))
      if ((await message.count()) > 0) return oneLine(await message.text())
    }
    return null
  }

  /** Uses Retry, which shows when the relay did not give the document. */
  async retry(): Promise<void> {
    await this.elementBy(role('button', { name: 'Retry' })).click()
  }

  /** The title of the slide that the stage shows. */
  async slideTitle(): Promise<string> {
    return this.elementBy(role('textbox', { name: 'Slide title' })).inputValue()
  }

  /** The text of the presented document, on one line. */
  async content(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-stage-document')).text())
  }

  /** The first name on the pointer of the presenter, or null when the stage shows no pointer. */
  async pointer(): Promise<string | null> {
    const pointer = this.elementBy(testId('meet-stage-pointer'))
    return (await pointer.count()) === 0 ? null : oneLine(await pointer.text())
  }

  /**
   * The count of things on the stage that a person can change or use: a control that is in
   * view, is not read-only, is not disabled and is not in an `inert` part. Retry does not count.
   * The stage is read-only, so the count is 0.
   */
  async controls(): Promise<number> {
    const document = this.elementBy(testId('meet-stage-document'))
    if ((await document.count()) === 0) return 0
    const host = await elementOf(document)
    const found = host.querySelectorAll<HTMLElement>(
      'button, select, textarea, input, [contenteditable="true"], [role="toolbar"], [role="tab"]',
    )
    return [...found].filter(control => {
      if (control.closest('[inert]')) return false
      if (control.matches('input[readonly], textarea[readonly], :disabled')) return false
      const box = control.getBoundingClientRect()
      return box.width > 0 && box.height > 0
    }).length
  }

  /**
   * The text of each part of the presented document that matches `selector` and that a screen
   * reader reads (the value of a field). The role query of the driver finds a part in an `inert` part also, but a
   * screen reader does not read that part, so this method does not give it.
   */
  async reads(selector: Selector): Promise<string[]> {
    const texts: string[] = []
    for (const part of await this.elementBy(selector).all()) {
      const element = await elementOf(part)
      if (!inDocument(element)) continue
      // A field shows its value, and a screen reader reads the value.
      const field = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      texts.push(oneLine(field ? await part.inputValue() : await part.text()))
    }
    return texts
  }

  /**
   * Uses the keyboard and the pointer on the parts of the presented document that a person in
   * the audience can reach (the first 3 of each role), as that person can try to change the
   * document: a click, the keys that type, delete, indent and move, and text typed in a part that
   * a person can edit. A part that is disabled, not in view or in an `inert` part is not reached,
   * because a person cannot reach it.
   */
  async tryToChange(): Promise<void> {
    for (const name of REACHABLE) {
      const parts = this.elementBy(role(name))
      const count = Math.min(await parts.count(), 3)
      for (let index = 0; index < count; index++) {
        const part = parts.nth(index)
        if ((await part.count()) === 0) break
        const element = await elementOf(part)
        if (!inDocument(element)) continue
        if (!(await part.isVisible()) || !(await part.isEnabled())) continue
        await part.click()
        for (const key of KEYS) if ((await part.count()) > 0) await part.press(key)
        if ((await part.count()) > 0) await part.focus()
        typeText(element)
        await drag(element)
      }
    }
  }
}

/** True for a part of the presented document that is not in an `inert` part. */
const inDocument = (element: Element) =>
  element.closest('[data-test-meet-stage-document]') !== null && element.closest('[inert]') === null

/**
 * Types text, and deletes it, as a person does, in the part that has the focus when it is in
 * `part` and a person can edit it. A key event of a test does not type (the browser types), so
 * the edit command of the browser types: an editor reads the change of its DOM.
 */
function typeText(part: Element): void {
  const focused = part.ownerDocument.activeElement
  if (!(focused instanceof HTMLElement) || !part.contains(focused) || !focused.isContentEditable)
    return
  part.ownerDocument.execCommand('insertText', false, 'Ben was here')
  part.ownerDocument.execCommand('delete')
}

/**
 * Drags `part` 40 pixels to the right and down with the pointer, as a person moves a card, a
 * node or a feature. The pointer events have the mouse events of a browser after them.
 */
async function drag(part: Element): Promise<void> {
  if (!part.isConnected) return
  const box = part.getBoundingClientRect()
  const [x, y] = [box.left + box.width / 2, box.top + box.height / 2]
  const send = (type: string, at: number, buttons: number) => {
    const init = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x + at,
      clientY: y + at,
    }
    const target = part.isConnected ? part : part.ownerDocument.body
    target.dispatchEvent(
      new PointerEvent(`pointer${type}`, {
        ...init,
        buttons,
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
      }),
    )
    target.dispatchEvent(new MouseEvent(`mouse${type}`, { ...init, buttons }))
  }
  send('down', 0, 1)
  for (const at of [10, 20, 30, 40]) {
    send('move', at, 1)
    await new Promise(done => requestAnimationFrame(done))
  }
  send('up', 40, 0)
  await new Promise(done => setTimeout(done, 50))
}

/** The roles of the parts that a person can use to change a document. */
const REACHABLE = [
  'textbox',
  'button',
  'treeitem',
  'option',
  'radio',
  'checkbox',
  'gridcell',
  'combobox',
  'slider',
  'switch',
  'group',
] as const

/** The keys that change a document of a kind: type, delete, a new line, indent, move. */
const KEYS = [
  'x',
  'Backspace',
  'Delete',
  'Enter',
  'Tab',
  'Shift+Tab',
  'Alt+ArrowDown',
  ' ',
  'ArrowRight',
  ' ',
] as const

/** The take-over question, above the stage. */
@Harness({ host: testId('meet-take-over') })
export class MeetTakeOverHarness extends InlayHarness {
  /** For example `Ana Lima presents now`. */
  async title(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-take-over-title')).text())
  }

  /** The text of the question. */
  async question(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-take-over-text')).text())
  }

  /** The names of the two buttons, in order. */
  async buttons(): Promise<string[]> {
    return (await this.elementBy(role('button')).texts()).map(oneLine)
  }

  /** Uses Cancel: the person stays on the stage. */
  async cancel(): Promise<void> {
    await this.elementBy(role('button', { name: 'Cancel' })).click()
  }

  /** Uses "Present <title>": the person takes the presentation. */
  async confirm(): Promise<void> {
    await this.elementBy(testId('meet-take-over-confirm')).click()
  }
}
