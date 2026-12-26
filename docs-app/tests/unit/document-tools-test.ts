// The plain functions of the documents: the place of an editor beside its card, the keys of undo,
// the lines of a pasted list, and the order of the two histories of a deck.
import { module, test } from 'qunit'
import { MemoryMap, RecordHistory } from '@inlay-ts/core'
import { placeBeside } from 'docs-app/components/demo/beside'
import { DeckUndo } from 'docs-app/components/demo/deck-undo'
import { pastedLines } from 'docs-app/components/demo/empty-state'
import { undoKey } from 'docs-app/components/demo/undo-key'

const PANE = { width: 1000, height: 600 }
const SIZE = { width: 292, height: 260 }
const at = (left: number, top: number) => ({ left, top, width: 300, height: 78 })

module('Unit | the place of an editor beside its card', function () {
  test('it is at the right, or at the left when the right has no space', function (assert) {
    assert.deepEqual(placeBeside(at(14, 100), PANE, SIZE), { left: 326, top: 100 })
    assert.deepEqual(placeBeside(at(680, 100), PANE, SIZE), { left: 376, top: 100 })
  })

  test('it stays in the pane from the top to the bottom', function (assert) {
    assert.deepEqual(placeBeside(at(14, 550), PANE, SIZE), { left: 326, top: 328 })
    assert.deepEqual(placeBeside(at(14, -40), PANE, SIZE), { left: 326, top: 12 })
  })

  test('with no space at the two sides, it has no place: it is a sheet', function (assert) {
    assert.strictEqual(placeBeside(at(14, 100), { width: 390, height: 600 }, SIZE), null)
  })
})

module('Unit | the keys of undo', function () {
  const press = (init: KeyboardEventInit) => undoKey(new KeyboardEvent('keydown', init))

  test('Control or Command with Z is undo, and with Shift it is redo', function (assert) {
    assert.strictEqual(press({ key: 'z', ctrlKey: true }), 'undo')
    assert.strictEqual(press({ key: 'z', metaKey: true }), 'undo')
    assert.strictEqual(press({ key: 'Z', ctrlKey: true, shiftKey: true }), 'redo')
    assert.strictEqual(press({ key: 'y', ctrlKey: true }), 'redo')
    assert.strictEqual(press({ key: 'z' }), null)
    assert.strictEqual(press({ key: 'z', ctrlKey: true, altKey: true }), null)
  })

  test('a text field keeps its own undo', function (assert) {
    const input = document.createElement('input')
    const seen: unknown[] = []
    input.addEventListener('keydown', event => seen.push(undoKey(event)))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }))
    assert.deepEqual(seen, [null])
  })
})

module('Unit | the lines of a pasted list', function () {
  test('each line is one title, with no list mark and no empty line', function (assert) {
    assert.deepEqual(pastedLines('- One\r\n\n* Two\n3. Three\n  • Four  \n-5 degrees'), [
      'One',
      'Two',
      'Three',
      'Four',
      '-5 degrees',
    ])
  })
})

module('Unit | the undo of a deck', function () {
  /** A text with steps, as the editor of a slide. */
  class Text {
    steps = 0
    undone = 0
    get depth() {
      return this.steps
    }
    undo = () => this.steps > 0 && (this.steps--, this.undone++, true)
    redo = () => this.undone > 0 && (this.undone--, this.steps++, true)
  }

  function deck() {
    const map = new MemoryMap()
    const slides = new RecordHistory(map, { now: () => 0 })
    const text = new Text()
    const undoing = new DeckUndo(slides, text)
    slides.onChange(change => undoing.slidesChanged(change))
    const type = () => {
      text.steps++
      undoing.textChanged()
    }
    return { map, slides, text, undoing, type }
  }

  test('it takes back the last action of the two, and does them again in order', function (assert) {
    const { map, slides, text, undoing, type } = deck()
    type()
    type()
    slides.step(() => slides.map.set('a', 1))
    type()
    assert.true(undoing.undo())
    assert.deepEqual([text.steps, map.get('a')], [2, 1])
    assert.true(undoing.undo())
    assert.deepEqual([text.steps, map.get('a')], [2, undefined])
    assert.true(undoing.undo())
    assert.true(undoing.undo())
    assert.strictEqual(text.steps, 0)
    assert.false(undoing.undo())
    assert.true(undoing.redo())
    assert.true(undoing.redo())
    assert.strictEqual(text.steps, 2)
  })

  test('the keys of a title are one step, and a different slide ends the undo of the text', function (assert) {
    const { map, slides, text, undoing, type } = deck()
    type()
    for (const title of ['S', 'Sh', 'Ship']) slides.map.set('title', title)
    type()
    undoing.opened()
    assert.true(undoing.undo())
    assert.deepEqual([text.steps, map.get('title')], [2, undefined])
    assert.false(undoing.undo())
  })

  test('an undo of the slides from the message leaves the text', function (assert) {
    const { map, slides, text, undoing, type } = deck()
    slides.step(() => slides.map.set('a', 1))
    type()
    slides.undo()
    assert.strictEqual(map.get('a'), undefined)
    assert.true(undoing.undo())
    assert.strictEqual(text.steps, 0)
    assert.false(undoing.undo())
  })
})
