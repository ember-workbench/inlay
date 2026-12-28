// Merges the updates of a document in a process of its own, with a limit of time and of memory. A
// thread is not sufficient: when the heap of a thread is full, Node can stop the whole process.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const FILE = fileURLToPath(new URL('./merge-process.ts', import.meta.url))

const START_MS = 5000
/** The longest merge, in ms. A document of 5000 edits takes about 60 ms. */
const TIME_MS = 1000
/** The time with no merge after one that failed, so bad documents do not use a full processor. */
export const REST_MS = 10_000
const MEMORY_MB = 128
/** A client refuses a message of more than 1 MiB, and the update has a message around it. */
const MAX_LENGTH = 1_000_000

/** The next message of `child`. It rejects when the process stops, or after `ms`. */
function answer(child: ChildProcess, ms: number): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => stopped(`it is slower than ${ms} ms`), ms)
    const exited = (code: number | null, signal: string | null) =>
      stopped(`the process ended with ${signal ?? code}`)
    const failed = (error: Error) => stopped(error.message)
    const answered = (update: unknown) => done(() => resolve(update as string | null))
    const stopped = (why: string) => done(() => reject(new Error(`The merge stopped: ${why}.`)))
    function done(settle: () => void) {
      clearTimeout(timer)
      child.off('message', answered).off('exit', exited).off('error', failed)
      settle()
    }
    child.on('message', answered).on('exit', exited).on('error', failed)
  })
}

export class Merger {
  #child: ChildProcess | undefined
  /** One merge runs at a time. The bundle of Vercel does not have the file, so it never merges. */
  #busy = !existsSync(FILE)
  #restUntil = 0

  get busy(): boolean {
    return this.#busy || Date.now() < this.#restUntil
  }

  /**
   * The updates as one update, or null when they are not Yjs, or too large as one. It rejects when
   * the merge is too slow or needs too much memory.
   */
  async merge(updates: string[]): Promise<string | null> {
    this.#busy = true
    try {
      const child = this.#child ?? (await this.#start())
      child.send(updates)
      const update = await answer(child, TIME_MS)
      return update && update.length <= MAX_LENGTH ? update : null
    } catch (error) {
      this.#restUntil = Date.now() + REST_MS
      this.#child?.kill('SIGKILL')
      this.#child = undefined
      throw error
    } finally {
      this.#busy = false
    }
  }

  async #start(): Promise<ChildProcess> {
    const child = fork(FILE, {
      execArgv: [`--max-old-space-size=${MEMORY_MB}`],
      // It reads the data of anonymous clients, so it gets no secret of the relay.
      env: {},
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    this.#child = child
    child.on('error', () => {})
    child.on('exit', () => {
      if (this.#child === child) this.#child = undefined
    })
    // It does not keep the process of the relay alive.
    child.unref()
    child.channel?.unref()
    await answer(child, START_MS)
    return child
  }
}
