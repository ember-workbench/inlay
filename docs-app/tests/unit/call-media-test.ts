import { module, test } from 'qunit'
import { readMedia } from 'docs-app/demos/call'

module('Unit | demo | readMedia', function () {
  test('it reads the two booleans that a peer sent', function (assert) {
    assert.deepEqual(readMedia({ camera: false, microphone: true }), {
      camera: false,
      microphone: true,
    })
  })

  test('a remote value is not trusted: a value that is not a boolean is not said', function (assert) {
    assert.strictEqual(readMedia(undefined), undefined)
    assert.strictEqual(readMedia('off'), undefined)
    assert.deepEqual(readMedia({ camera: 'no', microphone: 0 }), {
      camera: undefined,
      microphone: undefined,
    })
  })
})
