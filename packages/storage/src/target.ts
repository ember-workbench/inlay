// The port of a storage target (ADR 0008). A target keeps bytes at a key, and knows nothing
// about documents, owners or folders: `createStorage` adds them on top of the port.

/** A place that keeps bytes at a key: memory, a disk, a database or a blob service. */
export interface BlobTarget {
  /** Writes `bytes` at `key`, and replaces the bytes that were there. */
  put(key: string, bytes: Uint8Array): Promise<void>
  /** The bytes at `key`, or undefined. */
  get(key: string): Promise<Uint8Array | undefined>
  /** Deletes `key`. It does nothing for a key that is absent. */
  delete(key: string): Promise<void>
  /** The keys that start with `prefix`, in the order of the keys. */
  list(prefix: string): Promise<string[]>
}

/** The error for a key that a target refuses. */
export class KeyError extends Error {
  constructor(readonly key: string) {
    super(`"${key}" is not a storage key. A key has parts of a-z, 0-9, "-" and "." between "/".`)
    this.name = 'KeyError'
  }
}

// Each part starts with a letter or a digit, so no part is ".", ".." or a hidden file. Lower
// case only, because a disk can ignore the case of a name.
const PART = '[a-z0-9][a-z0-9.-]*'
const KEY = new RegExp(`^${PART}(/${PART})*$`)

/**
 * Throws a `KeyError` when `key` is not a key. Each target calls it, so a key can never leave
 * the folder, the table or the bucket of the target.
 */
export function checkKey(key: string): void {
  if (!isKey(key)) throw new KeyError(key)
}

/** True when `key` is a key. A target uses it to leave out a file or a row that it did not write. */
export function isKey(key: string): boolean {
  return key.length <= 512 && KEY.test(key)
}

/** `left` before `right` in the order of the keys: the order of the UTF-16 code units. */
export const compareKeys = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

/** A `BlobTarget` in memory, for tests, stories and the guide. It keeps nothing after a stop. */
export class MemoryTarget implements BlobTarget {
  readonly #values = new Map<string, Uint8Array>()

  async put(key: string, bytes: Uint8Array): Promise<void> {
    checkKey(key)
    this.#values.set(key, bytes.slice())
  }

  async get(key: string): Promise<Uint8Array | undefined> {
    checkKey(key)
    return this.#values.get(key)?.slice()
  }

  async delete(key: string): Promise<void> {
    checkKey(key)
    this.#values.delete(key)
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.#values.keys()].filter(key => key.startsWith(prefix)).sort(compareKeys)
  }
}
