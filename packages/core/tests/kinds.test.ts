import { describe, expect, it } from 'vitest'
import { createDoc, KINDS, META, MemoryMap, openDoc, Records } from '../src/index.ts'
import type { KindHandle, RecordMap } from '../src/index.ts'

function memoryHandle(capabilities: object = {}): KindHandle & { maps: Map<string, RecordMap> } {
  const maps = new Map<string, RecordMap>()
  return {
    maps,
    engine: { name: 'memory', capabilities },
    map(name: string): RecordMap {
      const map = maps.get(name) ?? new MemoryMap()
      maps.set(name, map)
      return map
    },
  }
}

describe('kinds', () => {
  it('give the board the map of its cards, and the form the map `answers` (review 7)', () => {
    const handle = memoryHandle()
    expect(createDoc(handle, 'board')).toBe(handle.map('records:board'))
    const form = memoryHandle()
    expect(createDoc(form, 'form')).toBe(form.map('answers'))
    expect(openDoc(form, 'form')).toBe(form.map('answers'))
    expect(openDoc(handle, 'board')).not.toBeInstanceOf(Records)
  })

  it('register the text kind, and give the rich text the handle', () => {
    const handle = memoryHandle({ tiptap: true })
    expect(KINDS).toContain('text')
    expect(createDoc(handle, 'text')).toBe(handle)
    expect(openDoc(handle, 'text')).toBe(handle)
    // The rich text is a Tiptap field of the engine, so the engine must have it.
    expect(() => createDoc(memoryHandle(), 'text')).toThrow(/tiptap/)
  })

  it('register the sheet kind, and give the sheet the handle (I16)', () => {
    const handle = memoryHandle()
    expect(KINDS).toContain('sheet')
    expect(createDoc(handle, 'sheet')).toBe(handle)
    expect(openDoc(handle, 'sheet')).toBe(handle)
  })

  it('never lower the version of a document that exists (review 8)', () => {
    const handle = memoryHandle()
    createDoc(handle, 'outline')
    handle.map(META).set('version', 0.5)
    handle.map(META).set('version', 1)
    const writes: string[][] = []
    handle.map(META).onChange(keys => writes.push(keys))
    createDoc(handle, 'outline')
    expect(writes).toEqual([])
    expect(handle.map(META).get('version')).toBe(1)
  })

  it('write the version before the kind, so that a peer that sees the kind can open the document', () => {
    const handle = memoryHandle()
    const meta = handle.map(META)
    const versionAtKind: unknown[] = []
    meta.onChange(keys => {
      if (keys.includes('kind')) versionAtKind.push(meta.get('version'))
    })
    createDoc(handle, 'outline')
    expect(versionAtKind).toEqual([1])
  })

  it('do not change the version of a newer document, and refuse it (review 8)', () => {
    const handle = memoryHandle()
    createDoc(handle, 'outline')
    handle.map(META).set('version', 7)
    expect(() => createDoc(handle, 'outline')).toThrow(/version 7/)
    expect(handle.map(META).get('version')).toBe(7)
  })
})
