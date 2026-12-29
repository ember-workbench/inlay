// The entries of the catalog (ADR 0021): the types, and the reader of an entry that a file or a row
// has.
import { KINDS } from '@inlay-ts/core'
import type { Kind } from '@inlay-ts/core'

/** A folder of an owner. */
export interface FolderEntry {
  id: string
  name: string
  type: 'folder'
  /** The id of the folder that has this folder, or null for the root. */
  parent: string | null
  /** The time when the folder went into the trash, in ms. Absent for a live folder. */
  deletedAt?: number
}

/** A document of an owner. */
export interface DocumentEntry {
  id: string
  name: string
  /** The kind of the document. */
  type: Kind
  /**
   * The ids of the folders of the document, in the order of the ids. A folder in the trash is
   * also here, because a restore brings it back. `foldersOf` gives the live folders.
   */
  folders: string[]
  /** The engine of the document. The bytes of one engine do not load into a different one. */
  engine?: string
  /** The version of the data model of the kind (`KIND_VERSION` at the save). */
  kindVersion?: number
  /** The time of the last save, in ms. */
  savedAt?: number
  /** The time when the document went into the trash, in ms. Absent for a live document. */
  deletedAt?: number
}

/** A document or a folder of an owner. */
export type Entry = FolderEntry | DocumentEntry

export const isFolder = (entry: Entry): entry is FolderEntry => entry.type === 'folder'
export const isDocument = (entry: Entry): entry is DocumentEntry => entry.type !== 'folder'
export const isLive = (entry: Entry): boolean => entry.deletedAt === undefined

/** The ids in `folders`, each one time, in the order of the ids. */
export const folderIds = (folders: Iterable<string>): string[] => [...new Set(folders)].sort()

export const isKind = (value: unknown): value is Kind =>
  (KINDS as readonly unknown[]).includes(value)

const optionalNumber = (value: unknown): value is number | undefined =>
  value === undefined || (typeof value === 'number' && Number.isFinite(value))

const optionalText = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string'

const isTexts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string')

/** The fields of a JSON object or of a row. */
export type Fields = { [field: string]: unknown }

/**
 * The folders of a document. A file from before ADR 0021 has one `parent` and no `folders`: the
 * parent is the one folder.
 */
function foldersOf({ folders, parent }: Fields): string[] | undefined {
  if (isTexts(folders)) return folderIds(folders)
  if (parent === null) return []
  return typeof parent === 'string' ? [parent] : undefined
}

function toFolder({ id, name, parent, deletedAt }: Fields): FolderEntry | undefined {
  if (typeof id !== 'string' || typeof name !== 'string' || !optionalNumber(deletedAt)) return
  if (parent !== null && typeof parent !== 'string') return
  return { id, name, parent, type: 'folder', ...(deletedAt === undefined ? {} : { deletedAt }) }
}

function toDocument(value: Fields): DocumentEntry | undefined {
  const { id, name, type, engine, kindVersion, savedAt, deletedAt } = value
  const folders = foldersOf(value)
  if (typeof id !== 'string' || typeof name !== 'string' || !isKind(type) || !folders) return
  if (!optionalText(engine) || !optionalNumber(kindVersion)) return
  if (!optionalNumber(savedAt) || !optionalNumber(deletedAt)) return
  return {
    id,
    name,
    type,
    folders,
    ...(engine === undefined ? {} : { engine }),
    ...(kindVersion === undefined ? {} : { kindVersion }),
    ...(savedAt === undefined ? {} : { savedAt }),
    ...(deletedAt === undefined ? {} : { deletedAt }),
  }
}

/** The entry of a JSON object or a row, or undefined when a field has a type that is wrong. */
export const toEntry = (value: Fields): Entry | undefined =>
  value['type'] === 'folder' ? toFolder(value) : toDocument(value)
