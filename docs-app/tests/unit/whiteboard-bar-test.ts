import { module, test } from 'qunit'
import { barPlace } from 'docs-app/components/demo/whiteboard-bar'

const board = { left: 0, top: 0, right: 400, bottom: 500 }
const bar = { width: 240, height: 44 }
const node = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 100 })

module('Unit | the bar of the whiteboard', function () {
  test('it is below the node, and above the node near the bottom of the board', function (assert) {
    assert.deepEqual(barPlace(board, node(150, 100), bar), { side: 'bottom', shift: 0 })
    assert.deepEqual(barPlace(board, node(150, 341), bar), { side: 'top', shift: 0 })
    // 60px is the smallest space: 8 + 44 + 8.
    assert.deepEqual(barPlace(board, node(150, 340), bar), { side: 'bottom', shift: 0 })
  })

  test('it stays below a node that has no space above and below', function (assert) {
    const tall = { left: 150, right: 250, top: 10, bottom: 490 }
    assert.deepEqual(barPlace(board, tall, bar), { side: 'bottom', shift: 0 })
  })

  test('it moves to the side to stay on the board', function (assert) {
    assert.deepEqual(barPlace(board, node(0, 100), bar), { side: 'bottom', shift: 78 })
    assert.deepEqual(barPlace(board, node(300, 100), bar), { side: 'bottom', shift: -78 })
  })
})
