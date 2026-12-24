import { describe, expect, it } from 'vitest'
import { PollCheck, PollForm, PollMachine } from '../src/poll-machine.ts'

function started(): PollMachine {
  const m = new PollMachine()
  m.start()
  return m
}

describe('PollMachine', () => {
  it('starts with the poll, writes a draft, and goes back when the draft is done', () => {
    const m = started()
    expect(m.matches(PollForm.Closed)).toBe(true)
    m.write()
    expect(m.matches(PollForm.Writing)).toBe(true)
    m.done()
    expect(m.matches(PollForm.Closed)).toBe(true)
  })

  it('asks before it edits a poll that has votes', () => {
    const m = started()
    m.askFirst()
    expect(m.matches(PollForm.Asking)).toBe(true)
    m.write()
    expect(m.matches(PollForm.Writing)).toBe(true)
  })

  it('asks again when a vote came while the person wrote, and goes back to the form', () => {
    const m = started()
    m.write()
    m.askFirst()
    expect(m.matches(PollForm.Interrupted)).toBe(true)
    expect(m.can.relabel).toBe(false)
    m.write()
    expect(m.matches(PollForm.Writing)).toBe(true)
  })

  it('goes from the question to the labels, or back to the poll', () => {
    const m = started()
    m.askFirst()
    m.relabel()
    expect(m.matches(PollForm.Relabelling)).toBe(true)
    m.done()
    m.askFirst()
    m.done()
    expect(m.matches(PollForm.Closed)).toBe(true)
  })

  it('does not change the labels with no question first', () => {
    expect(started().can.relabel).toBe(false)
  })

  it('says that a draft has a problem, until the person changes it or leaves the form', () => {
    const m = started()
    m.write()
    m.rejected()
    expect(m.matches(PollCheck.Problem)).toBe(true)
    m.changed()
    expect(m.matches(PollCheck.Ok)).toBe(true)
    m.rejected()
    m.done()
    expect(m.matches(PollCheck.Ok)).toBe(true)
  })
})
