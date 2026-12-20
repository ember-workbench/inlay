import { module, test } from 'qunit'
import { RELAY_URL, relayHttpUrl, relayUrl } from 'docs-app/demos/room'

module('Unit | relayUrl', function () {
  test('gives the demo relay with no relay in the query', function (assert) {
    assert.strictEqual(relayUrl(''), RELAY_URL)
    assert.strictEqual(relayUrl('?relay='), RELAY_URL)
  })

  test('accepts a relay on this computer', function (assert) {
    for (const local of [
      'ws://localhost:8080',
      'ws://127.0.0.1:8080',
      'ws://[::1]:8080',
      'wss://localhost',
    ]) {
      assert.strictEqual(relayUrl(`?relay=${encodeURIComponent(local)}`), local)
    }
  })

  // A link to a demo page must not send the room and the call of a person to a server of an
  // other person.
  test('refuses a relay on an other host', function (assert) {
    for (const other of [
      'wss://relay.example.com',
      'ws://relay.example.com',
      'wss://localhost.example.com',
      'wss://example.com/localhost',
      'wss://localhost@example.com',
      'wss://user:secret@localhost',
      'https://localhost',
      'localhost:8080',
      'not a url',
    ]) {
      assert.strictEqual(relayUrl(`?relay=${encodeURIComponent(other)}`), RELAY_URL, other)
    }
  })
})

module('Unit | relayHttpUrl', function () {
  test('gives the web address of the relay of the WebSocket', function (assert) {
    assert.strictEqual(
      relayHttpUrl('wss://inlay-relay.ember-workbench.dev'),
      'https://inlay-relay.ember-workbench.dev',
    )
    assert.strictEqual(relayHttpUrl('ws://localhost:8080/ws'), 'http://localhost:8080')
    assert.strictEqual(relayHttpUrl('wss://relay.example.org/'), 'https://relay.example.org')
  })
})
