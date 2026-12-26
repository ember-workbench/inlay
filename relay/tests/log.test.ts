// What the relay writes to a log: a mark in place of the name of a room, and an error without values.
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { inspect } from 'node:util'
import { forLog, roomMark } from '../src/log.ts'

const shown = (error: unknown) => inspect(forLog(error), { depth: null, showHidden: true })

describe('the mark of a room', () => {
  it('is the start of the SHA-256 of the name, so an operator can make it from the name', () => {
    // printf %s inlay-demo:abcd1234 | sha256sum | cut -c1-12
    assert.equal(roomMark('inlay-demo:abcd1234'), '359566b16391')
    assert.notEqual(roomMark('inlay-demo:abcd1235'), roomMark('inlay-demo:abcd1234'))
  })
})

describe('an error for a log', () => {
  it('has the code and the names of an error of Postgres, and no value', () => {
    const error = Object.assign(new Error('invalid input syntax for type uuid: "Weekly"'), {
      severity: 'ERROR',
      code: '22P02',
      table: 'cards',
      constraint: undefined,
      detail: 'Failing row contains (Weekly).',
      where: 'JSON data, line 1: {"title":"Weekly',
    })
    const line = shown(error)
    assert.match(line, /^Error: Postgres refused a statement: 22P02, cards\n +at .*log\.test\.ts/)
    assert.ok(!line.includes('Weekly'), line)
  })

  it('keeps the name, the text, the code and the cause of each other error, and no more', () => {
    const cause = Object.assign(new Error('refused'), { code: 'ECONNREFUSED', Key: 'abcd1234/e' })
    const error = Object.assign(new TypeError('fetch failed', { cause }), { Key: 'abcd1234/e' })
    const line = shown(error)
    assert.match(line, /^TypeError: fetch failed\n +at .*log\.test\.ts/)
    assert.match(line, /Error: refused\n[^]*ECONNREFUSED/)
    assert.ok(!line.includes('abcd1234'), line)
  })

  it('gives a value that is not an error as it is', () => {
    assert.equal(forLog('stopped'), 'stopped')
    assert.equal(forLog(undefined), undefined)
  })
})
