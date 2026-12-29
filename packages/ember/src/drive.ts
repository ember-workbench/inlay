// The types and the texts of `<Inlay::Drive>` (ADR 0009). The types are structural, so the addon
// does not depend on `@inlay-ts/storage`: `createDriveClient` and `driveOf` of that package fit.
import type { Kind } from '@inlay-ts/core'

/** A folder of the drive. */
export interface DriveFolder {
  id: string
  name: string
  type: 'folder'
  /** The id of the folder that has this folder, or null for the root. */
  parent: string | null
  /** The time when it went into the trash, in ms. */
  deletedAt?: number
}

/** A document of the drive. */
export interface DriveDocument {
  id: string
  name: string
  type: Kind
  /** The ids of its folders. */
  folders: string[]
  /** The time of the last save, in ms. */
  savedAt?: number
  /** The time when it went into the trash, in ms. */
  deletedAt?: number
}

export type DriveEntry = DriveFolder | DriveDocument

/** The operations of a drive that the screen calls: a part of `Drive` of `@inlay-ts/storage`. */
export interface DriveSource {
  list(folder?: string | null): Promise<DriveEntry[]>
  unfiled(): Promise<DriveDocument[]>
  trash(): Promise<DriveEntry[]>
  newDocument(name: string, type: Kind, folder?: string | null): Promise<DriveDocument>
  newFolder(name: string, parent?: string | null): Promise<DriveFolder>
  rename(id: string, name: string): Promise<DriveEntry>
  /** Puts an entry into the trash. */
  remove(id: string): Promise<DriveEntry>
  /** Takes an entry out of the trash. */
  restore(id: string): Promise<DriveEntry>
  /** Deletes an entry of the trash. This has no undo. */
  purge(id: string): Promise<void>
}

export const isDriveFolder = (entry: DriveEntry): entry is DriveFolder => entry.type === 'folder'

/** The name of each kind of document, and of a folder. */
export type DriveKindTexts = Record<Kind | 'folder', string>

export interface DriveTexts {
  allDocuments: string
  trash: string
  /** The label of the path above the list. */
  path: string
  loading: string
  failed: string
  retry: string
  empty: string
  emptyTrash: string
  new: string
  name: string
  create: string
  save: string
  cancel: string
  /** `{kind}`: the name of the kind, for example `Whiteboard`. */
  newTitle: string
  renameTitle: string
  nameProblem: string
  notSaved: string
  /** `{name}`: the name of the entry. */
  actions: string
  rename: string
  remove: string
  restore: string
  purge: string
  /** `{name}`: the name of the entry. */
  purgeQuestion: string
  purgeWarning: string
}

export const DEFAULT_DRIVE_KINDS: DriveKindTexts = {
  folder: 'Folder',
  board: 'Board',
  outline: 'Outline',
  code: 'Code',
  whiteboard: 'Whiteboard',
  slides: 'Slides',
  poll: 'Poll',
  form: 'Form',
  map: 'Map',
  sheet: 'Sheet',
  text: 'Document',
  meeting: 'Meeting',
}

export const DEFAULT_DRIVE_TEXTS: DriveTexts = {
  allDocuments: 'All documents',
  trash: 'Trash',
  path: 'Folders',
  loading: 'Loading the files.',
  failed: 'The files do not load.',
  retry: 'Try again',
  empty: 'Nothing is here yet.',
  emptyTrash: 'The trash is empty.',
  new: 'New',
  name: 'Name',
  create: 'Create',
  save: 'Save',
  cancel: 'Cancel',
  newTitle: 'New: {kind}',
  renameTitle: 'Rename',
  nameProblem: 'Give a name.',
  notSaved: 'The change is not saved. Try again.',
  actions: 'Actions for {name}',
  rename: 'Rename',
  remove: 'Move to trash',
  restore: 'Restore',
  purge: 'Delete forever',
  purgeQuestion: 'Delete “{name}” forever?',
  purgeWarning: 'You cannot get it back.',
}

/** The entries in the order of the screen: the folders first, then by name. */
export function driveOrder(entries: readonly DriveEntry[], locale?: string): DriveEntry[] {
  const names = new Intl.Collator(locale, { numeric: true })
  return [...entries].sort(
    (a, b) => Number(isDriveFolder(b)) - Number(isDriveFolder(a)) || names.compare(a.name, b.name),
  )
}
