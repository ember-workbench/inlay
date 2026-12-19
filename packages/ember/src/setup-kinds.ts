// The plain constants of the meeting setup page that the draft, the reader and the scripted agent
// share: the kinds of document, the time zones, and the documents of a library.
import type { Kind } from '@inlay-ts/core'

/** A hex colour code, as a drop or a paste gives it. */
export const HEX_CODE = /#[0-9a-f]{6}\b/gi

/** A kind of document that a meeting can open, with its name on the setup page. */
export const SETUP_KINDS: readonly { kind: Exclude<Kind, 'meeting'>; label: string }[] = [
  { kind: 'board', label: 'Board' },
  { kind: 'sheet', label: 'Sheet' },
  { kind: 'slides', label: 'Slides' },
  { kind: 'poll', label: 'Poll' },
  { kind: 'whiteboard', label: 'Whiteboard' },
]

/** The name of a kind on the setup page, for example `Sheet`. */
export function kindLabel(kind: Kind): string {
  return SETUP_KINDS.find(entry => entry.kind === kind)?.label ?? kind
}

/** The time zones of the setup page. `short` is the name in the time texts. */
export const SETUP_ZONES: readonly { zone: string; label: string; short: string }[] = [
  { zone: 'America/New_York', label: 'Eastern (New York)', short: 'Eastern' },
  { zone: 'America/Chicago', label: 'Central (Chicago)', short: 'Central' },
  { zone: 'America/Denver', label: 'Mountain (Denver)', short: 'Mountain' },
  { zone: 'America/Los_Angeles', label: 'Pacific (Los Angeles)', short: 'Pacific' },
]

/** The minutes of an agenda item that has no minutes of its own. */
export const DEFAULT_ITEM_MINUTES = 5

/** An Inlay document that a meeting can link: the host app gives the list. */
export interface LibraryDocument {
  /** The id of the document, as the host app knows it. */
  doc: string
  kind: Exclude<Kind, 'meeting'>
  title: string
}
