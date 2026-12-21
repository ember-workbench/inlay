import { module, test } from 'qunit'
import type { PresenceAwareness } from '@inlay-ts/core'
import { peopleOf } from 'docs-app/components/demo/people'

const awareness = (states: [number, unknown][]) =>
  ({
    clientId: 1,
    getStates: () => new Map(states.map(([id, user]) => [id, { user }])),
  }) as unknown as PresenceAwareness

const ana = (id: string) => ({ id, name: 'Ana', color: '#1d4ed8' })
const ben = (id: string) => ({ id, name: 'Ben', color: '#b91c1c' })

module('Unit | demo | peopleOf', function () {
  test('a person shows one time, the user of this client first', function (assert) {
    const people = peopleOf(
      awareness([
        [2, ben('b')],
        [1, ana('a')],
        [3, ben('b')],
      ]),
    )
    assert.deepEqual(
      people.map(person => person.name),
      ['Ana', 'Ben'],
    )
  })

  // The relay gives each connection its own user id, and a person has one connection for each
  // open document of a meeting.
  test('a person with one id for each connection shows one time', function (assert) {
    const people = peopleOf(
      awareness([
        [1, ana('c1')],
        [2, ana('c2')],
        [3, ben('c3')],
        [4, ben('c4')],
        [5, ana('c5')],
      ]),
    )
    assert.deepEqual(
      people.map(person => person.name),
      ['Ana', 'Ben'],
    )
  })

  test('two people with the same name and different colours show as two', function (assert) {
    const people = peopleOf(
      awareness([
        [1, { id: 'c1', name: 'Guest', color: '#1d4ed8' }],
        [2, { id: 'c2', name: 'Guest', color: '#b91c1c' }],
      ]),
    )
    assert.strictEqual(people.length, 2)
  })
})
