import { describe, expect, it } from 'vitest'
import { CallMachine, Share, Transcript } from '../src/call-machine.ts'

function recorded() {
  const m = new CallMachine()
  const emits: string[] = []
  for (const name of ['askScreen', 'stopScreen'] as const) m.on(m[name], () => emits.push(name))
  return { m, took: () => emits.splice(0) }
}

describe('CallMachine', () => {
  it('shares the screen, and stops the share', () => {
    const { m, took } = recorded()
    expect(m.matches(Share.None)).toBe(true)
    m.shareScreen()
    expect(m.matches(Share.Asking)).toBe(true)
    expect(took()).toEqual(['askScreen'])
    expect(m.can.shareScreen).toBe(false)
    m.screenGranted()
    expect(m.matches(Share.On)).toBe(true)
    m.stopShare()
    expect(m.matches(Share.None)).toBe(true)
    expect(took()).toEqual(['stopScreen'])
  })

  it('says so when the share did not start, and tries again', () => {
    const { m, took } = recorded()
    m.shareScreen()
    m.screenRefused()
    expect(m.matches(Share.Failed)).toBe(true)
    m.shareScreen()
    expect(m.matches(Share.Asking)).toBe(true)
    m.screenRefused()
    m.stopShare()
    expect(m.matches(Share.None)).toBe(true)
    expect(took()).toEqual(['askScreen', 'askScreen', 'stopScreen'])
  })

  it('stops the share when the browser ends the track', () => {
    const { m, took } = recorded()
    m.shareScreen()
    m.screenGranted()
    took()
    m.screenEnded()
    expect(m.matches(Share.None)).toBe(true)
    expect(took()).toEqual(['stopScreen'])
  })

  it('has the transcript of the user on, failed, or off', () => {
    const { m } = recorded()
    expect(m.matches(Transcript.Off)).toBe(true)
    m.transcriberStarted('host')
    expect(m.matches(Transcript.On)).toBe(true)
    expect(m.place).toBe('host')
    m.transcriberStarted('device')
    expect(m.place).toBe('device')
    m.transcriberFailed()
    expect(m.matches(Transcript.Failed)).toBe(true)
    expect(m.place).toBeUndefined()
    m.transcriberStopped()
    expect(m.matches(Transcript.Off)).toBe(true)
  })
})
