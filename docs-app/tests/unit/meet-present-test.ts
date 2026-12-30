// "Present a document on the stage" (docs/design/meet-present): the Presentation and the
// StageDocument regions of the meet page machine, the Present menu, and the end rules.
import { module, test } from 'qunit'
import {
  Document,
  MeetMachine,
  Menu,
  Mode,
  Page,
  Panel,
  Presentation,
  Screen,
  StageDocument,
} from '../../machines/meet-page/machine.ts'

const SLIDES = { id: 'd-slides', title: 'Slides' }
const BOARD = { id: 'd-board', title: 'Board' }

/** The emits of the presentation, in order. `took()` gives them and starts a new list. */
function recorded(m: MeetMachine) {
  const emits: string[] = []
  const payloads: Record<string, unknown>[] = []
  for (const name of [
    'writePresentation',
    'clearPresentation',
    'openStageDocument',
    'restoreView',
    'loadDocument',
    'askScreen',
    'stopScreen',
  ] as const)
    m.on(m[name], event => {
      emits.push(name)
      payloads.push(event)
    })
  return {
    took: () => emits.splice(0),
    last: (name: string) => payloads.findLast(({ type }) => type === name),
  }
}

/** A person in the call, with the meeting, in the workspace with Slides open. */
function inWorkspace(name = 'Ben Okafor') {
  const m = new MeetMachine()
  m.openLink()
  m.roomChanged()
  m.meetingOpened()
  m.microphoneReady()
  m.cameraReady()
  m.join(name)
  m.callConnected()
  m.showWorkspace()
  m.openDocument(SLIDES)
  m.documentOpened(SLIDES)
  const record = recorded(m)
  return { m, ...record }
}

module('Unit | MeetMachine | a document opens', function () {
  test('a different tab wins while the relay did not give the document', function (assert) {
    const { m, took } = inWorkspace()
    took()
    m.openDocument(BOARD)
    m.openDocument(SLIDES)
    assert.true(m.matches(Document.Opening))
    assert.deepEqual(m.wantedDocument, SLIDES, 'the newer request wins')
    assert.deepEqual(took(), ['loadDocument', 'loadDocument'])
    m.documentOpened(SLIDES)
    assert.deepEqual(m.shownDocument, SLIDES)
  })

  test('a click wins over a document that the person presented before it', function (assert) {
    const { m } = inWorkspace()
    m.openDocument(BOARD)
    // Present asks for a third document, and waits for Board.
    m.present({ id: 'd-notes', title: 'Notes' })
    m.openDocument(SLIDES)
    m.documentOpened(SLIDES)
    assert.true(m.matches(Document.Open), 'the page does not go to Notes')
    assert.deepEqual(m.shownDocument, SLIDES)
  })

  test('a tab does nothing while the page makes a new document', function (assert) {
    const { m, took } = inWorkspace()
    took()
    m.newDocument('board')
    m.openDocument(SLIDES)
    assert.strictEqual(m.wantedDocument, null)
    assert.deepEqual(took(), [], 'the page opens the new document, and no other one')
  })
})

module('Unit | MeetMachine | the Present menu', function () {
  test('the Present control opens and closes the menu, and one menu is open at a time', function (assert) {
    const { m } = inWorkspace()
    m.togglePresent()
    assert.true(m.matches(Menu.Present), 'the menu opens')
    m.toggleReactions()
    assert.true(m.matches(Menu.Reactions), 'the reactions replace it')
    m.togglePresent()
    assert.true(m.matches(Menu.Present))
    m.togglePresent()
    assert.true(m.matches(Menu.Closed), 'a second click closes it')
    m.togglePresent()
    m.pressEscape()
    assert.true(m.matches(Menu.Closed), 'Esc closes it')
    m.togglePresent()
    m.closeMenu()
    assert.true(m.matches(Menu.Closed), 'a click out of it closes it')
  })

  test('only a person in the call has the menu, and it closes when the person leaves', function (assert) {
    const m = new MeetMachine()
    m.openLink()
    m.togglePresent()
    assert.true(m.matches(Menu.Closed), 'the join screen has no menu')
    const { m: joined } = inWorkspace()
    joined.togglePresent()
    joined.leave()
    assert.true(joined.matches(Menu.Closed))
  })

  test('a choice in the menu closes it and starts the event of that choice', function (assert) {
    const { m, took } = inWorkspace()
    m.togglePresent()
    m.choose(SLIDES)
    assert.true(m.matches(Menu.Closed), 'the menu closes')
    assert.true(m.matches(Presentation.Mine), 'the person presents')
    assert.deepEqual(took(), ['writePresentation'])
    m.togglePresent()
    m.choose(SLIDES)
    assert.true(m.matches(Presentation.None), 'the row of the presented document stops it')
    assert.deepEqual(took(), ['clearPresentation'])
    m.togglePresent()
    m.choose('screen')
    assert.true(m.matches(Screen.Asking), 'the screen row starts the screen share')
    assert.deepEqual(took(), ['askScreen'])
    m.screenGranted()
    m.choose('screen')
    assert.true(m.matches(Screen.None), 'the screen row of a share stops it')
  })
})

