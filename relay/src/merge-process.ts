// The process that merges the updates of a document for `merge.ts`. The updates come from anonymous
// clients: they can need much time or much memory, so the process of the relay never loads them.
import { yjsEngine } from '@dovetail-ts/crdt-yjs'

/** The updates as one update, or null when one of them is not a Yjs update. */
function merged(updates: string[]): string | null {
  const handle = yjsEngine().create()
  try {
    for (const update of updates) handle.applyUpdate(Buffer.from(update, 'base64'))
    return Buffer.from(handle.encodeUpdate()).toString('base64')
  } catch {
    return null
  } finally {
    handle.destroy()
  }
}

// When the relay ends, the channel closes. Nothing else keeps this process alive.
process.on('message', (updates: string[]) => process.send?.(merged(updates)))
// The first message says that the process is ready.
process.send?.(null)
