// The behaviour of each `BlobTarget`: each target of the package runs the same tests. A backend
// gives an empty target for each test.
import { describe, expect, it } from 'vitest'
import type { BlobTarget } from '../src/index.ts'

const bytes = (...values: number[]) => new Uint8Array(values)

/** Runs the target tests on the target that `make` gives. */
export function blobTargetSuite(name: string, make: () => Promise<BlobTarget> | BlobTarget): void {
  describe(`BlobTarget: ${name}`, () => {
    it('gives the bytes of a key, and undefined for a key that is absent', async () => {
      const target = await make()
      await target.put('acme/e/doc-1/meta.json', bytes(1, 2, 3))
      expect(await target.get('acme/e/doc-1/meta.json')).toEqual(bytes(1, 2, 3))
      expect(await target.get('acme/e/doc-2/meta.json')).toBeUndefined()
    })

    it('keeps each byte value, and an empty value', async () => {
      const target = await make()
      const all = Uint8Array.from({ length: 256 }, (_, index) => index)
      await target.put('acme/all.bin', all)
      await target.put('acme/empty.bin', bytes())
      expect(await target.get('acme/all.bin')).toEqual(all)
      expect(await target.get('acme/empty.bin')).toEqual(bytes())
    })

    it('replaces the bytes of a key', async () => {
      const target = await make()
      await target.put('acme/a.bin', bytes(1))
      await target.put('acme/a.bin', bytes(2, 2))
      expect(await target.get('acme/a.bin')).toEqual(bytes(2, 2))
    })

    it('does not change the stored bytes when the caller changes its array', async () => {
      const target = await make()
      const mine = bytes(1, 2)
      await target.put('acme/a.bin', mine)
      mine[0] = 9
      const read = await target.get('acme/a.bin')
      expect(read).toEqual(bytes(1, 2))
      read![1] = 9
      expect(await target.get('acme/a.bin')).toEqual(bytes(1, 2))
    })

    it('deletes a key, and does nothing for a key that is absent', async () => {
      const target = await make()
      await target.put('acme/a.bin', bytes(1))
      await target.delete('acme/a.bin')
      await target.delete('acme/a.bin')
      expect(await target.get('acme/a.bin')).toBeUndefined()
      expect(await target.list('acme/')).toEqual([])
    })

    it('lists the keys that start with a prefix, in the order of the keys', async () => {
      const target = await make()
      for (const key of ['acme/e/b/meta.json', 'acme/e/a/v/2.bin', 'acme/e/a/v/1.bin', 'acme/x'])
        await target.put(key, bytes(1))
      await target.put('acme-2/e/a/meta.json', bytes(1))
      expect(await target.list('acme/e/')).toEqual([
        'acme/e/a/v/1.bin',
        'acme/e/a/v/2.bin',
        'acme/e/b/meta.json',
      ])
      // A prefix is text, not a folder: it can end in the middle of a name.
      expect(await target.list('acme/e/a/v/1')).toEqual(['acme/e/a/v/1.bin'])
      expect(await target.list('other/')).toEqual([])
    })

    it('treats % and _ in no special way in a prefix', async () => {
      const target = await make()
      await target.put('acme/ab.bin', bytes(1))
      expect(await target.list('acme/a_')).toEqual([])
      expect(await target.list('acme/%')).toEqual([])
    })

    it.each(['', '/acme', 'acme/', 'acme//a', 'acme/../b', 'acme/.hidden', 'Acme/a', 'acme/a b'])(
      'refuses the key %j',
      async key => {
        const target = await make()
        await expect(target.put(key, bytes(1))).rejects.toThrow(/key/)
        await expect(target.get(key)).rejects.toThrow(/key/)
        await expect(target.delete(key)).rejects.toThrow(/key/)
      },
    )
  })
}
