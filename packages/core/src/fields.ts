// Field writes (ADR 0013): one field of a record in its own key of the map. Each key of the map
// merges on its own, so a field write and a parallel write of the whole record, of a move or of a
// different field all stay. A client reads a record as its value with each field write on it.
import type { JsonObject, JsonValue, RecordMap } from './map'

const PREFIX = 'inlay:field:'

/** The key of the map for the field `field` of the record `id`. */
export function fieldKey(id: string, field: string): string {
  return PREFIX + JSON.stringify([id, field])
}

/** The record id and the field of a field key, or undefined for a key that is not a field key. */
export function fieldKeyParts(key: string): [id: string, field: string] | undefined {
  if (!key.startsWith(PREFIX)) return undefined
  let parts: unknown
  try {
    parts = JSON.parse(key.slice(PREFIX.length))
  } catch {
    return undefined
  }
  return Array.isArray(parts) &&
    parts.length === 2 &&
    typeof parts[0] === 'string' &&
    typeof parts[1] === 'string'
    ? [parts[0], parts[1]]
    : undefined
}

/** The value of a field key: `{ value }` writes the field, `{ removed: true }` removes it. */
type FieldValue = { value: JsonValue } | { removed: true }

function isFieldValue(value: JsonValue | undefined): value is FieldValue {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return 'value' in value || value['removed'] === true
}

/**
 * The entries of the map with each field write on the value of its record. The result has no
 * field keys. A field write of a key that has no object value shows nothing.
 */
export function withFields(entries: [string, JsonValue][]): [string, JsonValue][] {
  const writes = new Map<string, [string, JsonValue][]>()
  const values: [string, JsonValue][] = []
  for (const [key, value] of entries) {
    const parts = fieldKeyParts(key)
    if (!parts) values.push([key, value])
    else if (isFieldValue(value)) {
      const [id, field] = parts
      const list = writes.get(id)
      if (list) list.push([field, value])
      else writes.set(id, [[field, value]])
    }
  }
  return values.map(([key, value]) => {
    const list = writes.get(key)
    return [key, list ? applyFields(value, list) : value]
  })
}

/**
 * The value of a record with the field writes `writes` on it. A write that is not a field value
 * is ignored, and a value that is not an object gets no field writes.
 */
export function applyFields<V extends JsonValue | undefined>(
  value: V,
  writes: [field: string, write: JsonValue | undefined][],
): V | JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value
  const merged: JsonObject = { ...value }
  for (const [field, write] of writes) {
    if (!isFieldValue(write)) continue
    if ('value' in write) merged[field] = write.value
    else delete merged[field]
  }
  return merged
}

/**
 * The value of the key `id` with its field writes on it, or undefined. It reads all the entries
 * of the map: `Records.get` keeps an index of the field keys and does not.
 */
export function getWithFields(map: RecordMap, id: string): JsonValue | undefined {
  const entries = map.entries().filter(([key]) => key === id || fieldKeyParts(key)?.[0] === id)
  return withFields(entries).find(([key]) => key === id)?.[1]
}

/** The fields of the record `id` that have a field key in the map. */
export function writtenFields(map: RecordMap, id: string): Set<string> {
  const fields = new Set<string>()
  for (const [key] of map.entries()) {
    const parts = fieldKeyParts(key)
    if (parts?.[0] === id) fields.add(parts[1])
  }
  return fields
}

// skillsaw-exempt CQ-PARAM: a public function; its parameters are the order of `Records.setField`
/** Writes the field `field` of the record `id` in its own key. `undefined` removes the field. */
export function writeField(
  map: RecordMap,
  id: string,
  field: string,
  value: JsonValue | undefined,
  origin?: unknown,
): void {
  const write: FieldValue = value === undefined ? { removed: true } : { value }
  map.set(fieldKey(id, field), write, origin)
}

/** Deletes each field key of the record `id`. */
export function deleteFields(map: RecordMap, id: string, origin?: unknown): void {
  for (const field of writtenFields(map, id)) map.delete(fieldKey(id, field), origin)
}

/** The ids of the records of the changed keys of the map, one time each. */
export function changedIds(keys: string[]): string[] {
  return [...new Set(keys.map(key => fieldKeyParts(key)?.[0] ?? key))]
}
