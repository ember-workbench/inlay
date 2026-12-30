// @inlay-ts/storage: targets for the bytes of a document, and a catalog with an owner, folders,
// versions and a trash (ADR 0008, ADR 0021).
export { blobCatalog } from './blob-catalog'
export type { Catalog, NewFolder, SavedDocument } from './catalog'
export { driveOf } from './drive'
export type { Drive, LiveDocuments, LiveHandle } from './drive'
export type { DocumentEntry, Entry, FolderEntry } from './entry'
export { archiveMeeting } from './meeting'
export type { ArchiveOptions, MeetingArchive } from './meeting'
export { createStorage, StorageError } from './storage'
export type {
  SaveOptions,
  StorableHandle,
  Storage,
  StorageErrorCode,
  StorageOptions,
  Version,
} from './storage'
export { checkKey, compareKeys, isKey, KeyError, MemoryTarget } from './target'
export type { BlobTarget } from './target'
