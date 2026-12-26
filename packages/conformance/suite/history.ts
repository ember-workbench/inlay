// The undo of one person while a different person writes. Loro has no undo for shared maps, so
// `RecordHistory` does not use the undo of the engine: these tests run on each engine.
import { afterEach, describe, expect, it } from 'vitest'
import { RecordHistory, records } from '@inlay-ts/core'
import { sync } from '../src/index.ts'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'

const NAME = 'records:test'

/** Runs the undo tests on the documents of `engine`. */
export function historySuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []

  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  /** Ana and Ben on one document with the records `one` and `two`. Ana has a history. */
  function people() {
    const ana = engine().create()
    records(ana.map(NAME)).put({ id: 'one', title: 'One' })
    records(ana.map(NAME)).put({ id: 'two', title: 'Two' })
    const ben = engine().load(ana.snapshot())
    open.push(ana, ben)
    const history = new RecordHistory(ana.map(NAME))
    const titles = (handle: DocHandle) =>
      records(handle.map(NAME))
        .children(null)
        .map(record => record['title'])
    return {
      history,
      ana: records(history.map),
      ben: records(ben.map(NAME)),
      merge: () => sync(ana, ben),
      /** The titles that the two people see, in order. They must be the same. */
      titles: () => {
        expect(titles(ana)).toEqual(titles(ben))
        return titles(ana)
      },
    }
  }

  describe('the undo of one person', () => {
    it('gives a deleted record back, with the work that the other person did on it', () => {
      const { ana, ben, history, merge, titles } = people()
      history.step(() => ana.remove('one'))
      ben.setField('one', 'title', 'One of Ben')
      merge()
      expect(titles()).toEqual(['Two'])
      history.undo()
      merge()
      expect(titles()).toEqual(['One of Ben', 'Two'])
    })

    it('does not take back a change of the other person', () => {
      const { ana, ben, history, merge, titles } = people()
      ana.setField('two', 'title', 'Two of Ana')
      merge()
      ben.setField('two', 'title', 'Two of Ben')
      ben.setField('one', 'title', 'One of Ben')
      merge()
      // Ben wrote the same field after Ana, so nothing of Ana is there to take back.
      expect(history.canUndo).toBe(false)
      expect(history.undo()).toBe(false)
      merge()
      expect(titles()).toEqual(['One of Ben', 'Two of Ben'])
    })

    it('puts a moved record back, and keeps the title that the other person wrote', () => {
      const { ana, ben, history, merge, titles } = people()
      history.step(() => ana.move('two', { before: 'one' }))
      ben.setField('two', 'title', 'Two of Ben')
      merge()
      expect(titles()).toEqual(['Two of Ben', 'One'])
      history.undo()
      merge()
      expect(titles()).toEqual(['One', 'Two of Ben'])
      history.redo()
      merge()
      expect(titles()).toEqual(['Two of Ben', 'One'])
    })
  })
}
