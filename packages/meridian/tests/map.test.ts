import { describe, expect, it, vi } from 'vitest'
import { MemoryAwareness, MemoryMap, records, views } from '@inlay-ts/core'
import type { JsonObject } from '@inlay-ts/core'
import {
  cameraOn,
  cameraWriter,
  drawSync,
  isUserMove,
  readCamera,
  sameCamera,
} from '../src/index.ts'
import type { StoredFeature } from '../src/index.ts'

const ID1 = '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e61'
const ID2 = '0b5e9c1e-6d1f-4c39-9a0e-1f2b3c4d5e62'

const point = (id: string, lng = 10, lat = 20): StoredFeature => ({
  id,
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { mode: 'point' },
})

describe('drawSync', () => {
  it('writes each finished feature as one record, and gives them back for @features (FR-10)', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map, { origin: 'ana' })
    sync.onChange([point(ID1), point(ID2, 1, 2)])
    expect(
      map
        .all()
        .map(record => record.id)
        .sort(),
    ).toEqual([ID1, ID2])
    expect(sync.features()).toEqual([point(ID1), point(ID2, 1, 2)])
  })

  it('does not write a feature in progress, or the helper points of terra-draw', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map)
    const drawing = {
      ...point(ID1),
      properties: { mode: 'polygon', currentlyDrawing: true },
    }
    const helper = { ...point(ID2), properties: { mode: 'select', selectionPoint: true } }
    sync.onChange([drawing, helper])
    expect(map.all()).toEqual([])
  })

  it('drops the selected and edited flags of terra-draw', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map)
    sync.onChange([{ ...point(ID1), properties: { mode: 'point', selected: true, edited: true } }])
    expect(sync.features()).toEqual([point(ID1)])
  })

  it('updates a moved feature, and removes a feature that the user deleted', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map)
    sync.onChange([point(ID1), point(ID2)])
    sync.onChange([point(ID1, 30, 40)])
    expect(sync.features()).toEqual([point(ID1, 30, 40)])
  })

  it('does not remove a remote feature that Draw did not show yet', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map)
    sync.onChange([point(ID1)])
    map.put({ id: ID2, geometry: point(ID2).geometry, properties: { mode: 'point' } }, {}, 'ben')
    sync.onChange([point(ID1)])
    expect(sync.features().map(feature => feature.id)).toEqual([ID1, ID2])
  })

  it('tells the app about remote changes only', () => {
    const map = records(new MemoryMap())
    const sync = drawSync(map)
    const seen: number[] = []
    sync.subscribe(() => seen.push(sync.features().length))
    sync.onChange([point(ID1)])
    sync.add(point(ID2))
    expect(seen).toEqual([])
    map.remove(ID1, 'ben')
    expect(seen).toEqual([1])
  })

  it('ignores a remote record that is not a valid feature (the document is not trusted)', () => {
    const map = new MemoryMap()
    const base = { rank: 'V', parent: null, properties: { mode: 'point' } }
    const bad: (JsonObject & { id: string })[] = [
      { ...base, id: 'short-id', geometry: { type: 'Point', coordinates: [1, 2] } },
      { ...base, id: ID1, geometry: { type: 'Point', coordinates: [500, 2] } },
      { ...base, id: ID1, geometry: { type: 'Point', coordinates: ['1', 2] } },
      { ...base, id: ID1, geometry: { type: 'Circle', coordinates: [1, 2] } },
      { ...base, id: ID1, geometry: { type: 'LineString', coordinates: [[1, 2]] } },
      {
        ...base,
        id: ID1,
        geometry: { type: 'Point', coordinates: [1, 2] },
        properties: { mode: 'x' },
      },
    ]
    const sync = drawSync(records(map))
    for (const record of bad) {
      map.set(record.id, record)
      expect(sync.features()).toEqual([])
      map.delete(record.id)
    }
    map.set(ID2, {
      ...base,
      id: ID2,
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 0],
          ],
        ],
      },
      properties: { mode: 'polygon', label: 'Park', style: 'evil', selected: true },
    })
    expect(sync.features()).toEqual([
      {
        id: ID2,
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [0, 0],
              [1, 0],
              [1, 1],
              [0, 0],
            ],
          ],
        },
        properties: { mode: 'polygon', label: 'Park' },
      },
    ])
  })
})

