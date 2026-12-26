import { module, test } from 'qunit'
import { dayAndTime, roomEnd, roomNote } from 'docs-app/components/demo/meet-left'

const HOUR = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 26, 18)

// The rule of relay/src/rooms.ts and relay/src/codes.ts.
module('Unit | meet left', function () {
  test('a room with no time closes 24 hours after it opened', function (assert) {
    const opened = NOW - 2 * HOUR
    assert.strictEqual(roomEnd({ opened, plannedEnd: undefined }, NOW), opened + 24 * HOUR)
  })

  test('a planned meeting keeps its room until 24 hours after its end, or after the opening', function (assert) {
    const opened = NOW - 2 * HOUR
    const later = NOW + 48 * HOUR
    assert.strictEqual(roomEnd({ opened, plannedEnd: later }, NOW), later + 24 * HOUR)
    const past = NOW - 50 * HOUR
    assert.strictEqual(roomEnd({ opened, plannedEnd: past }, NOW), opened + 24 * HOUR)
  })

  test('a room of before, with no opening time, says a time only when it is certain', function (assert) {
    const later = NOW + HOUR
    assert.strictEqual(roomEnd({ opened: undefined, plannedEnd: later }, NOW), later + 24 * HOUR)
    assert.strictEqual(roomEnd({ opened: undefined, plannedEnd: NOW - HOUR }, NOW), undefined)
    assert.strictEqual(roomEnd({ opened: undefined, plannedEnd: undefined }, NOW), undefined)
  })

  test('the note has the day and the time, or the rule', function (assert) {
    assert.strictEqual(dayAndTime(NOW, 'America/Edmonton'), 'Sat Dec 26, 11:00 AM')
    assert.strictEqual(roomNote(NOW, false), `The room is open until ${dayAndTime(NOW)}.`)
    assert.strictEqual(roomNote(undefined, false), 'The room closes 24 hours after it opened.')
    assert.true(roomNote(NOW, true).startsWith('The room is closed'))
  })
})