module('Unit | MeetMachine | my presentation', function () {
  test('Present writes the presentation of the open document', function (assert) {
    const { m, took, last } = inWorkspace('Ana Lima')
    m.present(SLIDES)
    assert.true(m.matches(Presentation.Mine))
    assert.strictEqual(m.presentedDocument, 'd-slides')
    assert.strictEqual(m.presentedTitle, 'Slides')
    assert.strictEqual(m.presenterName, 'Ana Lima')
    assert.deepEqual(took(), ['writePresentation'])
    assert.strictEqual(last('writePresentation')?.['document'], 'd-slides')
    assert.strictEqual(m.announcement, 'You present Slides.')
    assert.true(m.matches(Document.Open), 'the open document stays')
  })

  test('Present of a document that is not open opens it in the workspace', function (assert) {
    const { m, took, last } = inWorkspace()
    m.showGrid()
    took()
    m.present(BOARD)
    assert.true(m.matches(Presentation.Mine))
    assert.true(m.matches(Mode.Workspace), 'the page goes to the workspace')
    assert.true(m.matches(Document.Opening), 'the page opens the document')
    assert.deepEqual(took(), ['writePresentation', 'loadDocument'])
    assert.strictEqual(last('loadDocument')?.['document'], 'd-board')
    assert.true(m.matches(Presentation.Mine), 'not away while the document opens')
    m.documentOpened(BOARD)
    assert.true(m.matches(Presentation.Mine))
  })

  test('a different tab keeps the presentation, and "Present this document" changes it', function (assert) {
    const { m, took, last } = inWorkspace()
    m.present(SLIDES)
    took()
    m.openDocument(BOARD)
    m.documentOpened(BOARD)
    assert.true(m.matches(Presentation.MineAway), 'the presenter looks at a different tab')
    assert.strictEqual(m.presentedDocument, 'd-slides', 'the stage of the others does not change')
    assert.deepEqual(took(), ['loadDocument'], 'the page writes no presentation')
    m.presentThis()
    assert.true(m.matches(Presentation.Mine))
    assert.strictEqual(m.presentedDocument, 'd-board')
    assert.strictEqual(m.presentedTitle, 'Board')
    assert.strictEqual(last('writePresentation')?.['document'], 'd-board')
    m.openDocument(SLIDES)
    m.documentOpened(SLIDES)
    assert.true(m.matches(Presentation.MineAway))
    m.openDocument(BOARD)
    m.documentOpened(BOARD)
    assert.true(m.matches(Presentation.Mine), 'the presented tab again')
  })

  test('Stop presenting clears the presentation, from each tab', function (assert) {
    const { m, took, last } = inWorkspace()
    m.present(SLIDES)
    took()
    m.stopPresenting()
    assert.true(m.matches(Presentation.None))
    assert.deepEqual(took(), ['clearPresentation'])
    assert.true(last('clearPresentation')?.['mine'])
    assert.strictEqual(m.presentedDocument, null)
    assert.strictEqual(m.announcement, 'You stopped presenting.')
    m.present(SLIDES)
    m.openDocument(BOARD)
    m.documentOpened(BOARD)
    m.stopPresenting()
    assert.true(m.matches(Presentation.None))
  })

  test('the presenter leaves the call: the presentation stops', function (assert) {
    const { m, took } = inWorkspace()
    m.present(SLIDES)
    took()
    m.leave()
    assert.true(m.matches(Page.Left))
    assert.true(m.matches(Presentation.None))
    assert.true(took().includes('clearPresentation'))
  })

  test('the presenter starts a screen share: the presentation stops', function (assert) {
    const { m, took } = inWorkspace()
    m.present(SLIDES)
    took()
    m.shareScreen()
    assert.true(m.matches(Presentation.Mine), 'the presentation stays while the browser asks')
    m.screenGranted()
    assert.true(m.matches(Screen.Mine))
    assert.true(m.matches(Presentation.None))
    assert.deepEqual(took(), ['askScreen', 'clearPresentation'])
  })

  test('a refused screen share keeps the presentation', function (assert) {
    const { m } = inWorkspace()
    m.present(SLIDES)
    m.shareScreen()
    m.screenRefused()
    assert.true(m.matches(Presentation.Mine))
  })

  test('a person who shares the screen presents a document: the share stops', function (assert) {
    const { m, took } = inWorkspace()
    m.shareScreen()
    m.screenGranted()
    took()
    m.present(SLIDES)
    assert.true(m.matches(Presentation.Mine))
    assert.true(m.matches(Screen.None), 'one shared thing at a time')
    assert.deepEqual(took(), ['writePresentation', 'stopScreen'])
  })

  test('the meeting has no presentation of this person any more: the bar goes', function (assert) {
    const { m } = inWorkspace()
    m.present(SLIDES)
    m.presentationEnded()
    assert.true(m.matches(Presentation.None))
  })

  test('a person out of the call, or with no meeting, cannot present', function (assert) {
    const m = new MeetMachine()
    m.openLink()
    m.present(SLIDES)
    assert.true(m.matches(Presentation.None))
  })
})

