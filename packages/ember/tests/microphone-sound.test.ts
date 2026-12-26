// The microphone of the user with and without the sound engine, on a call in memory.
import { describe, expect, it } from 'vitest'
import type { CallLike, CallMediaTrack } from '../src/call.ts'
import { MicrophoneSound } from '../src/microphone-sound.ts'
import type { SoundEffect } from '../src/sound-effect.ts'

const track = (id: string): CallMediaTrack => ({ id, kind: 'audio', enabled: true })

function setup() {
  let local: CallMediaTrack | undefined = track('microphone')
  const log: string[] = []
  const held: (() => void)[] = []
  const state = { refuse: false, hold: false, release: () => held.splice(0).forEach(go => go()) }
  const call = {
    local: () => local,
    muted: () => !(local?.enabled ?? false),
    replace: (_: string, next: CallMediaTrack) => {
      local = next
      log.push(`call has ${next.id}`)
    },
  } as unknown as CallLike
  let runs = 0
  const engine: SoundEffect = {
    async start(microphone) {
      const id = `${microphone.id} filtered ${++runs}`
      if (state.hold) await new Promise<void>(resolve => held.push(resolve))
      if (state.refuse) throw new Error('no audio')
      return { track: track(id), stop: () => log.push(`stop ${id}`) }
    },
  }
  const sound = new MicrophoneSound(call)
  return { call, log, state, engine, sound, set: (next?: CallMediaTrack) => (local = next) }
}

describe('MicrophoneSound', () => {
  it('gives the track of the engine to the call, and the plain microphone back', async () => {
    const { log, engine, sound } = setup()
    expect(await sound.start(engine)).toBe('on')
    expect(log).toEqual(['call has microphone filtered 1'])
    expect(sound.microphone?.id).toBe('microphone')
    sound.plain()
    expect(log.slice(1)).toEqual(['call has microphone', 'stop microphone filtered 1'])
    sound.plain()
    expect(log).toHaveLength(3)
  })

  it('stays muted, and turns the microphone under the engine off too', async () => {
    const { call, engine, sound } = setup()
    const microphone = call.local('audio')!
    microphone.enabled = false
    await sound.start(engine)
    expect(call.local('audio')!.enabled).toBe(false)
    call.local('audio')!.enabled = true
    sound.sync()
    expect(microphone.enabled).toBe(true)
    call.local('audio')!.enabled = false
    sound.sync()
    expect(microphone.enabled).toBe(false)
    // The plain microphone is muted as the track before it.
    call.local('audio')!.enabled = true
    sound.plain()
    expect(call.local('audio')).toBe(microphone)
    expect(microphone.enabled).toBe(true)
  })

  it('keeps the plain microphone when the engine refuses, or with no microphone', async () => {
    const { call, log, state, engine, sound, set } = setup()
    state.refuse = true
    expect(await sound.start(engine)).toBe('refused')
    expect(await sound.start(undefined)).toBe('refused')
    expect(call.local('audio')?.id).toBe('microphone')
    set(undefined)
    expect(await sound.start(engine)).toBe('refused')
    expect(log).toEqual([])
  })

  it('forgets a start that is old: the user turned it off', async () => {
    const { log, state, engine, sound } = setup()
    state.hold = true
    const off = sound.start(engine)
    sound.plain()
    state.release()
    expect(await off).toBe('old')
    const refused = sound.start(engine)
    sound.plain()
    state.refuse = true
    state.release()
    expect(await refused).toBe('old')
    expect(log).toEqual(['stop microphone filtered 1'])
  })

  it('starts again for a microphone that changed while the engine started', async () => {
    const { log, state, engine, sound, set } = setup()
    state.hold = true
    const changed = sound.start(engine)
    set(track('headset'))
    state.hold = false
    state.release()
    expect(await changed).toBe('on')
    expect(log).toEqual(['stop microphone filtered 1', 'call has headset filtered 2'])
  })

  it('stops the engine when the call gets a different microphone', async () => {
    const { call, log, engine, sound, set } = setup()
    await sound.start(engine)
    set(track('headset'))
    expect(sound.sync()).toBe(false)
    expect(sound.sync()).toBe(true)
    expect(sound.microphone?.id).toBe('headset')
    expect(call.local('audio')?.id).toBe('headset')
    expect(log.at(-1)).toBe('stop microphone filtered 1')
  })
})
