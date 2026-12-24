// The kind of a document (FR-1, ADR 0001). The map `inlay:meta` keeps the kind and the version.
// Names that start with `dovetail:` are for Dovetail, so Inlay uses its own prefix (G13).
import { Meeting } from './meeting'
import { Poll } from './poll'
import { Records } from './records'
import type { RecordMap } from './map'

/** The map that keeps the kind and the version of a document. */
export const META = 'inlay:meta'

/** The version of the data model of the kinds. */
export const KIND_VERSION = 1

/** The kinds of document. */
export const KINDS = [
  'board',
  'outline',
  'code',
  'whiteboard',
  'slides',
  'poll',
  'form',
  'map',
  'sheet',
  'text',
  'meeting',
] as const

export type Kind = (typeof KINDS)[number]

/** The engine capability that a kind needs, as `EngineCapabilities` of Dovetail names it. */
const NEEDS: Partial<Record<Kind, string>> = { code: 'code', slides: 'tiptap', text: 'tiptap' }

/** The parts of a Dovetail `DocHandle` that the kinds use. */
export interface KindHandle {
  readonly engine: { readonly name: string; readonly capabilities: object }
  map(name: string): RecordMap
}

/**
 * The model that `openDoc` gives for each kind. A record kind gives the records of the map
 * `records:<kind>`, and a poll gives its `Poll`. A board gives the map of its cards, for `board()`
 * of `@inlay-ts/lattice`: a card has no parent and can have a number rank. A form gives the map
 * `answers`, for `formAnswers` of `@inlay-ts/formwright`. Code gives the handle: its text comes
 * from the engine (`DocHandle.text` of Dovetail 2.0, work item I7). A sheet gives the handle: its
 * sheets, cells and settings are in several maps, for `sheetCollab` of `@inlay-ts/lattice/sheet`.
 * Text gives the handle: its rich text is a Tiptap field of the engine.
 * A meeting gives its `Meeting`: the agenda, the chat, the hands, the reactions, the documents and
 * the roles are in several maps (ADR 0006).
 */
export interface KindModels {
  board: RecordMap
  outline: Records
  code: KindHandle
  whiteboard: Records
  slides: Records
  poll: Poll
  form: RecordMap
  map: Records
  sheet: KindHandle
  text: KindHandle
  meeting: Meeting
}

const MODELS: { [K in Kind]: (handle: KindHandle) => KindModels[K] } = {
  board: handle => handle.map('records:board'),
  outline: handle => new Records(handle.map('records:outline')),
  code: handle => handle,
  whiteboard: handle => new Records(handle.map('records:whiteboard')),
  slides: handle => new Records(handle.map('records:slides')),
  poll: handle => new Poll(handle),
  form: handle => handle.map('answers'),
  map: handle => new Records(handle.map('records:map')),
  sheet: handle => handle,
  text: handle => handle,
  meeting: handle => new Meeting(handle),
}

/** The error for a document that is not of the expected kind, or of a newer version. */
export class KindError extends Error {
  constructor(
    readonly expected: Kind,
    /** The kind of the document, or null when it has no kind. */
    readonly actual: string | null,
    message = actual === null
      ? `The document has no kind. Expected "${expected}".`
      : `The document is a "${actual}", not a "${expected}".`,
  ) {
    super(message)
    this.name = 'KindError'
  }
}

/**
 * The error for a kind that needs a capability that the engine does not have. It has the name
 * and the fields of the `CapabilityError` of Dovetail, but it is a different class, because
 * `@inlay-ts/core` has no runtime dependency.
 */
export class CapabilityError extends Error {
  constructor(
    readonly engine: string,
    readonly capability: string,
  ) {
    super(
      `The "${engine}" engine does not support "${capability}". ` +
        `Check engine.capabilities.${capability} before you use it.`,
    )
    this.name = 'CapabilityError'
  }
}

function requireCapability(handle: KindHandle, kind: Kind): void {
  const capability = NEEDS[kind]
  if (capability === undefined) return
  const has = Object.entries(handle.engine.capabilities).some(
    ([name, value]) => name === capability && value === true,
  )
  if (!has) throw new CapabilityError(handle.engine.name, capability)
}

/**
 * Makes `handle` a document of `kind`: it writes the kind and the version into `inlay:meta`, and
 * gives the model of the kind. On a document of the same kind, it writes nothing and acts as
 * `openDoc`. Throws a `CapabilityError` when the engine does not have the
 * capability of the kind, and a `KindError` when the document has a different kind.
 */
export function createDoc<K extends Kind>(
  handle: KindHandle,
  kind: K,
  origin?: unknown,
): KindModels[K] {
  requireCapability(handle, kind)
  const meta = handle.map(META)
  const actual = meta.get('kind')
  if (actual !== undefined && actual !== kind) {
    throw new KindError(kind, typeof actual === 'string' ? actual : null)
  }
  // A document of this kind exists: write nothing, so its version never goes down.
  if (actual === kind) return openDoc(handle, kind)
  // The version goes first: a peer opens the document when it sees the kind (review, local relay).
  meta.set('version', KIND_VERSION, origin)
  meta.set('kind', kind, origin)
  return MODELS[kind](handle)
}

/**
 * The model of a document of `kind`. Throws a `KindError` when the document has a different kind,
 * no kind or a newer version, and a `CapabilityError` when the engine does not have the
 * capability of the kind.
 */
export function openDoc<K extends Kind>(handle: KindHandle, kind: K): KindModels[K] {
  requireCapability(handle, kind)
  const meta = handle.map(META)
  const actual = meta.get('kind')
  if (actual !== kind) throw new KindError(kind, typeof actual === 'string' ? actual : null)
  const version = meta.get('version')
  if (typeof version !== 'number' || version > KIND_VERSION) {
    throw new KindError(
      kind,
      kind,
      `The document has the version ${String(version)}. This Inlay reads version ${KIND_VERSION} or older.`,
    )
  }
  return MODELS[kind](handle)
}
