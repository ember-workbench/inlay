// The harnesses of "present a document on the stage" of the meet page
// (docs-app/app/components/demo/meet-present.gts): the Present menu, the bar of the presenter,
// the stage of the audience and the take-over question.
import { Harness, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'
import { elementOf } from './paint'

/** Text on one line: each run of white space is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/** The menu "Present to the meeting": a row for each document of the meeting, then the screen. */
@Harness({ host: testId('meet-present-menu') })
export class MeetPresentMenuHarness extends InlayHarness {
  /** Each row in order, as `Slides: Open now`. The screen row is last, when the menu has it. */
  async rows(): Promise<string[]> {
    const titles = await this.elementBy(testId('meet-present-row-title')).texts()
    const notes = await this.elementBy(testId('meet-present-row-note')).texts()
    const rows = titles.map((title, index) => `${oneLine(title)}: ${oneLine(notes[index] ?? '')}`)
    const screen = this.elementBy(testId('meet-present-screen'))
    if ((await screen.count()) === 0) return rows
    const note = await this.elementBy(testId('meet-present-screen-note')).text()
    return [...rows, `Your screen or a window: ${oneLine(note)}`]
  }

  /** Chooses the row of the document `title`. */
  async choose(title: string): Promise<void> {
    const titles = (await this.elementBy(testId('meet-present-row-title')).texts()).map(oneLine)
    const index = titles.indexOf(title)
    if (index === -1) throw new Error(`The Present menu has no document "${title}".`)
    await this.elementBy(testId('meet-present-row')).nth(index).click()
  }

  /** Chooses the row "Your screen or a window". */
  async chooseScreen(): Promise<void> {
    await this.elementBy(testId('meet-present-screen')).click()
  }
}

/** The bar of the presenter, below the document tabs. */
@Harness({ host: testId('meet-presenter-bar') })
export class MeetPresenterBarHarness extends InlayHarness {
  /** For example `You present Slides. Ben Okafor sees this document. They cannot change it.` */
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
  /** For example `Ana Lima presents Slides`. */
  async title(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-stage-title')).text())
  }

  /** `Slide 2 of 3` for a slides document, else null. */
  async place(): Promise<string | null> {
    const place = this.elementBy(testId('meet-stage-place'))
    return (await place.count()) === 0 ? null : oneLine(await place.text())
  }

  /** The mark of the bar: `View only`. */
  async mark(): Promise<string> {
    return oneLine(await this.elementBy(testId('meet-stage-mark')).text())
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
}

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
