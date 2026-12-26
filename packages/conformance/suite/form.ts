// Forms on each engine (FR-9): two people who type in two fields at the same time keep both
// values, because each field is its own key of the map `answers`.
import { afterEach, describe, expect, it } from 'vitest'
import { FORM_QUESTIONS, FormQuestions, RecordHistory, createDoc } from '@inlay-ts/core'
import { formAnswers } from '@inlay-ts/formwright'
import type { DocEngine, DocHandle } from '@dovetail-ts/crdt'
import { sync } from '../src/index.ts'

/** Runs the form tests on the documents of `engine`. */
export function formSuite(engine: () => DocEngine): void {
  const open: DocHandle[] = []
  afterEach(() => {
    for (const handle of open.splice(0)) handle.destroy()
  })

  describe('forms', () => {
    it('keep both values when two people type in two fields at the same time (FR-9)', () => {
      const ana = engine().create()
      open.push(ana)
      createDoc(ana, 'form')
      const ben = engine().load(ana.snapshot())
      open.push(ben)
      const anas = formAnswers(ana.map('answers'))
      const bens = formAnswers(ben.map('answers'))
      anas.adapter.set(anas.answers, 'title', 'Plan the release')
      bens.adapter.set(bens.answers, 'details', 'Ship on Tuesday')
      sync(ana, ben)
      const expected = { title: 'Plan the release', details: 'Ship on Tuesday' }
      expect(anas.answers).toEqual(expected)
      expect(bens.answers).toEqual(expected)
      anas.stop()
      bens.stop()
    })
  })
  /** Ana and Ben on one form that `write` starts. */
  function people(write: (form: FormQuestions, handle: DocHandle) => void = () => undefined) {
    const ana = engine().create()
    createDoc(ana, 'form')
    write(new FormQuestions(ana), ana)
    const ben = engine().load(ana.snapshot())
    open.push(ana, ben)
    const forms = [new FormQuestions(ana), new FormQuestions(ben)] as const
    return { ana, ben, forms, merge: () => sync(ana, ben) }
  }

  const labels = (form: FormQuestions) => form.list().map(question => question.label)

  describe('the questions of a form (ADR 0018)', () => {
    it('open a form from before the questions with its two questions, and write nothing', () => {
      const { ana, forms } = people((_, handle) => handle.map('answers').set('title', 'Lunch'))
      const before = ana.map(FORM_QUESTIONS).entries()
      expect(labels(forms[0])).toEqual(['Title', 'Place'])
      expect(forms[0].answer(forms[0].list()[0]!)).toBe('Lunch')
      expect(forms[0].progress).toEqual({ answered: 1, total: 2 })
      expect(ana.map(FORM_QUESTIONS).entries()).toEqual(before)
    })

    it('a change of an old form keeps its two questions, also for two people at the same time', () => {
      const { ana, forms, merge } = people((_, handle) => handle.map('answers').set('title', 'L'))
      forms[0].setLabel('place', 'Where do we eat?')
      forms[1].add('Which day?', 'choice')
      merge()
      for (const form of forms)
        expect(labels(form)).toEqual(['Title', 'Where do we eat?', 'Which day?'])
      // Each question can go. The form is then empty, and the two old questions do not come back.
      for (const { id } of forms[0].list()) forms[0].remove(id)
      expect(forms[0].list()).toEqual([])
      expect(ana.map('answers').get('title')).toBe('L')
    })

    it('a new form has no questions', () => {
      const { forms } = people()
      expect(forms[0].list()).toEqual([])
      expect(forms[0].progress).toEqual({ answered: 0, total: 0 })
    })

    it('keep the option that each person adds, and the label and the type of two people', () => {
      let id = ''
      const { forms, merge } = people(form => {
        id = form.add('Which day?')
        form.setType(id, 'choice')
      })
      forms[0].addOption(id, 'Friday')
      forms[1].addOption(id, 'Monday')
      forms[0].setLabel(id, 'What day?')
      forms[1].setRequired(id, true)
      merge()
      const [question] = forms[0].list()
      expect(forms[1].list()).toEqual([question])
      expect(question).toMatchObject({ type: 'choice', label: 'What day?', required: true })
      const options = question!.options.map(option => option.label)
      expect(options.slice(0, 2)).toEqual(['Option 1', 'Option 2'])
      expect(options.slice(2).sort()).toEqual(['Friday', 'Monday'])
    })

    it('the undo of Ana gives a deleted question back, with the answer that Ben wrote', () => {
      let id = ''
      const { ana, forms, merge } = people(form => {
        id = form.add('Who runs it?')
        form.add('Which day?')
      })
      const history = new RecordHistory(ana.map(FORM_QUESTIONS))
      const anas = new FormQuestions(ana, history.map)
      history.step(() => anas.remove(id))
      forms[1].setAnswer(id, 'Ray Kim')
      merge()
      expect(labels(forms[1])).toEqual(['Which day?'])
      history.undo()
      merge()
      for (const form of forms) {
        expect(labels(form)).toEqual(['Who runs it?', 'Which day?'])
        expect(form.answer(form.list()[0]!)).toBe('Ray Kim')
      }
    })

    it('the undo of a change of an old form leaves its two questions', () => {
      const { ana, forms } = people((_, handle) => handle.map('answers').set('title', 'L'))
      const history = new RecordHistory(ana.map(FORM_QUESTIONS))
      const anas = new FormQuestions(ana, history.map)
      history.step(() => anas.remove('place'))
      expect(labels(forms[0])).toEqual(['Title'])
      history.undo()
      expect(labels(forms[0])).toEqual(['Title', 'Place'])
    })

    it('an answer of a different type is no answer, and it comes back with the type', () => {
      let id = ''
      const { ana, forms } = people(form => (id = form.add('How many?', 'number')))
      const [form] = forms
      const answer = () => form.answer(form.list()[0]!)
      form.setAnswer(id, 12)
      expect(answer()).toBe(12)
      form.setType(id, 'date')
      expect(answer()).toBeUndefined()
      ana.map('answers').set(id, '2027-01-12')
      expect(answer()).toBe('2027-01-12')
      form.setType(id, 'choice')
      expect(answer()).toBeUndefined()
      form.setAnswer(id, form.list()[0]!.options[1]!.id)
      expect(answer()).toBe(form.list()[0]!.options[1]!.id)
      form.setAnswer(id, '')
      expect(ana.map('answers').get(id)).toBeUndefined()
    })

    it('duplicate and move a question, with a copy of its options', () => {
      let id = ''
      const { forms } = people(form => {
        id = form.add('Which day?', 'short')
        form.setType(id, 'choice')
        form.add('Who?')
      })
      const [form] = forms
      form.setAnswer(id, form.list()[0]!.options[0]!.id)
      const copy = form.duplicate(id)
      expect(labels(form)).toEqual(['Which day?', 'Which day?', 'Who?'])
      expect(form.list()[1]!.options.map(option => option.label)).toEqual(['Option 1', 'Option 2'])
      expect(form.answer(form.list()[1]!)).toBeUndefined()
      form.move(copy, { after: form.list()[2]!.id })
      expect(labels(form)).toEqual(['Which day?', 'Who?', 'Which day?'])
    })

    it('does not show a record of a peer that is not a question', () => {
      const { ana, forms } = people(form => void form.add('Who?'))
      ana.map(FORM_QUESTIONS).set('bad', { id: 'bad', rank: 'V', parent: null, type: 'script' })
      expect(labels(forms[0])).toEqual(['Who?'])
    })
  })
}
