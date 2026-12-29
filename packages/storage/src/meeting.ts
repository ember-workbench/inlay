// The archive of a meeting (ADR 0008): one folder with the meeting document and each document
// of `meeting:documents`. It works on handles, so a server and a client use the same function.
import { openDoc } from '@inlay-ts/core'
import { checkId, NAME_LIMIT } from './storage'
import type { StorableHandle, Storage } from './storage'
import type { DocumentEntry, FolderEntry } from './entry'

/** A title of a client, as the name of an entry: no outer spaces, and not over the limit. */
const clip = (title: string): string => title.trim().slice(0, NAME_LIMIT)

export interface ArchiveOptions {
  /** The id of the meeting document, as the host knows it. It is the id of its entry. */
  id: string
  /** The folder that gets the archive folder. The default is the root. */
  parent?: string | null
  /**
   * The handle of the document `doc` of the meeting, or undefined when the host has none. A
   * client writes `doc`, so give a handle only for a document that the owner can read.
   */
  open(doc: string): StorableHandle | undefined | Promise<StorableHandle | undefined>
}

export interface MeetingArchive {
  /** The folder of the meeting. Its id is the id of the meeting with `-archive`. */
  folder: FolderEntry
  /** The entries that got a new version: the meeting first, then its documents. */
  saved: DocumentEntry[]
  /** The documents that the archive did not save, with the reason. */
  skipped: { doc: string; reason: string }[]
}

/**
 * Saves the meeting of `handle` and each document that is open in it into one folder of
 * `owner`. A second archive writes a new version of each entry, and makes no second folder.
 *
 * The owner comes from the auth of the host. Never use the tenant of `meeting:info`: a client
 * writes it.
 */
export async function archiveMeeting(
  storage: Storage,
  owner: string,
  handle: StorableHandle,
  options: ArchiveOptions,
): Promise<MeetingArchive> {
  const meeting = openDoc(handle, 'meeting')
  const name = clip(meeting.info().title) || options.id
  const folder = await storage.folder(owner, {
    id: `${options.id}-archive`,
    name,
    parent: options.parent ?? null,
  })

  /**
   * A new entry gets the title and goes into the folder. An entry that exists keeps the name
   * and the folders that a person gave it: a client writes the titles of a meeting.
   */
  const save = async (
    document: StorableHandle,
    id: string,
    title: string,
  ): Promise<DocumentEntry> => {
    const exists = (await storage.entry(owner, id)) !== undefined
    return storage.save(owner, document, {
      id,
      ...(exists ? {} : { name: clip(title) || id, folders: [folder.id] }),
    })
  }

  const saved = [await save(handle, options.id, name)]
  const skipped: MeetingArchive['skipped'] = []
  // A client can list one document many times. Each document gets one version for each
  // archive, so one archive cannot push the older versions out.
  const done = new Set([options.id])
  // One document that fails must not lose the others, so each one has its own catch.
  for (const { doc, title } of meeting.documents()) {
    if (done.has(doc)) continue
    done.add(doc)
    try {
      // A client writes `doc`, so only an id goes to the host.
      checkId('an entry id', doc)
      const document = await options.open(doc)
      if (document) saved.push(await save(document, doc, title))
      else skipped.push({ doc, reason: 'The document is not open.' })
    } catch (error) {
      skipped.push({ doc, reason: error instanceof Error ? error.message : String(error) })
    }
  }
  return { folder, saved, skipped }
}
