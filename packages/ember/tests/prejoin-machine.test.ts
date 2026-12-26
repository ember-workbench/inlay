import { describe, expect, it } from 'vitest'
import { Effect } from '../src/call-machine.ts'
import { Camera, Devices, Join, Microphone, Name, PrejoinMachine } from '../src/prejoin-machine.ts'

/** A machine that records each emit, in order. */
function recorded() {
  const m = new PrejoinMachine()
  const emits: string[] = []
  for (const name of ['askDevices', 'setMicrophone', 'setCamera', 'focusName', 'joinCall'] as const)
    m.on(m[name], () => emits.push(name))
  return { m, took: () => emits.splice(0) }
}

describe('PrejoinMachine', () => {
  it('asks for the devices first, with the microphone and the camera on', () => {
    const { m } = recorded()
    expect(m.matches(Devices.Asking)).toBe(true)
    expect(m.matches(Microphone.On)).toBe(true)
    expect(m.matches(Camera.On)).toBe(true)
    expect(m.matches(Name.Given)).toBe(true)
    expect(m.matches(Join.Waiting)).toBe(true)
    expect(m.can.join).toBe(false)
  })

  it('has the devices, then joins', () => {
    const { m, took } = recorded()
    m.devicesReady()
    expect(m.matches(Devices.Ready)).toBe(true)
    m.join()
    expect(m.matches(Join.Joined)).toBe(true)
    expect(took()).toEqual(['joinCall'])
    expect(m.can.join).toBe(false)
  })

  it('asks again after the browser gave no devices, and joins without them', () => {
    const { m, took } = recorded()
    m.devicesBlocked()
    expect(m.matches(Devices.Blocked)).toBe(true)
    m.askAgain()
    expect(m.matches(Devices.Retrying)).toBe(true)
    expect(took()).toEqual(['askDevices'])
    expect(m.can.askAgain).toBe(false)
    expect(m.can.join).toBe(false)
    m.answerSlow()
    expect(m.matches(Devices.Slow)).toBe(true)
    m.devicesBlocked()
    expect(m.matches(Devices.Blocked)).toBe(true)
    m.join()
    expect(m.matches(Join.Joined)).toBe(true)
  })

  it('turns the microphone and the camera off and on', () => {
    const { m, took } = recorded()
    m.devicesReady()
    m.muteMicrophone()
    m.stopCamera()
    expect(m.matches(Microphone.Off)).toBe(true)
    expect(m.matches(Camera.Off)).toBe(true)
    m.unmuteMicrophone()
    m.startCamera()
    expect(m.matches(Microphone.On)).toBe(true)
    expect(m.matches(Camera.On)).toBe(true)
    expect(took()).toEqual(['setMicrophone', 'setCamera', 'setMicrophone', 'setCamera'])
  })

  it('needs a name, and the problem goes when the person types one', () => {
    const { m, took } = recorded()
    m.devicesReady()
    m.joinWithoutName()
    expect(m.matches(Name.Missing)).toBe(true)
    expect(m.matches(Join.Waiting)).toBe(true)
    expect(took()).toEqual(['focusName'])
    m.nameGiven()
    expect(m.matches(Name.Given)).toBe(true)
  })
})

describe('PrejoinMachine: the blur of the preview', () => {
  it('asks for a blur, has it, and goes back to the plain camera, also while it loads', () => {
    const m = new PrejoinMachine()
    m.start()
    const asked: string[] = []
    m.on(m.askEffect, ({ level }) => asked.push(String(level)))
    m.on(m.stopEffect, () => asked.push('stop'))
    m.blur('strong')
    expect(m.matches(Effect.Loading)).toBe(true)
    m.effectOn()
    expect(m.matches(Effect.Strong)).toBe(true)
    m.blur('light')
    m.clearEffect()
    expect(m.matches(Effect.Off)).toBe(true)
    expect(m.wanted).toBeUndefined()
    m.blur('light')
    m.effectRefused()
    expect(m.matches(Effect.Failed)).toBe(true)
    expect(asked).toEqual(['strong', 'light', 'stop', 'light'])
    m.blur('image:office')
    m.effectOn()
    expect(m.matches(Effect.Image)).toBe(true)
    m.clearEffect()
    expect(m.matches(Effect.Off)).toBe(true)
  })
})
