// @inlay-ts/meridian: co-edited Meridian maps (FR-10, FR-11). Each GeoJSON feature of Meridian
// Draw is a record of `records:map`, so changes of two different features merge. The camera of
// each person goes to the awareness field `view`, for follow. The binding types Meridian
// structurally, so it has no runtime dependency on Meridian.
import { setView } from '@inlay-ts/core'
import type { DocRecord, JsonObject, JsonValue, PresenceAwareness, Records } from '@inlay-ts/core'

type Position = number[]

/** The geometries that the document keeps. */
export type MapGeometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'Polygon'; coordinates: Position[][] }

/** A GeoJSON feature of Meridian Draw (terra-draw). `properties.mode` is the mode that made it. */
export interface MapFeature {
  id?: string | number
  type: 'Feature'
  geometry: { type: string; coordinates: unknown }
  properties: { [key: string]: unknown }
}

/** A feature as the document keeps it, and as `features()` gives it to `@features` of Draw. */
export type StoredFeature = {
  id: string
  type: 'Feature'
  geometry: MapGeometry
  properties: JsonObject
}

/** The modes of terra-draw that make a feature. */
const MODES = new Set(['point', 'linestring', 'polygon', 'rectangle', 'circle', 'freehand'])

/** terra-draw marks a feature in progress, and its helper points, with these properties. */
const TRANSIENT = [
  'currentlyDrawing',
  'selectionPoint',
  'midPoint',
  'coordinatePoint',
  'closingPoint',
  'snappingPoint',
]

/** The most positions in one feature. A larger feature from a peer is ignored. */
const MAX_POSITIONS = 10_000

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null
}

function isPosition(value: unknown): value is Position {
  if (!Array.isArray(value) || value.length < 2 || value.length > 3) return false
  const [lng, lat] = value as unknown[]
  return (
    value.every(n => typeof n === 'number' && Number.isFinite(n)) &&
    Math.abs(lng as number) <= 180 &&
    Math.abs(lat as number) <= 90
  )
}

function isLine(value: unknown, min: number): value is Position[] {
  return Array.isArray(value) && value.length >= min && value.every(isPosition)
}

/** True for the rings of a Polygon: one or more rings, each of 4 or more positions. */
function isRings(value: unknown): value is Position[][] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(ring => isLine(ring, 4)) &&
    (value as Position[][]).reduce((sum, ring) => sum + ring.length, 0) <= MAX_POSITIONS
  )
}

/** True for the positions of a LineString. */
function isLineString(value: unknown): value is Position[] {
  return isLine(value, 2) && value.length <= MAX_POSITIONS
}

/** The geometry, when it is a valid Point, LineString or Polygon. A peer is not trusted. */
function readGeometry(value: unknown): MapGeometry | null {
  if (!isObject(value)) return null
  const { type, coordinates } = value as { type?: unknown; coordinates?: unknown }
  if (type === 'Point' && isPosition(coordinates)) return { type, coordinates }
  if (type === 'LineString' && isLineString(coordinates)) return { type, coordinates }
  if (type === 'Polygon' && isRings(coordinates)) return { type, coordinates }
  return null
}

const isMode = (mode: unknown): mode is string => typeof mode === 'string' && MODES.has(mode)

const isLabel = (label: unknown): label is string =>
  typeof label === 'string' && label.length <= 200

/** The properties that the document keeps: the mode, a label, and the radius of a circle. */
function readProperties(value: unknown): JsonObject | null {
  if (!isObject(value)) return null
  const { mode, label, radiusKilometers } = value as Record<string, unknown>
  if (!isMode(mode)) return null
  const properties: JsonObject = { mode }
  if (isLabel(label)) properties['label'] = label
  if (typeof radiusKilometers === 'number' && Number.isFinite(radiusKilometers)) {
    properties['radiusKilometers'] = radiusKilometers
  }
  return properties
}

