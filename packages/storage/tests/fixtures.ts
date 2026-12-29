// A document handle in memory, for the tests of the catalog. Its "update" is the JSON of its
// maps. The engine suites of `@inlay-ts/conformance` run the same catalog on the real engines.
import { MemoryMap } from '@inlay-ts/core'
import type { JsonValue } from '@inlay-ts/core'
import type { LiveDocuments, StorableHandle } from '../src/index.ts'

export function memoryHandle(engine = 'memory'): StorableHandle {
  const maps = new Map<string, MemoryMap>()
  const map = (name: string): MemoryMap => {
    let found = maps.get(name)
    if (!found) maps.set(name, (found = new MemoryMap()))
    return found
  }
  return {
    engine: { name: engine, capabilities: { tiptap: true, code: true } },
    map,
    encodeUpdate: () =>
      new TextEncoder().encode(
        JSON.stringify([...maps].map(([name, values]) => [name, values.entries()])),
      ),
    applyUpdate: update => {
      const state = JSON.parse(new TextDecoder().decode(update)) as [
        string,
        [string, JsonValue][],
      ][]
      for (const [name, entries] of state)
        for (const [key, value] of entries) map(name).set(key, value)
    },
  }
}

/** A clock that a test moves. */
export function manualClock(start = 1_000): { now: number; clock: () => number } {
  const state = { now: start, clock: () => state.now }
  return state
}

/** The live documents of a host, in memory. */
export function memoryLive(): LiveDocuments & {
  states: Map<string, Uint8Array>
  /** The handles that are open now. */
  count(): number
} {
  const states = new Map<string, Uint8Array>()
  let count = 0
  return {
    states,
    count: () => count,
    open: async id => {
      const handle = memoryHandle()
      const state = states.get(id)
      if (state) handle.applyUpdate(state)
      count++
      return { ...handle, destroy: () => void count-- }
    },
    start: async (id, update) => void states.set(id, update),
    delete: async id => void states.delete(id),
  }
}
