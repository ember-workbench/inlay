import { describe, expect, it } from 'vitest'
import {
  cursors,
  peopleHere,
  selections,
  setCursor,
  setSelection,
  setView,
  setWriting,
  views,
  writers,
} from '../src/index.ts'
import type { JsonObject, JsonValue, PresenceAwareness } from '../src/index.ts'

/** An awareness with the local client `me` and the remote states `peers`. */
function awareness(peers: Record<string, JsonObject> = {}): PresenceAwareness & {
  local: JsonObject
} {
  const local: JsonObject = { user: { id: 'me', name: 'Me', color: '#123456' } }
  return {
    clientId: 'me',
    local,
    setLocalStateField(field: string, value: JsonValue) {
      local[field] = value
    },
    getStates: () => new Map([['me', local], ...Object.entries(peers)]),
    onChange: () => () => undefined,
  }
}

const ben = { id: 'ben', name: 'Ben', color: '#1d4ed8' }

describe('presence', () => {
  it('writes the local selection and view, and null removes them', () => {
    const a = awareness()
    setSelection(a, { kind: 'outline', ids: ['p'] })
    setView(a, { slide: 's2' })
    expect(a.local['selection']).toEqual({ kind: 'outline', ids: ['p'] })
    expect(a.local['view']).toEqual({ slide: 's2' })
    setSelection(a, null)
    expect(a.local['selection']).toBeNull()
  })

  it('reads the selection of each remote client, not the local one (FR-14)', () => {
    const a = awareness({
      c1: { user: ben, selection: { kind: 'outline', ids: ['p', 'q'] } },
      c2: { user: { id: 'chi', name: 'Chi', color: '#0f766e' }, selection: { field: 'title' } },
      c3: { user: ben },
    })
    setSelection(a, { kind: 'outline', ids: ['x'] })
    expect(selections(a)).toEqual([
      { clientId: 'c1', user: ben, value: { kind: 'outline', ids: ['p', 'q'] } },
      {
        clientId: 'c2',
        user: { id: 'chi', name: 'Chi', color: '#0f766e' },
        value: { field: 'title' },
      },
    ])
  })

  it('ignores remote states that are not valid, and a color that is not a hex color', () => {
    const a = awareness({
      c1: { selection: { field: 'title' } },
      c2: { user: { id: 'x', name: 3 }, selection: { field: 'title' } },
      c3: { user: ben, selection: { kind: 'outline', ids: 'p' } },
      c4: { user: ben, selection: { field: 7 } },
      c5: { user: { ...ben, color: 'url(evil)' }, selection: { field: 'title' } },
    })
    expect(selections(a)).toEqual([
      { clientId: 'c5', user: { ...ben, color: '#6b7280' }, value: { field: 'title' } },
    ])
  })

  it('reads the view of each remote client', () => {
    const a = awareness({ c1: { user: ben, view: { slide: 's3' } }, c2: { user: ben } })
    expect(views(a)).toEqual([{ clientId: 'c1', user: ben, value: { slide: 's3' } }])
  })

  it('writes the local cursor, and reads the valid cursor of each remote client', () => {
    const a = awareness({
      c1: { user: ben, cursor: { x: 10, y: 20, drag: { n1: { x: 1, y: 2 }, n2: { x: 'no' } } } },
      c2: { user: ben, cursor: { x: 'left', y: 0 } },
      c3: { user: ben, cursor: null },
      c4: { cursor: { x: 1, y: 1 } },
    })
    setCursor(a, { x: 3, y: 4 })
    expect(a.local['cursor']).toEqual({ x: 3, y: 4 })
    expect(cursors(a)).toEqual([
      { clientId: 'c1', user: ben, value: { x: 10, y: 20, drag: { n1: { x: 1, y: 2 } } } },
    ])
    setCursor(a, null)
    expect(a.local['cursor']).toBeNull()
  })
})

describe('the people of a document', () => {
  it('gives each person one time, the local person first, with the id of `person`', () => {
    const a = awareness({
      c1: { user: { ...ben, id: 'connection-1' }, person: 'ben' },
      c2: { user: { ...ben, id: 'connection-2' }, person: 'ben' },
      c3: { user: { id: 'chi', name: 'Chi', color: 'red' } },
      c4: { person: 'nobody' },
    })
    a.setLocalStateField('person', 'ana')
    expect(peopleHere(a)).toEqual([
      { id: 'ana', name: 'Me', color: '#123456' },
      ben,
      { id: 'chi', name: 'Chi', color: '#6b7280' },
    ])
  })

  it('tells who writes, not the local person', () => {
    const a = awareness({
      c1: { user: ben, writing: true },
      c2: { user: { ...ben, id: 'chi', name: 'Chi' }, writing: 'yes' },
    })
    setWriting(a, true)
    expect(a.local['writing']).toBe(true)
    expect(writers(a).map(person => person.name)).toEqual(['Ben'])
    setWriting(a, false)
    expect(a.local['writing']).toBeNull()
  })
})