/** The feature of a record or of Draw, with only the fields that the document keeps, or null. */
function readFeature(value: {
  id?: unknown
  geometry?: unknown
  properties?: unknown
}): StoredFeature | null {
  if (typeof value.id !== 'string' || !UUID.test(value.id)) return null
  const geometry = readGeometry(value.geometry)
  const properties = readProperties(value.properties)
  if (!geometry || !properties) return null
  return { id: value.id, type: 'Feature', geometry, properties }
}

function isTransient(feature: MapFeature): boolean {
  return TRANSIENT.some(key => Boolean(feature.properties[key]))
}

function same(a: JsonValue, b: JsonValue): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/** True when the record has the same geometry and the same properties as the feature. */
function isStored(record: DocRecord, { geometry, properties }: StoredFeature): boolean {
  return (
    same(record['geometry'] ?? null, geometry) && same(record['properties'] ?? null, properties)
  )
}

export interface DrawSyncOptions {
  /** The origin of the writes of this client. Default: a new symbol. */
  origin?: unknown
}

/** The binding of one Meridian `<Draw>` to the records of a map document. */
export interface DrawSync {
  /** The features of the document, for `@features` of `<Draw>`. A new array at each call. */
  features(): StoredFeature[]
  /** For `@onChange` of `<Draw>`: writes the finished features that changed. */
  onChange: (features: MapFeature[]) => void
  /** Adds or replaces one feature. */
  add(feature: MapFeature): void
  /** Calls `listener` after each remote change. Gives the function that stops it. */
  subscribe(listener: () => void): () => void
}

/**
 * Binds Meridian Draw to the records of a map document (FR-10). Each finished feature is one
 * record by its id (a UUID v4, as terra-draw makes). The binding never writes a feature in
 * progress or a helper point, and it drops the `selected` and `edited` flags. A remote change
 * gives a new `features()` array, and `<Draw>` changes only the features with a changed id. The
 * remote change drops the selection in Draw.
 */
export function drawSync(map: Records, options: DrawSyncOptions = {}): DrawSync {
  const origin = options.origin ?? Symbol('drawSync')
  // The ids that Draw showed. Draw can remove only these: a remote feature that Draw did not
  // show yet stays.
  const shown = new Set<string>()

  function write(value: MapFeature): void {
    const feature = readFeature(value)
    if (!feature) return
    shown.add(feature.id)
    const fields = { geometry: feature.geometry, properties: feature.properties }
    const record = map.get(feature.id)
    if (!record) map.put({ id: feature.id, ...fields }, {}, origin)
    else if (!isStored(record, feature)) map.patch(feature.id, fields, origin)
  }

  /** Removes the features that Draw showed, and that are not in `ids`. */
  function removeOthers(ids: Set<string>): void {
    for (const id of [...shown]) {
      if (ids.has(id)) continue
      shown.delete(id)
      if (map.get(id)) map.remove(id, origin)
    }
  }

  return {
    features: () =>
      map.children(null).flatMap((record: DocRecord) => {
        const feature = readFeature(record)
        return feature ? [feature] : []
      }),
    onChange: features => {
      const ids = new Set<string>()
      for (const feature of features) {
        if (isTransient(feature)) continue
        if (typeof feature.id === 'string') ids.add(feature.id)
        write(feature)
      }
      removeOthers(ids)
    },
    add: write,
    subscribe: listener =>
      map.onChange((ids, from) => {
        if (from === origin) return
        for (const id of ids) if (!map.get(id)) shown.delete(id)
        listener()
      }),
  }
}

/** The camera of a map, as `@viewState` of `<MeridianMap>` takes it. */
export type Camera = { lng: number; lat: number; zoom: number; bearing: number; pitch: number }