module('Unit | MeetMachine | the stage of the audience', function () {
  test('a presentation of a different person puts the page on the stage', function (assert) {
    const { m, took, last } = inWorkspace()
    m.showGrid()
    took()
    m.presentationStarted('Ana Lima', SLIDES)
    assert.true(m.matches(Presentation.Theirs))
    assert.true(m.matches(Mode.Workspace), 'the stage is in the place of the workspace')
    assert.true(m.matches(StageDocument.Opening))
    assert.deepEqual(took(), ['openStageDocument'])
    assert.strictEqual(last('openStageDocument')?.['document'], 'd-slides')
    assert.strictEqual(m.presenterName, 'Ana Lima')
    assert.strictEqual(m.presentedTitle, 'Slides')
    assert.strictEqual(m.announcement, 'Ana Lima presents Slides.')
    m.stageDocumentOpened()
    assert.true(m.matches(StageDocument.Shown))
  })

  test('Back on the stage changes the mode and the document after the stage', function (assert) {
    const { m, last } = inWorkspace()
    m.presentationStarted('Ana Lima', SLIDES)
    m.changePlace('grid', 'd-board')
    assert.true(m.matches(Presentation.Theirs), 'the stage stays')
    assert.true(m.matches(Mode.Workspace))
    m.presentationEnded()
    assert.true(m.matches(Mode.Grid))
    assert.strictEqual(last('restoreView')?.['document'], 'd-board')
  })

  test('a different room has no document of the room before, also from the stage', function (assert) {
    const { m } = inWorkspace()
    m.presentationStarted('Ana Lima', BOARD)
    m.leave()
    m.forgetDocument()
    assert.true(m.matches(Document.None))
    assert.strictEqual(m.shownDocument, null)
    m.openDocument(BOARD)
    m.forgetDocument()
    assert.true(m.matches(Document.None), 'also while a document opens')
    assert.strictEqual(m.wantedDocument, null)
  })

  test('a panel that was closed in the stage mode stays closed after the stage', function (assert) {
    const { m } = inWorkspace()
    m.windowResized(false)
    m.showStage()
    m.closePanel()
    m.presentationStarted('Ana Lima', BOARD)
    m.presentationEnded()
    assert.true(m.matches(Mode.Stage))
    assert.true(m.matches(Panel.Closed))
    // Back on the stage closes the panel, and the stage mode comes after it.
    m.showWorkspace()
    m.presentationStarted('Ana Lima', BOARD)
    m.changePlace('stage', null)
    m.closePanel()
    m.presentationEnded()
    assert.true(m.matches(Mode.Stage))
    assert.true(m.matches(Panel.Closed))
    m.showWorkspace()
    assert.true(m.matches(Panel.Open), 'a click on a mode opens the panel as before')
  })

  test('on the stage, the mode tabs and the open-document events do nothing', function (assert) {
    const { m, took } = inWorkspace()
    m.presentationStarted('Ana Lima', SLIDES)
    m.stageDocumentOpened()
    took()
    m.showGrid()
    m.showStage()
    assert.true(m.matches(Mode.Workspace))
    m.openDocument(BOARD)
    m.newDocument('board')
    assert.true(m.matches(Document.Open))
    assert.strictEqual(m.shownDocument?.id, 'd-slides')
    assert.deepEqual(took(), [])
    m.askTakeOver(BOARD)
    m.showGrid()
    m.openDocument(BOARD)
    assert.true(m.matches(Mode.Workspace), 'also while the question shows')
    assert.deepEqual(took(), [])
  })

  test('the end puts back the grid mode', function (assert) {
    const { m, took, last } = inWorkspace()
    m.showGrid()
    m.presentationStarted('Ana Lima', SLIDES)
    m.stageDocumentOpened()
    took()
    m.presentationEnded()
    assert.true(m.matches(Presentation.None))
    assert.true(m.matches(Mode.Grid), 'the mode of before')
    assert.true(m.matches(StageDocument.Idle))
    assert.deepEqual(took(), ['restoreView'])
    assert.strictEqual(last('restoreView')?.['document'], 'd-slides')
    assert.strictEqual(m.announcement, 'Ana Lima stopped presenting.')
    assert.strictEqual(m.presenterName, null)
  })

  test('the end puts back the stage mode, and the workspace with its open document', function (assert) {
    const { m, last } = inWorkspace()
    m.showStage()
    m.presentationStarted('Ana Lima', BOARD)
    m.presentationEnded()
    assert.true(m.matches(Mode.Stage))

    const other = inWorkspace()
    other.m.presentationStarted('Ana Lima', BOARD)
    other.m.presentationEnded()
    assert.true(other.m.matches(Mode.Workspace))
    assert.strictEqual(other.last('restoreView')?.['document'], 'd-slides')
    assert.strictEqual(other.m.shownDocument?.id, 'd-slides')
    assert.strictEqual(last('restoreView')?.['document'], 'd-slides')
  })

  test('the end puts back the closed panel of the grid, but not a panel that the person opened', function (assert) {
    const { m } = inWorkspace()
    m.showGrid()
    m.closePanel()
    assert.true(m.matches(Panel.Closed))
    m.presentationStarted('Ana Lima', SLIDES)
    assert.true(m.matches(Panel.Open), 'the stage has the panel beside the call')
    m.presentationEnded()
    assert.true(m.matches(Panel.Closed), 'the grid has no drawer, as before')

    m.presentationStarted('Ana Lima', SLIDES)
    m.toggleChat()
    m.toggleChat()
    m.presentationEnded()
    assert.true(m.matches(Panel.Open), 'the choice of the person stays')
  })

  test('the presenter changes the document: the stage opens the new one', function (assert) {
    const { m, took, last } = inWorkspace()
    m.showGrid()
    m.presentationStarted('Ana Lima', SLIDES)
    m.stageDocumentOpened()
    took()
    m.presentationStarted('Ana Lima', BOARD)
    assert.true(m.matches(Presentation.Theirs))
    assert.true(m.matches(StageDocument.Opening))
    assert.deepEqual(took(), ['openStageDocument'])
    assert.strictEqual(last('openStageDocument')?.['document'], 'd-board')
    m.presentationEnded()
    assert.true(m.matches(Mode.Grid), 'the mode of before the first presentation')
  })

  test('a person who joins during a presentation is on the stage', function (assert) {
    const m = new MeetMachine()
    m.openLink()
    m.roomChanged()
    m.meetingOpened()
    m.presentationStarted('Ana Lima', SLIDES)
    m.microphoneReady()
    m.cameraReady()
    m.join('Chidi Mensah')
    m.callConnected()
    assert.true(m.matches(Presentation.Theirs))
    assert.true(m.matches(Mode.Workspace))
    assert.true(m.matches(StageDocument.Opening))
    m.presentationEnded()
    assert.true(m.matches(Mode.Grid))
  })

  test('the relay does not give the document: the stage says so, and Retry asks again', function (assert) {
    const { m, took } = inWorkspace()
    m.presentationStarted('Ana Lima', SLIDES)
    took()
    m.stageDocumentFailed()
    assert.true(m.matches(StageDocument.Failed))
    assert.true(m.matches(Presentation.Theirs), 'the bar still shows who presents')
    m.retryStageDocument()
    assert.true(m.matches(StageDocument.Opening))
    assert.deepEqual(took(), ['openStageDocument'])
    m.stageDocumentOpened()
    assert.true(m.matches(StageDocument.Shown))
  })

  test('the presenter is no longer in the call: the page clears the presentation', function (assert) {
    const { m, took, last } = inWorkspace()
    m.showGrid()
    m.presentationStarted('Ana Lima', SLIDES)
    took()
    m.presenterLeft()
    assert.true(m.matches(Presentation.None))
    assert.true(m.matches(Mode.Grid))
    assert.deepEqual(took(), ['clearPresentation', 'restoreView'])
    assert.false(last('clearPresentation')?.['mine'])
    assert.strictEqual(m.announcement, 'Ana Lima stopped presenting.')
  })

  test('a different person takes the presentation of this person', function (assert) {
    const { m, took } = inWorkspace('Ana Lima')
    m.present(SLIDES)
    took()
    m.presentationStarted('Ben Okafor', BOARD)
    assert.true(m.matches(Presentation.Theirs), 'the page of the first presenter goes to the stage')
    assert.strictEqual(m.presenterName, 'Ben Okafor')
    assert.deepEqual(took(), ['openStageDocument'])
    m.presentationEnded()
    assert.true(m.matches(Mode.Workspace), 'the workspace of before')
  })
})

