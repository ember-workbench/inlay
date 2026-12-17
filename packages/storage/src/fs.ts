// A `BlobTarget` on a folder of a disk (ADR 0008). Each key is a file below the folder. Node
// only.
//
// shortcut: a key that is also the start of a different key ("a" and "a/b") cannot be a file
// and a folder at the same time, so the second write fails. The catalog never makes such keys.
// Upgrade when a host writes its own keys with that shape.
import { randomUUID } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { checkKey, compareKeys, isKey } from './target'
import type { BlobTarget } from './target'

const code = (error: unknown): unknown => (error as { code?: unknown } | null)?.code

/** A `BlobTarget` that keeps each key as a file below `dir`. It makes `dir` when it is absent. */
export function fsTarget(dir: string): BlobTarget {
  // `checkKey` refuses "..", an empty part and a part that starts with ".", so the path of a
  // key is always below `dir`, and never in `.tmp`.
  const path = (key: string): string => {
    checkKey(key)
    return join(dir, ...key.split('/'))
  }
  const temporary = join(dir, '.tmp')

  return {
    async put(key, bytes) {
      const file = path(key)
      await mkdir(dirname(file), { recursive: true })
      await mkdir(temporary, { recursive: true })
      // Write, then rename: a reader never sees a part of the bytes, also when the process
      // stops in the middle of a write. The target does not call `fsync`, so a loss of power
      // can lose the last write.
      const draft = join(temporary, randomUUID())
      try {
        await writeFile(draft, bytes)
        await rename(draft, file)
      } catch (error) {
        await rm(draft, { force: true })
        throw error
      }
    },

    async get(key) {
      try {
        return new Uint8Array(await readFile(path(key)))
      } catch (error) {
        // No file, a folder at the key, or a file at a part of the key.
        if (['ENOENT', 'EISDIR', 'ENOTDIR'].includes(code(error) as string)) return undefined
        throw error
      }
    },

    async delete(key) {
      try {
        await rm(path(key), { force: true })
      } catch (error) {
        // A folder at the key, or a file at a part of the key: the key is absent.
        if (['EISDIR', 'ENOTDIR', 'ERR_FS_EISDIR'].includes(code(error) as string)) return
        throw error
      }
    },

    async list(prefix) {
      // Read only the folder of the prefix. A prefix with a folder that is not a key matches no
      // key, and must not become a path.
      const folder = prefix.slice(0, Math.max(0, prefix.lastIndexOf('/')))
      if (folder !== '' && !isKey(folder)) return []
      const start = join(dir, ...folder.split('/'))
      let files: string[]
      try {
        const found = await readdir(start, { recursive: true, withFileTypes: true })
        files = found
          .filter(file => file.isFile())
          .map(file => relative(dir, join(file.parentPath, file.name)).split(sep).join('/'))
      } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(code(error) as string)) return []
        throw error
      }
      return files.filter(key => key.startsWith(prefix) && isKey(key)).sort(compareKeys)
    },
  }
}
