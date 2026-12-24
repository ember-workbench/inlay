import { describe, expect, it, vi } from 'vitest'
import { MemoryMap, records } from '@inlay-ts/core'
import type { JsonObject, JsonValue } from '@inlay-ts/core'
import { drawSync, readCamera } from '../src/index.ts'

const ID = '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e61'
const point = { type: 'Point', coordinates: [1, 2] }

/** The feature that `features()` gives for one record of a peer, or undefined for none. */
function read(fields: { geometry?: unknown; properties?: unknown }) {
  const map = new MemoryMap()
  const record = { id: ID, rank: 'V', parent: null, geometry: point, properties: { mode: 'point' } }
  map.set(ID, { ...record, ...fields } as unknown as JsonObject)
  return drawSync(records(map)).features()[0]
}

describe('a position of a remote record', () => {
  const at = (coordinates: unknown) => read({ geometry: { type: 'Point', coordinates } })?.geometry

  it.each([
    ['an altitude', [1, 2, 3]],
    ['the largest values', [180, 90]],
    ['the smallest values', [-180, -90]],
  ])('keeps a position with %s', (_, coordinates) =>
    expect(at(coordinates)).toEqual({ type: 'Point', coordinates }),
  )

  it.each([
    ['a text', '12'],
    ['no array', { 0: 1, 1: 2, length: 2 }],
    ['one number', [1]],
    ['four numbers', [1, 2, 3, 4]],
    ['a large latitude', [1, 90.1]],
    ['a large longitude', [180.1, 2]],
    ['a text as the altitude', [1, 2, '3']],
    ['an altitude with no end', [1, 2, Infinity]],
    ['no longitude', [null, 2]],
  ])('ignores %s', (_, coordinates) => expect(at(coordinates)).toBeUndefined())
})

describe('the properties of a remote record', () => {
  const properties = (value: unknown) => read({ properties: value })?.properties

  it.each([
    ['null', null],
    ['nothing', undefined],
    ['a text', 'point'],
    ['no mode', {}],
    ['a mode in a list', { mode: ['point'] }],
    ['the name of an inherited property', { mode: 'constructor' }],
  ])('ignores a feature with %s', (_, value) => expect(properties(value)).toBeUndefined())

  it('keeps a label of 200 characters, and drops a longer one and one that is not text', () => {
    const label = 'a'.repeat(200)
    expect(properties({ mode: 'point', label })).toEqual({ mode: 'point', label })
    expect(properties({ mode: 'point', label: `${label}a` })).toEqual({ mode: 'point' })
    expect(properties({ mode: 'point', label: ['a'] })).toEqual({ mode: 'point' })
  })

  it('keeps a radius that is a finite number, and drops others', () => {
    const circle = { mode: 'circle', radiusKilometers: 1.5 }
    expect(properties(circle)).toEqual(circle)
    for (const radiusKilometers of [Infinity, NaN, '1.5', null])
      expect(properties({ mode: 'circle', radiusKilometers })).toEqual({ mode: 'circle' })
  })
})

describe('the writes of Draw', () => {
  const feature = (properties: JsonObject = { mode: 'point' }, coordinates = [1, 2]) => ({
    id: ID,
    type: 'Feature' as const,
    geometry: { type: 'Point', coordinates },
    properties,
  })
  function setup() {
    const map = records(new MemoryMap())
    const sync = drawSync(map, { origin: 'ana' })
    return { map, sync, patch: vi.spyOn(map, 'patch'), remove: vi.spyOn(map, 'remove') }
  }

  it('writes nothing for a feature that did not change', () => {
    const { sync, patch } = setup()
    sync.add(feature())
    sync.add(feature())
    expect(patch).not.toHaveBeenCalled()
  })

  it('writes a new label with the same geometry, and a move with the same label', () => {
    const { sync, patch } = setup()
    sync.add(feature())
    sync.add(feature({ mode: 'point', label: 'Park' }))
    sync.add(feature({ mode: 'point', label: 'Park' }, [3, 4]))
    expect(patch).toHaveBeenCalledTimes(2)
    expect(sync.features()).toEqual([feature({ mode: 'point', label: 'Park' }, [3, 4])])
  })

  it('writes a feature to a record of a peer that has no geometry and no properties', () => {
    const { map, sync } = setup()
    map.put({ id: ID }, {}, 'ben')
    sync.add(feature())
    expect(sync.features()).toEqual([feature()])
  })

  it('ignores a feature that is not valid, and does not remove a feature with a number as id', () => {
    const { map, sync, remove } = setup()
    sync.onChange([feature({ mode: 'other' }), { ...feature(), id: 7 }])
    expect(map.all()).toEqual([])
    sync.onChange([])
    expect(remove).not.toHaveBeenCalled()
  })

  it('does not remove a feature that a peer removed first', () => {
    const { map, sync, remove } = setup()
    sync.onChange([feature()])
    map.remove(ID, 'ben')
    remove.mockClear()
    sync.onChange([])
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('each value of the camera of a peer', () => {
  const camera = { lng: 2.35, lat: 48.85, zoom: 11, bearing: 0, pitch: 0 }
  const limits: [keyof typeof camera, number, number][] = [
    ['lng', -1e4, 1e4],
    ['lat', -90, 90],
    ['zoom', 0, 30],
    ['bearing', -1e4, 1e4],
    ['pitch', 0, 90],
  ]

  it.each(limits)('%s is a number from %d to %d', (key, min, max) => {
    const withValue = (value: JsonValue | undefined) => readCamera({ ...camera, [key]: value })
    expect(withValue(min)).toEqual({ ...camera, [key]: min })
    expect(withValue(max)).toEqual({ ...camera, [key]: max })
    for (const wrong of [min - 0.1, max + 0.1, NaN, '1', null, undefined])
      expect(withValue(wrong)).toBeNull()
  })

  it('is not a camera when the view is no object', () => {
    for (const value of [null, undefined, 'camera', 5]) expect(readCamera(value)).toBeNull()
  })

  it('gives a new object with only the values of a camera', () => {
    const view = { ...camera, slide: 'a' }
    expect(readCamera(view)).toEqual(camera)
    expect(readCamera(camera)).not.toBe(camera)
  })
})