module('Unit | MeetMachine | take over', function () {
  /** Ben is on the stage of Ana, who presents Slides. Ben was in the grid mode. */
  function onStage() {
    const page = inWorkspace()
    page.m.showGrid()
    page.m.presentationStarted('Ana Lima', SLIDES)
    page.m.stageDocumentOpened()
    page.took()
    return page
  }

  test('a choice in the Present menu shows the question, and Cancel keeps the stage', function (assert) {
    const { m, took } = onStage()
    m.togglePresent()
    m.choose(BOARD)
    assert.true(m.matches(Menu.Closed))
    assert.true(m.matches(Presentation.TakeOverAsked))
    assert.deepEqual(m.takeOver, BOARD)
    assert.deepEqual(took(), [], 'the page writes nothing before the answer')
    m.cancelTakeOver()
    assert.true(m.matches(Presentation.Theirs))
    assert.true(m.matches(StageDocument.Shown), 'the stage stays')
    m.askTakeOver(BOARD)
    m.pressEscape()
    assert.true(m.matches(Presentation.Theirs), 'Esc closes the question')
    assert.true(m.matches(Mode.Workspace), 'and the person stays on the stage')
  })

  test('"Present Board" makes this person the presenter, in the workspace with Board', function (assert) {
    const { m, took, last } = onStage()
    m.askTakeOver(BOARD)
    m.confirmTakeOver()
    assert.true(m.matches(Presentation.Mine))
    assert.strictEqual(m.presentedDocument, 'd-board')
    assert.true(m.matches(Mode.Workspace), 'the presenter does not go back to the grid')
    assert.true(m.matches(StageDocument.Idle))
    assert.true(m.matches(Document.Opening), 'the workspace opens Board')
    assert.deepEqual(took(), ['writePresentation', 'restoreView', 'loadDocument'])
    assert.strictEqual(last('loadDocument')?.['document'], 'd-board')
    m.documentOpened(BOARD)
    assert.true(m.matches(Presentation.Mine))
  })

  test('the question about the screen starts the share, and the share ends the presentation', function (assert) {
    const { m, took, last } = onStage()
    m.choose('screen')
    assert.true(m.matches(Presentation.TakeOverAsked))
    assert.strictEqual(m.takeOver, 'screen')
    m.confirmTakeOver()
    assert.true(m.matches(Presentation.Theirs), 'the stage stays until the browser gives a screen')
    assert.true(m.matches(Screen.Asking))
    assert.deepEqual(took(), ['askScreen'])
    m.screenGranted()
    assert.true(m.matches(Presentation.None))
    assert.deepEqual(took(), ['clearPresentation', 'restoreView'])
    assert.false(last('clearPresentation')?.['mine'])
    assert.true(m.matches(Mode.Grid))
  })

  test('the presentation stops while the question shows: the question closes', function (assert) {
    const { m } = onStage()
    m.askTakeOver(BOARD)
    m.presentationEnded()
    assert.true(m.matches(Presentation.None))
    assert.true(m.matches(Mode.Grid))
    const left = onStage()
    left.m.askTakeOver(BOARD)
    left.m.presenterLeft()
    assert.true(left.m.matches(Presentation.None))
  })

  test('the presenter changes the document while the question shows: the question stays', function (assert) {
    const { m } = onStage()
    m.askTakeOver(BOARD)
    m.presentationStarted('Ana Lima', BOARD)
    assert.true(m.matches(Presentation.TakeOverAsked))
    assert.true(m.matches(StageDocument.Opening))
  })
})

