import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { checkAwareness, MAX_AWARENESS_BYTES } from '../src/relay.ts'

type State = Parameters<typeof checkAwareness>[1]

describe('checkAwareness', () => {
  const user = { id: 'connection' }

  it('gives the state with the id of the connection', () => {
    const state = { user: { id: 'ana', name: 'Ana', color: '#1D4ed8' }, view: { slide: 2 } }
    assert.deepEqual(checkAwareness(user, state), {
      ...state,
      user: { ...state.user, id: 'connection' },
    })
    assert.equal(checkAwareness(null, state), state)
  })

  it('gives a state with no user as it is', () => {
    const state = { view: 1 }
    assert.equal(checkAwareness(user, state), state)
  })

  it('refuses a user that is not an object, and a colour that is not a hex colour', () => {
    const users: State[string][] = [
      null,
      'ana',
      5,
      ['ana'],
      { color: 'red' },
      { color: ['#fff'] },
      { color: null },
      { color: '#ffff' },
    ]
    for (const wrong of users)
      assert.equal(checkAwareness(user, { user: wrong }), false, JSON.stringify(wrong))
    assert.notEqual(checkAwareness(user, { user: { color: '#fff' } }), false)
  })

  it('counts the bytes of the JSON, not the characters', () => {
    const most = MAX_AWARENESS_BYTES - '{"a":""}'.length
    assert.notEqual(checkAwareness(user, { a: 'x'.repeat(most) }), false)
    assert.equal(checkAwareness(user, { a: 'x'.repeat(most + 1) }), false)
    assert.equal(checkAwareness(user, { a: 'é'.repeat(most / 2 + 1) }), false)
  })
})
