// The thread that merges the updates of a document for `merge.ts`. The updates come from anonymous
// clients: they can need much time or much memory, so the thread that serves the rooms never
// loads them.
import { parentPort } from 'node:worker_threads'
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

parentPort?.on('message', (updates: string[]) => parentPort?.postMessage(merged(updates)))
// The first message says that the thread is ready.
parentPort?.postMessage(null)
