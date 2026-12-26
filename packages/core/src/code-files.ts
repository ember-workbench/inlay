// The files of a code document (ADR 0019). The text of each file is a plain text of the document.
// The files are records in the map `records:files`, so a new file and a new name merge. A document
// from before the files has no records: its files come from its texts.
import { records } from './records'
import type { DocRecord, Records } from './records'
import type { KindHandle } from './kinds'

/** The parts of a Dovetail `DocHandle` that the files use. */
export interface CodeFilesHandle extends KindHandle {
  text(name: string): { toString(): string }
}

/** One file of a code document. */
export interface CodeFile {
  id: string
  name: string
  /** The name of the text of the document that has the content. */
  text: string
}

const FILES = 'records:files'
/** The text of the first file, and the only one of a document from before the files. */
const MAIN = 'code'
/** The start of the name of each other text. A record cannot point to a different part of a document. */
const PREFIX = 'file:'
/** The second file of the code demo, from before the files. */
const OLD_SECOND = { id: 'file:math.js', name: 'math.js', text: 'file:math.js' }
const MAX_NAME = 80

/** The name of a file as the document keeps it, or empty when the text is not a name. */
export function fileName(text: string): string {
  return text
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim()
}

/** A record from a peer is not trusted: its name is a text, and its text is a text of a file. */
function readFile(record: DocRecord): CodeFile | null {
  const { id, name, text } = record
  if (typeof name !== 'string' || typeof text !== 'string') return null
  if (text !== MAIN && !text.startsWith(PREFIX)) return null
  return { id, name: fileName(name) || 'untitled', text }
}

/** The files of a code document, in the order of the tabs. */
export class CodeFiles {
  readonly #handle: CodeFilesHandle
  readonly #records: Records

  constructor(handle: CodeFilesHandle) {
    this.#handle = handle
    this.#records = records(handle.map(FILES))
  }

  /**
   * The files. The first text of the document is always a file, so a document from before the files
   * opens with its content.
   */
  list(): CodeFile[] {
    const known = this.#records.children(null).flatMap(record => readFile(record) ?? [])
    return [...this.#old(known), ...known]
  }

  /** The files that have no record: the first text, and the second one of the old demo. */
  #old(known: readonly CodeFile[]): CodeFile[] {
    const has = (text: string) => known.some(file => file.text === text)
    const written = (text: string) => this.#handle.text(text).toString() !== ''
    const old: CodeFile[] = []
    if (!has(MAIN)) old.push({ id: MAIN, name: written(MAIN) ? 'main.js' : 'untitled', text: MAIN })
    if (!has(OLD_SECOND.text) && written(OLD_SECOND.text)) old.push(OLD_SECOND)
    return old
  }

  /** True when no person wrote a file, a name or a text. */
  get empty(): boolean {
    return (
      this.#records.children(null).length === 0 &&
      this.list().every(file => this.#handle.text(file.text).toString() === '')
    )
  }

  /** Adds an empty file at the end, and gives it. Two people who add a file each keep their file. */
  add(name: string): CodeFile {
    this.#keepOld()
    const id = crypto.randomUUID()
    const file = { id, name: fileName(name) || 'untitled', text: PREFIX + id }
    this.#records.put({ ...file })
    return file
  }

  /** Gives a file a new name. A text that is not a name changes nothing. */
  rename(id: string, name: string): void {
    const next = fileName(name)
    if (next === '') return
    this.#keepOld()
    if (this.#records.get(id)) this.#records.setField(id, 'name', next)
  }

  /**
   * Writes the records of the files that have none, before the first change of the list. The ids are
   * the same for each person, so two people who do it at the same time write the same records.
   */
  #keepOld(): void {
    const first = this.#records.children(null)[0]
    for (const file of this.#old(this.list().filter(({ id }) => this.#records.get(id))))
      this.#records.put({ ...file }, first ? { before: first.id } : {})
  }

  /** Calls `listener` when a file or a name changes, here or by a peer. */
  onChange(listener: () => void): () => void {
    return this.#records.onChange(() => listener())
  }
}
