import { module, test } from 'qunit'
import { inkOn } from 'docs-app/components/demo/ink-on'

module('Unit | the ink on the colour of a person', function () {
  test('it is dark on a light colour, and white on a dark one', function (assert) {
    assert.strictEqual(inkOn('#34d399'), '#0b1215')
    assert.strictEqual(inkOn('#fbbf24'), '#0b1215')
    assert.strictEqual(inkOn('#8f5f14'), '#ffffff')
    assert.strictEqual(inkOn('#1d4ed8'), '#ffffff')
  })
})
