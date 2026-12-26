import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { registerTranscriber } from '@inlay-ts/core'
import type { Transcriber, TranscriptText } from '@inlay-ts/core'
import { SetupMachine } from '../src/setup-machine.ts'
import { SetupVoice, VOICE_ERRORS } from '../src/setup-voice.ts'
import type { SetupSpeaker } from '../src/setup-voice.ts'

/** A transcriber of the tests: `say` gives it text, as a person who talks. */
class FakeEngine implements Transcriber {
  static last: FakeEngine | undefined
  onText: ((text: TranscriptText) => void) | undefined
  onEnd: (() => void) | undefined
  track: MediaStreamTrack | undefined
  stopped = false
  start(track: MediaStreamTrack, onText: (text: TranscriptText) => void, onEnd?: () => void) {
    FakeEngine.last = this
    this.track = track
    this.onText = onText
    this.onEnd = onEnd
  }
  stop() {
    this.stopped = true
  }
  say(text: string, final = true) {
    this.onText?.({ text, final })
  }
}

class FakeTrack {
  enabled = true
  stopped = false
  stop() {
    this.stopped = true
  }
}

function fakeMicrophone() {
  const track = new FakeTrack()
  const stream = {
    getAudioTracks: () => [track],
    getTracks: () => [track],
  } as unknown as MediaStream
  return { track, open: vi.fn(async () => stream) }
}

class FakeSpeaker implements SetupSpeaker {
  said: string[] = []
  #end: (() => void) | undefined
  speak(text: string) {
    this.said.push(text)
    return new Promise<void>(resolve => (this.#end = resolve))
  }
  cancel() {
    this.#end?.()
  }
  finish() {
    this.#end?.()
  }
}

let removers: (() => void)[] = []

beforeEach(() => {
  vi.useFakeTimers()
  FakeEngine.last = undefined
  removers = [
    registerTranscriber('voice-fake', { audio: 'host', create: () => new FakeEngine() }),
    registerTranscriber('voice-browser-fake', {
      audio: 'third-party',
      create: () => new FakeEngine(),
    }),
    registerTranscriber('voice-broken', {
      audio: 'device',
      create: () => {
        throw new Error('No engine.')
      },
    }),
  ]
})

afterEach(() => {
  for (const remove of removers) remove()
  vi.useRealTimers()
})

const flush = async () => {
  for (let index = 0; index < 5; index++) await Promise.resolve()
}

describe('SetupVoice', () => {
  it('listens, sends what the person said after a pause, and reads the reply', async () => {
    const microphone = fakeMicrophone()
    const speaker = new FakeSpeaker()
    const sent: string[] = []
    const voice = new SetupVoice({
      transcription: [{ engine: 'voice-broken' }, { engine: 'voice-fake' }],
      microphone: microphone.open,
      speaker,
      send: async text => {
        sent.push(text)
        return 'Thursday at ten. What is on the agenda?'
      },
    })
    await voice.start()
    expect(voice.state).toBe('listening')
    expect(voice.audio).toBe('host')
    const engine = FakeEngine.last!
    engine.say('Throughline weekly', false)
    expect(voice.hearing).toBe('Throughline weekly')
    engine.say('Throughline weekly.')
    engine.say('Thursday at ten', false)
    expect(voice.hearing).toBe('Throughline weekly. Thursday at ten')
    engine.say('Thursday at ten.')
    // The transcript server sends a final text after 0.7 s of silence: the page waits 0.4 s more.
    vi.advanceTimersByTime(350)
    expect(sent).toEqual([])
    vi.advanceTimersByTime(100)
    await flush()
    expect(sent).toEqual(['Throughline weekly. Thursday at ten.'])
    expect(voice.hearing).toBe('')
    expect(voice.state).toBe('speaking')
    expect(speaker.said).toEqual(['Thursday at ten. What is on the agenda?'])
    // The page does not take its own reply as speech of the person.
    engine.say('Thursday at ten. What is on the agenda?')
    speaker.finish()
    await flush()
    expect(voice.state).toBe('listening')
    vi.advanceTimersByTime(2000)
    await flush()
    expect(sent).toHaveLength(1)
  })

  it('skips the rest of a reply', async () => {
    const speaker = new FakeSpeaker()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      speaker,
      send: async () => 'A long reply.',
    })
    await voice.start()
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(voice.state).toBe('speaking')
    voice.skip()
    await flush()
    expect(voice.state).toBe('listening')
  })

  it('does not read the reply when reading is off, and takes no speech while muted', async () => {
    const microphone = fakeMicrophone()
    const speaker = new FakeSpeaker()
    const sent: string[] = []
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      speaker,
      send: async text => {
        sent.push(text)
        return 'Done.'
      },
    })
    await voice.start()
    voice.setReadAloud(false)
    voice.setMuted(true)
    expect(microphone.track.enabled).toBe(false)
    FakeEngine.last!.say('Not this.')
    vi.advanceTimersByTime(2000)
    await flush()
    expect(sent).toEqual([])
    voice.setMuted(false)
    FakeEngine.last!.say('This.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(sent).toEqual(['This.'])
    expect(speaker.said).toEqual([])
    expect(voice.state).toBe('listening')
  })

