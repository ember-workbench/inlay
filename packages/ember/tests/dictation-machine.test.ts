import { describe, expect, it } from 'vitest'
import { DictationMachine, Listen } from '../src/dictation-machine.ts'

describe('DictationMachine', () => {
  it('starts, listens, and stops', () => {
    const m = new DictationMachine()
    expect(m.matches(Listen.Off)).toBe(true)
    m.begin()
    expect(m.matches(Listen.Starting)).toBe(true)
    m.engineStarted()
    expect(m.matches(Listen.Listening)).toBe(true)
    m.engineStarted()
    expect(m.matches(Listen.Listening)).toBe(true)
    m.end()
    expect(m.matches(Listen.Off)).toBe(true)
  })

  it('fails with no microphone or no engine, and starts again', () => {
    const m = new DictationMachine()
    m.begin()
    m.failed()
    expect(m.matches(Listen.Failed)).toBe(true)
    expect(m.can.end).toBe(false)
    m.begin()
    m.engineStarted()
    m.failed()
    expect(m.matches(Listen.Failed)).toBe(true)
  })
})