function finite(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function isCamera(camera: { [key in keyof Camera]: unknown }): camera is Camera {
  const { lng, lat, zoom, bearing, pitch } = camera
  return (
    finite(lng, -1e4, 1e4) &&
    finite(lat, -90, 90) &&
    finite(zoom, 0, 30) &&
    finite(bearing, -1e4, 1e4) &&
    finite(pitch, 0, 90)
  )
}

/** The camera in a view of the awareness, or null when it is not a valid camera. */
export function readCamera(value: unknown): Camera | null {
  if (!isObject(value)) return null
  const { lng, lat, zoom, bearing, pitch } = value as Record<string, unknown>
  const camera = { lng, lat, zoom, bearing, pitch }
  return isCamera(camera) ? camera : null
}

/** True when the two cameras are the same, with a small tolerance. */
export function sameCamera(a: Camera, b: Camera): boolean {
  return (['lng', 'lat', 'zoom', 'bearing', 'pitch'] as const).every(
    key => Math.abs(a[key] - b[key]) < 1e-6,
  )
}

/** The size of the world in pixels at zoom 0 (MapLibre). */
const WORLD = 512

/** The share of the map that a feature fills at most, after the map moves to it. */
const FILL = 0.6

/** The place of a latitude in the Mercator projection: 0 at the north end, 1 at the south end. */
function mercator(lat: number): number {
  const angle = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180
  return (1 - Math.log(Math.tan(angle) + 1 / Math.cos(angle)) / Math.PI) / 2
}

function positionsOf(geometry: MapGeometry): Position[] {
  if (geometry.type === 'Point') return [geometry.coordinates]
  return geometry.type === 'LineString' ? geometry.coordinates : geometry.coordinates.flat()
}

/**
 * The camera that shows a feature at the centre of a map of `size` pixels. The zoom of `camera`
 * stays, but a feature that is too large for it gets a smaller zoom.
 */
export function cameraOn(
  feature: { geometry: MapGeometry },
  camera: Camera,
  size: { width: number; height: number },
): Camera {
  const positions = positionsOf(feature.geometry)
  const lngs = positions.map(([lng = 0]) => lng)
  const ys = positions.map(([, lat = 0]) => mercator(lat))
  const [west, east] = [Math.min(...lngs), Math.max(...lngs)]
  const [north, south] = [Math.min(...ys), Math.max(...ys)]
  const wide = ((east - west) / 360) * WORLD
  const high = (south - north) * WORLD
  const fit = Math.log2(Math.min((size.width * FILL) / wide, (size.height * FILL) / high))
  const middle = (north + south) / 2
  return {
    ...camera,
    lng: (west + east) / 2,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * middle))) * 180) / Math.PI,
    // A point has no size, so its `fit` is not a finite number.
    zoom: Math.max(0, Number.isFinite(fit) ? Math.min(camera.zoom, fit) : camera.zoom),
  }
}

/** True for a move event of MapLibre that the user made. A move that the code made has none. */
export function isUserMove(event: { originalEvent?: unknown }): boolean {
  return event.originalEvent !== undefined && event.originalEvent !== null
}

/** Writes a camera to the awareness. `cancel` stops a write that waits. */
export type CameraWriter = ((camera: Camera) => void) & { cancel(): void }

/**
 * Writes the camera to the awareness field `view`, at most one time in each `interval` ms
 * (FR-11: 10 times each second). The first camera goes at once, and the last camera of each
 * interval goes at its end.
 */
export function cameraWriter(awareness: PresenceAwareness, interval = 100): CameraWriter {
  let pending: Camera | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const flush = (): void => {
    timer = undefined
    if (!pending) return
    const camera = pending
    pending = undefined
    send(camera)
  }
  const send = (camera: Camera): void => {
    // The timer starts first: a listener of the write can write again, and must wait.
    timer = setTimeout(flush, interval)
    const { lng, lat, zoom, bearing, pitch } = camera
    setView(awareness, { lng, lat, zoom, bearing, pitch })
  }
  const write = (camera: Camera): void => {
    if (timer) pending = camera
    else send(camera)
  }
  return Object.assign(write, {
    cancel: () => {
      clearTimeout(timer)
      timer = undefined
      pending = undefined
    },
  })
}