describe('the geometry of a remote record', () => {
  const base = { rank: 'V', parent: null, properties: { mode: 'polygon' } }
  const ring = (length: number): number[][] => Array.from({ length }, (_, at) => [at % 90, 0])

  /** The geometries that `features()` gives for one record with `geometry`. */
  function read(geometry: JsonObject | null | string): unknown[] {
    const map = new MemoryMap()
    map.set(ID1, { ...base, id: ID1, geometry })
    return drawSync(records(map))
      .features()
      .map(feature => feature.geometry)
  }

  it('ignores a geometry that is not an object', () => {
    expect(read(null)).toEqual([])
    expect(read('Point')).toEqual([])
    const map = new MemoryMap()
    map.set(ID1, { ...base, id: ID1 })
    expect(drawSync(records(map)).features()).toEqual([])
  })

  it('keeps a LineString of 2 positions, and of the most positions', () => {
    const short = { type: 'LineString', coordinates: ring(2) }
    const long = { type: 'LineString', coordinates: ring(10_000) }
    expect(read(short)).toEqual([short])
    expect(read(long)).toEqual([long])
  })

  it('ignores a LineString with too many positions', () => {
    expect(read({ type: 'LineString', coordinates: ring(10_001) })).toEqual([])
  })

  it('ignores a Polygon that has coordinates that are not an array of rings', () => {
    expect(read({ type: 'Polygon', coordinates: 'rings' })).toEqual([])
    expect(read({ type: 'Polygon', coordinates: { length: 1 } })).toEqual([])
  })

  it('ignores a Polygon with no ring', () => {
    expect(read({ type: 'Polygon', coordinates: [] })).toEqual([])
  })

  it('ignores a Polygon with a ring of less than 4 positions', () => {
    expect(read({ type: 'Polygon', coordinates: [ring(4), ring(3)] })).toEqual([])
  })

  it('keeps a Polygon with the most positions, and ignores a larger one', () => {
    const most = { type: 'Polygon', coordinates: [ring(6_000), ring(4_000)] }
    expect(read(most)).toEqual([most])
    expect(read({ type: 'Polygon', coordinates: [ring(6_000), ring(4_001)] })).toEqual([])
  })

  it('ignores the rings of a Polygon under a different type', () => {
    expect(read({ type: 'LineString', coordinates: [ring(4)] })).toEqual([])
    expect(read({ type: 'Point', coordinates: [ring(4)] })).toEqual([])
    expect(read({ type: 'Polygon', coordinates: ring(4) })).toEqual([])
    expect(read({ type: 'Polygon', coordinates: [0, 0] })).toEqual([])
  })
})

describe('the camera', () => {
  const camera = { lng: 2.35, lat: 48.85, zoom: 11, bearing: 0, pitch: 0 }

  it('reads a valid camera from a remote view, and refuses others', () => {
    expect(readCamera(camera)).toEqual(camera)
    expect(readCamera({ ...camera, zoom: 'x' })).toBeNull()
    expect(readCamera({ ...camera, lat: 95 })).toBeNull()
    expect(readCamera({ slide: 'a' })).toBeNull()
    expect(readCamera(null)).toBeNull()
  })

  it('compares two cameras with a small tolerance', () => {
    expect(sameCamera(camera, { ...camera, lng: 2.3500001 })).toBe(true)
    expect(sameCamera(camera, { ...camera, zoom: 12 })).toBe(false)
  })

  it('a move with an original event is a move of the user', () => {
    expect(isUserMove({ originalEvent: new Event('wheel') })).toBe(true)
    expect(isUserMove({ originalEvent: undefined })).toBe(false)
    expect(isUserMove({})).toBe(false)
  })

  it('writes the camera to the view at most 10 times each second, and the last one wins (FR-11)', () => {
    vi.useFakeTimers()
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const writes: unknown[] = []
    ana.onChange(() => writes.push(ana.getStates().get('local')?.['view']))
    const write = cameraWriter(ana)
    for (let i = 0; i < 20; i++) write({ ...camera, zoom: i })
    expect(writes).toHaveLength(1)
    vi.advanceTimersByTime(100)
    expect(writes).toHaveLength(2)
    expect(writes.at(-1)).toEqual({ ...camera, zoom: 19 })
    vi.advanceTimersByTime(1000)
    expect(writes).toHaveLength(2)
    const ben = new MemoryAwareness({ id: 'ben', name: 'Ben', color: '#b91c1c' })
    ben.peer('ana', ana.getStates().get('local')!)
    expect(views(ben).map(peer => readCamera(peer.value))).toEqual([{ ...camera, zoom: 19 }])
    vi.useRealTimers()
  })
})

describe('cameraWriter, in a listener of its own writes', () => {
  it('does not write again at once, so a follower that writes on each change stops', () => {
    vi.useFakeTimers()
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const write = cameraWriter(ana)
    let writes = 0
    ana.onChange(() => {
      writes++
      write({ lng: 1, lat: 2, zoom: 3, bearing: 0, pitch: 0 })
    })
    write({ lng: 1, lat: 2, zoom: 3, bearing: 0, pitch: 0 })
    expect(writes).toBe(1)
    write.cancel()
    vi.useRealTimers()
  })
})

describe('cameraOn', () => {
  const camera = { lng: 0, lat: 0, zoom: 12, bearing: 10, pitch: 0 }
  const size = { width: 600, height: 400 }
  const area = (side: number): Pick<StoredFeature, 'geometry'> => ({
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [10, 0],
          [10 + side, 0],
          [10 + side, side],
          [10, 0],
        ],
      ],
    },
  })

  it('puts a point at the centre, with the zoom and the bearing of the camera', () => {
    const on = cameraOn(point(ID1, -123.12, 49.29), camera, size)
    expect(on).toEqual({ ...camera, lng: -123.12, lat: expect.closeTo(49.29, 6) as number })
  })

  it('keeps the zoom for a small feature, and shows all of a large feature', () => {
    expect(cameraOn(area(0.01), camera, size).zoom).toBe(12)
    const { lng, lat, zoom } = cameraOn(area(10), camera, size)
    expect(lng).toBe(15)
    expect(lat).toBeCloseTo(5, 1)
    // 10 degrees of 360 are not more than 60% of the smaller side.
    expect((10 / 360) * 512 * 2 ** zoom).toBeLessThanOrEqual(400 * 0.6)
    expect((10 / 360) * 512 * 2 ** zoom).toBeGreaterThan(400 * 0.55)
  })
})
