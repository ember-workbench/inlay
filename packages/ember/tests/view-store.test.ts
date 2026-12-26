import { describe, expect, it } from 'vitest'
import { keepView, readView } from '../src/view-store.ts'

const DEFAULTS = { selfHidden: false, effect: undefined }

/** A store in memory. */
function memoryStore(first?: string) {
  let kept: string | null = first ?? null
  return {
    getItem: () => kept,
    setItem: (_key: string, value: string) => {
      kept = value
    },
  }
}

describe('the choices of the view', () => {
  it('keeps a change, and the other choices', () => {
    const store = memoryStore()
    expect(readView(store)).toEqual(DEFAULTS)
    keepView(store, { selfHidden: true })
    keepView(store, { effect: 'light' })
    expect(readView(store)).toEqual({ selfHidden: true, effect: 'light' })
  })

  it('keeps an image as the background', () => {
    const store = memoryStore()
    keepView(store, { effect: 'image:office' })
    expect(readView(store).effect).toBe('image:office')
  })

  it('gives the defaults for no store and for a text that is not valid', () => {
    expect(readView(undefined)).toEqual(DEFAULTS)
    for (const text of ['{', 'null', '3', '{"selfHidden":"yes","effect":"huge"}'])
      expect(readView(memoryStore(text)), text).toEqual(DEFAULTS)
  })

  it('keeps nothing in a store that is full, and does not throw', () => {
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Full.', 'QuotaExceededError')
      },
    }
    expect(() => keepView(full, { selfHidden: true })).not.toThrow()
  })
})
