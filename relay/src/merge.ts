// Merges the updates of a document in a thread of its own, with a limit of time and of memory.
import { Worker } from 'node:worker_threads'

/** The longest merge, in ms. A document of 5000 edits takes about 60 ms. */
const TIME_MS = 1000
const MEMORY_MB = 128
/** A client refuses a message of more than 1 MiB, and the update has a message around it. */
const MAX_LENGTH = 1_000_000

/** The next message of the worker. It rejects when the worker stops, or after `ms`. */
function answer(worker: Worker, ms?: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const timer = ms && setTimeout(() => done(() => reject(new Error('The merge is slow.'))), ms)
    const stopped = () => done(() => reject(new Error('The merge stopped.')))
    const answered = (update: string | null) => done(() => resolve(update))
    function done(settle: () => void) {
      clearTimeout(timer)
      worker.off('message', answered).off('exit', stopped)
      settle()
    }
    worker.on('message', answered).on('exit', stopped)
  })
}

export class Merger {
  #worker: Worker | undefined
  /** One merge runs at a time. It stays true when the host cannot start the thread. */
  #busy = false

  get busy(): boolean {
    return this.#busy
  }

  /** The updates as one update, or null when they are not Yjs, too slow, or too large. */
  async merge(updates: string[]): Promise<string | null> {
    this.#busy = true
    // The bundle of Vercel does not have the file of the thread: the relay then never merges.
    const worker = this.#worker ?? (await this.#start().catch(() => undefined))
    if (!worker) return null
    try {
      worker.postMessage(updates)
      const update = await answer(worker, TIME_MS)
      return update && update.length <= MAX_LENGTH ? update : null
    } catch {
      this.#worker = undefined
      void worker.terminate()
      return null
    } finally {
      this.#busy = false
    }
  }

  async #start(): Promise<Worker> {
    const worker = new Worker(new URL('./merge-worker.ts', import.meta.url), {
      resourceLimits: { maxOldGenerationSizeMb: MEMORY_MB },
    })
    // An error stops the worker, and `answer` handles the end of it.
    worker.on('error', () => {})
    await answer(worker)
    // The thread does not keep the process of the relay alive.
    worker.unref()
    return (this.#worker = worker)
  }
}