// Close a document tab (ADR 0020). Close is for one person, so the machine has no emit for it.
module('Unit | MeetMachine | close a document tab', function () {
  test('Close of the open document leaves no document, and no request for one', function (assert) {
    const { m, took } = inWorkspace()
    m.closeTab()
    assert.true(m.matches(Document.None))
    assert.strictEqual(m.shownDocument, null, 'the closed document is not the shown one')
    assert.strictEqual(m.wantedDocument, null)
    assert.deepEqual(took(), [], 'the meeting gets nothing')
    m.present(SLIDES)
    assert.deepEqual(took(), ['writePresentation', 'loadDocument'], 'Present opens it again')
  })

  test('Close of a document that did not open', function (assert) {
    const { m } = inWorkspace()
    m.openDocument(BOARD)
    m.documentFailed()
    m.closeTab()
    assert.true(m.matches(Document.None))
    assert.strictEqual(m.wantedDocument, null)
  })

  test('Close does nothing while a document opens, and with no document', function (assert) {
    const { m } = inWorkspace()
    m.openDocument(BOARD)
    assert.false(m.can.closeTab)
    m.closeTab()
    assert.true(m.matches(Document.Opening), 'a late answer of the relay has its place')
    m.documentOpened(BOARD)
    m.closeTab()
    assert.false(m.can.closeTab, 'no document is open')
  })

  test('the presenter cannot close the presented document, and can close a different one', function (assert) {
    const { m } = inWorkspace()
    m.present(SLIDES)
    assert.false(m.can.closeTab)
    m.closeTab()
    assert.true(m.matches(Document.Open))
    m.openDocument(BOARD)
    m.documentOpened(BOARD)
    m.closeTab()
    assert.true(m.matches(Document.None), 'Board closes')
    assert.true(m.matches(Presentation.Mine), 'the presentation goes on')
    m.openDocument(SLIDES)
    m.documentOpened(SLIDES)
    m.stopPresenting()
    m.closeTab()
    assert.true(m.matches(Document.None), 'Slides closes after Stop presenting')
  })

  test('the audience cannot close a document on the stage, and can close it while they look around', function (assert) {
    const { m, took, last } = inWorkspace()
    m.presentationStarted('Ana Lima', SLIDES)
    assert.false(m.can.closeTab)
    m.closeTab()
    assert.true(m.matches(Document.Open))
    m.lookAround()
    m.closeTab()
    assert.true(m.matches(Document.None))
    m.comeBack()
    took()
    m.presentationEnded()
    assert.deepEqual(took(), ['restoreView'])
    assert.strictEqual(last('restoreView')?.['document'], null, 'the closed document stays closed')
  })
})