  it('stops the engine and the microphone', async () => {
    const microphone = fakeMicrophone()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      send: async () => '',
    })
    await voice.start()
    const engine = FakeEngine.last!
    voice.stop()
    expect(voice.state).toBe('off')
    expect(engine.stopped).toBe(true)
    expect(microphone.track.stopped).toBe(true)
  })

  it('takes the next engine when one ends, and fails when none is left', async () => {
    const voice = new SetupVoice({
      transcription: [{ engine: 'voice-fake' }, { engine: 'voice-fake' }],
      microphone: fakeMicrophone().open,
      send: async () => '',
    })
    await voice.start()
    const first = FakeEngine.last!
    first.onEnd?.()
    expect(FakeEngine.last).not.toBe(first)
    expect(voice.state).toBe('listening')
    FakeEngine.last!.onEnd?.()
    expect(voice.state).toBe('failed')
    expect(voice.error).toBe('Talking does not work in this browser. Type instead.')
  })

  it('listens with no level when the meter cannot start', async () => {
    const microphone = fakeMicrophone()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      meter: () => {
        throw new Error('No Web Audio.')
      },
      send: async () => '',
    })
    await voice.start()
    expect(voice.state).toBe('listening')
    await voice.chooseMicrophone('desk')
    expect(voice.state).toBe('listening')
    vi.advanceTimersByTime(200)
    expect(voice.level).toBe(0)
    voice.stop()
    expect(microphone.track.stopped).toBe(true)
  })

  it('stops a chosen microphone that has no sound', async () => {
    const picture = new FakeTrack()
    const microphone = fakeMicrophone()
    const silent = { getAudioTracks: () => [], getTracks: () => [picture] }
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: id =>
        id === undefined ? microphone.open() : Promise.resolve(silent as unknown as MediaStream),
      send: async () => '',
    })
    await voice.start()
    await voice.chooseMicrophone('desk')
    expect(voice.state).toBe('failed')
    expect(voice.error).toBe(VOICE_ERRORS.microphone)
    expect(picture.stopped).toBe(true)
  })

  it('says so when the page cannot use the microphone', async () => {
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: async () => {
        throw new DOMException('Permission denied', 'NotAllowedError')
      },
      send: async () => '',
    })
    await voice.start()
    expect(voice.state).toBe('failed')
    expect(voice.error).toBe(
      'The page cannot use your microphone. Allow it in the browser, or type instead.',
    )
  })
  it('turns the microphone off while the agent works and speaks, then listens with a new engine', async () => {
    const microphone = fakeMicrophone()
    const speaker = new FakeSpeaker()
    const sent: string[] = []
    let answer: (reply: string) => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      speaker,
      send: text => {
        sent.push(text)
        return new Promise<string>(resolve => (answer = resolve))
      },
    })
    await voice.start()
    const first = FakeEngine.last!
    first.say('Book Monday.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(voice.state).toBe('working')
    expect(microphone.track.enabled).toBe(false)
    expect(first.stopped).toBe(true)
    answer('Monday at ten works.')
    await flush()
    expect(voice.state).toBe('speaking')
    expect(microphone.track.enabled).toBe(false)
    speaker.finish()
    await flush()
    expect(voice.state).toBe('listening')
    expect(microphone.track.enabled).toBe(true)
    const second = FakeEngine.last!
    expect(second).not.toBe(first)
    // The transcript of the reply comes late from the old engine: it does not go to the agent.
    first.say('Monday at ten works.')
    vi.advanceTimersByTime(2000)
    await flush()
    expect(sent).toEqual(['Book Monday.'])
    second.say('Add an agenda.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(sent).toEqual(['Book Monday.', 'Add an agenda.'])
  })

  it('keeps the microphone off after the reply when the person muted it', async () => {
    const microphone = fakeMicrophone()
    const speaker = new FakeSpeaker()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      speaker,
      send: async () => 'Done.',
    })
    await voice.start()
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(1300)
    await flush()
    voice.setMuted(true)
    speaker.finish()
    await flush()
    expect(voice.state).toBe('listening')
    expect(microphone.track.enabled).toBe(false)
  })

  it('has the level of the microphone while it listens, of the voice while it speaks, and none while the agent works', async () => {
    let micLevel = 0.4
    const speaker = Object.assign(new FakeSpeaker(), { level: () => 0.7 })
    let answer: (reply: string) => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      meter: () => ({ read: () => micLevel, stop: () => undefined }),
      speaker,
      send: () => new Promise<string>(resolve => (answer = resolve)),
    })
    await voice.start()
    vi.advanceTimersByTime(50)
    expect(voice.level).toBe(0.4)
    micLevel = 0.9
    vi.advanceTimersByTime(50)
    expect(voice.level).toBe(0.9)
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(voice.state).toBe('working')
    expect(voice.level).toBe(0)
    answer('Hi.')
    await flush()
    vi.advanceTimersByTime(50)
    expect(voice.state).toBe('speaking')
    expect(voice.level).toBe(0.7)
    voice.stop()
    expect(voice.level).toBe(0)
  })

  it('opens the microphone that the person chooses, and changes it while it listens', async () => {
    const microphone = fakeMicrophone()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      send: async () => '',
    })
    await voice.chooseMicrophone('usb')
    expect(microphone.open).not.toHaveBeenCalled()
    await voice.start()
    expect(microphone.open).toHaveBeenLastCalledWith('usb')
    const before = FakeEngine.last!
    await voice.chooseMicrophone('headset')
    expect(microphone.open).toHaveBeenLastCalledWith('headset')
    expect(microphone.track.stopped).toBe(true)
    expect(before.stopped).toBe(true)
    expect(voice.state).toBe('listening')
    expect(voice.microphoneId).toBe('headset')
  })

  it('reads the replies with the voice that the person chooses', async () => {
    const first = new FakeSpeaker()
    const second = new FakeSpeaker()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      speaker: first,
      send: async () => 'Hi.',
    })
    await voice.start()
    voice.setSpeaker(second)
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(1300)
    await flush()
    expect(first.said).toEqual([])
    expect(second.said).toEqual(['Hi.'])
  })
  it('waits 0.8 s after the speech of an engine that is not the transcript server', async () => {
    const sent: string[] = []
    const voice = new SetupVoice({
      transcription: { engine: 'voice-browser-fake', allowThirdParty: true },
      microphone: fakeMicrophone().open,
      send: async text => {
        sent.push(text)
        return ''
      },
    })
    await voice.start()
    FakeEngine.last!.say('Hello there.')
    vi.advanceTimersByTime(750)
    expect(sent).toEqual([])
    vi.advanceTimersByTime(100)
    await flush()
    expect(sent).toEqual(['Hello there.'])
  })

  it('reads the reply while the agent writes it, and listens again when both end', async () => {
    const microphone = fakeMicrophone()
    const updates: string[] = []
    let closed = false
    let endReading: () => void = () => undefined
    const speaker: SetupSpeaker = {
      speak: () => Promise.reject(new Error('The page reads the reply as it grows.')),
      cancel: () => endReading(),
      open: () => ({
        update: text => updates.push(text),
        close: () => (closed = true),
        done: new Promise<void>(resolve => (endReading = resolve)),
      }),
    }
    let write: (text: string) => void = () => undefined
    let answer: (reply: string) => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      speaker,
      send: (_text, onReply) => {
        write = text => onReply?.(text)
        return new Promise<string>(resolve => (answer = resolve))
      },
    })
    await voice.start()
    FakeEngine.last!.say('Book Monday.')
    vi.advanceTimersByTime(500)
    await flush()
    expect(voice.state).toBe('working')
    write('')
    expect(voice.state).toBe('working')
    write('Monday at ten works.')
    expect(voice.state).toBe('speaking')
    expect(microphone.track.enabled).toBe(false)
    write('Monday at ten works. Do you want an agenda?')
    answer('Monday at ten works. Do you want an agenda?')
    await flush()
    expect(updates).toEqual([
      'Monday at ten works.',
      'Monday at ten works. Do you want an agenda?',
      'Monday at ten works. Do you want an agenda?',
    ])
    expect(closed).toBe(true)
    expect(voice.state).toBe('speaking')
    endReading()
    await flush()
    expect(voice.state).toBe('listening')
    expect(microphone.track.enabled).toBe(true)
  })

  it('stops the reading at a skip, and reads no more of that reply', async () => {
    const updates: string[] = []
    let endReading: () => void = () => undefined
    const speaker: SetupSpeaker = {
      speak: () => Promise.resolve(),
      cancel: () => endReading(),
      open: () => ({
        update: text => updates.push(text),
        close: () => undefined,
        done: new Promise<void>(resolve => (endReading = resolve)),
      }),
    }
    let write: (text: string) => void = () => undefined
    let answer: (reply: string) => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      speaker,
      send: (_text, onReply) => {
        write = text => onReply?.(text)
        return new Promise<string>(resolve => (answer = resolve))
      },
    })
    await voice.start()
    FakeEngine.last!.say('Book Monday.')
    vi.advanceTimersByTime(500)
    await flush()
    write('Monday at ten works.')
    voice.skip()
    write('Monday at ten works. Do you want an agenda?')
    expect(updates).toEqual(['Monday at ten works.'])
    answer('Monday at ten works. Do you want an agenda?')
    await flush()
    expect(voice.state).toBe('listening')
  })
  it('skips the speech recognition of the browser when the person chooses a microphone', async () => {
    // The browser hears only its default microphone, so it cannot hear the chosen one.
    const removeBrowser = registerTranscriber('browser', {
      audio: 'third-party',
      create: () => new FakeEngine(),
    })
    const microphone = fakeMicrophone()
    const voice = new SetupVoice({
      transcription: [{ engine: 'browser', allowThirdParty: true }, { engine: 'voice-fake' }],
      microphone: microphone.open,
      send: async () => '',
    })
    await voice.start()
    expect(voice.audio).toBe('third-party')
    await voice.chooseMicrophone('usb')
    expect(voice.audio).toBe('host')
    expect(FakeEngine.last?.track).toBe(microphone.track)
    await voice.chooseMicrophone('default')
    expect(voice.audio).toBe('third-party')
    removeBrowser()
  })
  it('takes the next engine when the browser hears nothing while the person talks', async () => {
    const removeBrowser = registerTranscriber('browser', {
      audio: 'third-party',
      create: () => new FakeEngine(),
    })
    let level = 0
    const voice = new SetupVoice({
      transcription: [{ engine: 'browser', allowThirdParty: true }, { engine: 'voice-fake' }],
      microphone: fakeMicrophone().open,
      meter: () => ({ read: () => level, stop: () => undefined }),
      send: async () => '',
    })
    await voice.start()
    const browser = FakeEngine.last!
    expect(voice.audio).toBe('third-party')
    // Silence: the browser can be quiet.
    vi.advanceTimersByTime(5000)
    expect(voice.audio).toBe('third-party')
    // The microphone hears speech, and the browser gives no word for 2 s.
    level = 0.5
    vi.advanceTimersByTime(1900)
    expect(voice.audio).toBe('third-party')
    vi.advanceTimersByTime(200)
    expect(voice.audio).toBe('host')
    expect(voice.notice).toBe(VOICE_ERRORS.deaf)
    expect(browser.stopped).toBe(true)
    expect(FakeEngine.last).not.toBe(browser)
    removeBrowser()
  })

  it('keeps the browser while it gives words', async () => {
    const removeBrowser = registerTranscriber('browser', {
      audio: 'third-party',
      create: () => new FakeEngine(),
    })
    const voice = new SetupVoice({
      transcription: [{ engine: 'browser', allowThirdParty: true }, { engine: 'voice-fake' }],
      microphone: fakeMicrophone().open,
      meter: () => ({ read: () => 0.5, stop: () => undefined }),
      send: async () => '',
    })
    await voice.start()
    const browser = FakeEngine.last!
    for (let step = 0; step < 6; step++) {
      browser.say('Book a meeting', false)
      vi.advanceTimersByTime(1000)
    }
    expect(voice.audio).toBe('third-party')
    removeBrowser()
  })

  it('stops the engine while muted, so the speech service of the browser stops too', async () => {
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      send: async () => '',
    })
    await voice.start()
    const first = FakeEngine.last!
    voice.setMuted(true)
    expect(first.stopped).toBe(true)
    voice.setMuted(false)
    expect(FakeEngine.last).not.toBe(first)
    expect(FakeEngine.last!.stopped).toBe(false)
    expect(voice.state).toBe('listening')
  })

  it('mutes the whole conversation: the voice of the agent stops too', async () => {
    const microphone = fakeMicrophone()
    const speaker = new FakeSpeaker()
    let answer: (reply: string) => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      speaker,
      send: () => new Promise<string>(resolve => (answer = resolve)),
    })
    await voice.start()
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(500)
    await flush()
    answer('A long reply.')
    await flush()
    expect(voice.state).toBe('speaking')
    const cancel = vi.spyOn(speaker, 'cancel')
    voice.setMuted(true)
    expect(cancel).toHaveBeenCalled()
    await flush()
    expect(voice.state).toBe('listening')
    expect(voice.muted).toBe(true)
    expect(microphone.track.enabled).toBe(false)
  })

  it('keeps the microphone off when the person mutes before the browser gives it', async () => {
    const microphone = fakeMicrophone()
    let give: () => void = () => undefined
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: async () => {
        await new Promise<void>(resolve => (give = resolve))
        return microphone.open()
      },
      send: async () => '',
    })
    const started = voice.start()
    expect(voice.state).toBe('starting')
    voice.setMuted(true)
    give()
    await started
    expect(voice.state).toBe('listening')
    expect(microphone.track.enabled).toBe(false)
    expect(FakeEngine.last).toBeUndefined()
    voice.setMuted(false)
    expect(microphone.track.enabled).toBe(true)
    expect(FakeEngine.last).toBeDefined()
  })

  it('stops Talk when the page of the machine goes to the check step', async () => {
    const microphone = fakeMicrophone()
    const machine = new SetupMachine()
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: microphone.open,
      send: async () => '',
      machine,
    })
    await voice.start()
    const engine = FakeEngine.last!
    machine.review()
    expect(voice.state).toBe('off')
    expect(engine.stopped).toBe(true)
    expect(microphone.track.stopped).toBe(true)
  })

  it('listens again when the agent gives no reply', async () => {
    const sent: string[] = []
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      send: async text => {
        sent.push(text)
        throw new Error('The agent is not there.')
      },
    })
    await voice.start()
    FakeEngine.last!.say('Hello.')
    vi.advanceTimersByTime(500)
    await flush()
    expect(sent).toEqual(['Hello.'])
    expect(voice.state).toBe('listening')
  })

  it('loads the short words when Talk starts, and says one when the words go to the agent', async () => {
    const speaker = Object.assign(new FakeSpeaker(), {
      prepare: vi.fn(),
      acknowledge: vi.fn(),
    })
    const voice = new SetupVoice({
      transcription: { engine: 'voice-fake' },
      microphone: fakeMicrophone().open,
      speaker,
      send: () => new Promise<string>(() => undefined),
    })
    await voice.start()
    expect(speaker.prepare).toHaveBeenCalledTimes(1)
    expect(speaker.acknowledge).not.toHaveBeenCalled()
    FakeEngine.last!.say('Book Monday.')
    vi.advanceTimersByTime(500)
    await flush()
    expect(voice.state).toBe('working')
    expect(speaker.acknowledge).toHaveBeenCalledTimes(1)
  })
})
