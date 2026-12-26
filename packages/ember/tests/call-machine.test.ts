import { describe, expect, it } from 'vitest'
import {
  CallMachine,
  Captions,
  Device,
  Effect,
  Pin,
  SelfView,
  Share,
  Sound,
  Stage,
  Transcript,
} from '../src/call-machine.ts'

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

  it('removes the keyboard sound, and gives the plain microphone back', () => {
    const m = new CallMachine()
    const emits: string[] = []
    m.on(m.askSound, () => emits.push('ask'))
    m.on(m.stopSound, () => emits.push('stop'))
    expect(m.matches(Sound.Off)).toBe(true)
    m.removeKeyboard()
    expect(m.matches(Sound.Loading)).toBe(true)
    m.soundOn()
    expect(m.matches(Sound.On)).toBe(true)
    // A new microphone needs it again.
    m.removeKeyboard()
    m.soundRefused()
    expect(m.matches(Sound.Failed)).toBe(true)
    m.removeKeyboard()
    m.plainSound()
    expect(m.matches(Sound.Off)).toBe(true)
    expect(m.can.plainSound).toBe(false)
    expect(emits).toEqual(['ask', 'ask', 'ask', 'stop'])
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

describe('CallMachine: the view of the user', () => {
  it('hides the own tile, and shows it again', () => {
    const m = new CallMachine()
    expect(m.matches(SelfView.Shown)).toBe(true)
    expect(m.can.showSelf).toBe(false)
    m.hideSelf()
    expect(m.matches(SelfView.Hidden)).toBe(true)
    expect(m.can.hideSelf).toBe(false)
    m.showSelf()
    expect(m.matches(SelfView.Shown)).toBe(true)
  })

  it('pins one tile, pins an other tile in its place, and removes the pin', () => {
    const m = new CallMachine()
    expect(m.matches(Pin.None)).toBe(true)
    expect(m.pinned).toBeUndefined()
    m.pinTile('ben')
    expect(m.matches(Pin.Pinned)).toBe(true)
    expect(m.pinned).toBe('ben')
    m.pinTile('chi')
    expect(m.pinned).toBe('chi')
    m.unpin()
    expect(m.matches(Pin.None)).toBe(true)
    expect(m.pinned).toBeUndefined()
    expect(m.can.unpin).toBe(false)
  })

  it('the share and the view of the user do not change each other', () => {
    const m = new CallMachine()
    m.hideSelf()
    m.pinTile('ben')
    m.shareScreen()
    m.screenGranted()
    expect(m.matches(Share.On)).toBe(true)
    expect(m.matches(SelfView.Hidden)).toBe(true)
    expect(m.pinned).toBe('ben')
  })
})

describe('CallMachine: the devices', () => {
  it('changes a device, and says so when the browser refuses it', () => {
    const m = new CallMachine()
    const asked: string[] = []
    m.on(m.askDevice, ({ kind, id }) => asked.push(`${String(kind)} ${String(id)}`))
    expect(m.matches(Device.Steady)).toBe(true)
    m.changeDevice('audio', 'mic-headset')
    expect(m.matches(Device.Changing)).toBe(true)
    // One change at a time: the browser answers the first one first.
    expect(m.can.changeDevice).toBe(false)
    m.deviceChanged()
    expect(m.matches(Device.Steady)).toBe(true)
    m.changeDevice('video', 'cam-usb')
    m.deviceRefused()
    expect(m.matches(Device.Failed)).toBe(true)
    m.changeDevice('video', 'cam-front')
    m.deviceChanged()
    expect(m.matches(Device.Steady)).toBe(true)
    expect(asked).toEqual(['audio mic-headset', 'video cam-usb', 'video cam-front'])
  })
})

describe('CallMachine: captions and the stage', () => {
  it('turns the captions on and off', () => {
    const m = new CallMachine()
    expect(m.matches(Captions.Off)).toBe(true)
    m.showCaptions()
    expect(m.matches(Captions.On)).toBe(true)
    expect(m.can.showCaptions).toBe(false)
    m.hideCaptions()
    expect(m.matches(Captions.Off)).toBe(true)
  })

  it('asks the browser for full screen, and for the window again', () => {
    const m = new CallMachine()
    const asked: string[] = []
    m.on(m.askFull, () => asked.push('full'))
    m.on(m.askFloating, () => asked.push('floating'))
    m.on(m.askWindow, () => asked.push('window'))
    expect(m.matches(Stage.Window)).toBe(true)
    m.enterFull()
    expect(m.matches(Stage.Full)).toBe(true)
    // One stage at a time: no floating window while the call fills the screen.
    expect(m.can.enterFloating).toBe(false)
    m.leaveStage()
    expect(m.matches(Stage.Window)).toBe(true)
    expect(asked).toEqual(['full', 'window'])
  })

  it('goes back to the window when the browser ends the stage, and asks the browser nothing', () => {
    const m = new CallMachine()
    const asked: string[] = []
    m.on(m.askFloating, () => asked.push('floating'))
    m.on(m.askWindow, () => asked.push('window'))
    m.enterFloating()
    expect(m.matches(Stage.Floating)).toBe(true)
    m.stageEnded()
    expect(m.matches(Stage.Window)).toBe(true)
    expect(m.can.stageEnded).toBe(false)
    expect(asked).toEqual(['floating'])
  })
})

describe('CallMachine: the video effect', () => {
  it('asks for the blur, and has its level when the engine has it', () => {
    const m = new CallMachine()
    const asked: string[] = []
    m.on(m.askEffect, ({ level }) => asked.push(String(level)))
    m.on(m.stopEffect, () => asked.push('stop'))
    expect(m.matches(Effect.Off)).toBe(true)
    expect(m.can.clearEffect).toBe(false)
    m.blur('light')
    expect(m.matches(Effect.Loading)).toBe(true)
    // While it loads, the user can ask for an other level, or for none.
    expect(m.can.blur).toBe(true)
    expect(m.can.clearEffect).toBe(true)
    m.effectLight()
    expect(m.matches(Effect.Light)).toBe(true)
    m.blur('strong')
    m.effectStrong()
    expect(m.matches(Effect.Strong)).toBe(true)
    m.clearEffect()
    expect(m.matches(Effect.Off)).toBe(true)
    expect(asked).toEqual(['light', 'strong', 'stop'])
  })

  it('says so when the engine refuses, and the user can try again or go back to no effect', () => {
    const m = new CallMachine()
    m.blur('strong')
    m.effectRefused()
    expect(m.matches(Effect.Failed)).toBe(true)
    expect(m.wanted).toBe('strong')
    m.blur('strong')
    expect(m.matches(Effect.Loading)).toBe(true)
    m.effectRefused()
    m.clearEffect()
    expect(m.matches(Effect.Off)).toBe(true)
  })
})
