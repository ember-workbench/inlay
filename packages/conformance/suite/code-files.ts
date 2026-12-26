// The files of a code document with two people (ADR 0019). Only the Yjs engine has `code`.
import { afterEach, describe, expect, it } from 'vitest'
import { CodeFiles, createDoc } from '@inlay-ts/core'
import { sync } from '../src/index.ts'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'

/** Runs the tests of the files on the documents of `engine`. */
export function codeFilesSuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []

  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  /** Two people on one code document that `write` starts. */
  function people(write: (handle: DocHandle) => void = () => undefined) {
    const ana = engine().create()
    createDoc(ana, 'code')
    write(ana)
    const ben = engine().load(ana.snapshot())
    open.push(ana, ben)
    return { ana, ben, merge: () => sync(ana, ben) }
  }

  const names = (handle: DocHandle) => new CodeFiles(handle).list().map(file => file.name)

  describe('the files of a code document', () => {
    it('open a document from before the files with its one text, and write nothing', () => {
      const { ana } = people(handle => handle.text('code').insert(0, 'let a = 1'))
      const before = ana.encodeStateVector()
      expect(new CodeFiles(ana).list()).toEqual([{ id: 'code', name: 'main.js', text: 'code' }])
      expect(new CodeFiles(ana).empty).toBe(false)
      expect(ana.encodeStateVector()).toEqual(before)
    })

    it('open the old demo with its two files', () => {
      const { ana } = people(handle => {
        handle.text('code').insert(0, 'import "./math.js"')
        handle.text('file:math.js').insert(0, 'export {}')
      })
      expect(names(ana)).toEqual(['main.js', 'math.js'])
      new CodeFiles(ana).add('new.js')
      expect(names(ana)).toEqual(['main.js', 'math.js', 'new.js'])
    })

    it('a new document has one empty file with no name', () => {
      const { ana } = people()
      expect(names(ana)).toEqual(['untitled'])
      expect(new CodeFiles(ana).empty).toBe(true)
    })

    it('keep the file that each person adds at the same time, also with one name', () => {
      const { ana, ben, merge } = people(handle => handle.text('code').insert(0, 'x'))
      const one = new CodeFiles(ana).add('verify.js')
      const two = new CodeFiles(ben).add('verify.js')
      ana.text(one.text).insert(0, 'of Ana')
      ben.text(two.text).insert(0, 'of Ben')
      merge()
      expect(names(ana)).toEqual(['main.js', 'verify.js', 'verify.js'])
      expect(new CodeFiles(ana).list()).toEqual(new CodeFiles(ben).list())
      for (const handle of [ana, ben]) {
        expect(handle.text(one.text).toString()).toBe('of Ana')
        expect(handle.text(two.text).toString()).toBe('of Ben')
      }
    })

    it('keep a new name while a different person writes in the file and adds one', () => {
      const { ana, ben, merge } = people(handle => handle.text('code').insert(0, 'let a'))
      new CodeFiles(ana).rename('code', '  restore.js ')
      ben.text('code').insert(5, ' = 1')
      new CodeFiles(ben).add('verify.js')
      merge()
      expect(names(ana)).toEqual(['restore.js', 'verify.js'])
      expect(names(ben)).toEqual(['restore.js', 'verify.js'])
      expect(ana.text('code').toString()).toBe('let a = 1')
    })

    it('a text that is not a name changes nothing, and a new file gets a name', () => {
      const { ana } = people(handle => handle.text('code').insert(0, 'x'))
      const files = new CodeFiles(ana)
      files.rename('code', ' \n ')
      expect(names(ana)).toEqual(['main.js'])
      files.add('')
      expect(names(ana)).toEqual(['main.js', 'untitled'])
    })

    it('does not show a record of a peer that points to a different part of the document', () => {
      const { ana } = people(handle => handle.text('code').insert(0, 'x'))
      ana.map('records:files').set('bad', {
        id: 'bad',
        rank: 'V',
        parent: null,
        name: 'bad.js',
        text: 'inlay:meta',
      })
      ana.map('records:files').set('worse', { id: 'worse', rank: 'W', parent: null, name: 7 })
      expect(names(ana)).toEqual(['main.js'])
    })

    it('tells its listeners about a file of a different person', () => {
      const { ana, ben, merge } = people()
      let changes = 0
      const stop = new CodeFiles(ana).onChange(() => changes++)
      new CodeFiles(ben).add('verify.js')
      merge()
      expect(changes).toBeGreaterThan(0)
      stop()
    })
  })
}
