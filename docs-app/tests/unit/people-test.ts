import { module, test } from 'qunit'
import type { PresenceAwareness } from '@inlay-ts/core'
import { initialOf, peopleOf } from 'docs-app/components/demo/people'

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

  // Decision 14 of docs/design/meet-present: on the meet page, the call of a person is a
  // connection of the room too, with a different colour and a `call` field. Each connection of
  // the person writes the id of the person in the meeting (`person`), so that id is the person.
  // The colour is the colour of the documents of the person.
  test('a person with a document connection and a call connection shows one time', function (assert) {
    const call = { peer: 'p' }
    const states = new Map<number, unknown>([
      [1, { user: ana('c1'), person: 'ana' }],
      [2, { user: { id: 'c2', name: 'Ana', color: '#047857' }, person: 'ana', call }],
      [3, { user: { id: 'c3', name: 'Chidi', color: '#047857' }, person: 'chidi', call }],
      [4, { user: { id: 'c4', name: 'Ben', color: '#047857' }, person: 'ben', call }],
      [5, { user: { id: 'c5', name: 'Chidi', color: '#38bdf8' }, person: 'chidi' }],
      [6, { user: ben('c6'), person: 'ben' }],
    ])
    const people = peopleOf({
      clientId: 1,
      getStates: () => states,
    } as unknown as PresenceAwareness)
    assert.deepEqual(
      people.map(({ name, color }) => [name, color]),
      [
        ['Ana', '#1d4ed8'],
        ['Chidi', '#38bdf8'],
        ['Ben', '#b91c1c'],
      ],
    )
  })

  test('the initial of a name is a whole character', function (assert) {
    assert.deepEqual([' ana', '🚀 Rocket', ''].map(initialOf), ['A', '🚀', ''])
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
