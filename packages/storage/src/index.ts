// @inlay-ts/storage: targets for the bytes of a document, and a catalog with an owner, folders,
// versions and a trash (ADR 0008).
export { archiveMeeting } from './meeting'
export type { ArchiveOptions, MeetingArchive } from './meeting'
export { createStorage, StorageError } from './storage'
export type {
  Entry,
  SaveOptions,
  StorableHandle,
  Storage,
  StorageErrorCode,
  StorageOptions,
  Version,
} from './storage'
export { checkKey, compareKeys, isKey, KeyError, MemoryTarget } from './target'
export type { BlobTarget } from './target'
