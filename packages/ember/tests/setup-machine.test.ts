// The walkthroughs of the design (docs-app/machines/meet-setup) as tests of the machine.
import { describe, expect, it } from 'vitest'
import {
  Agent,
  Engine,
  Mic,
  Mode,
  Reading,
  ReadAloud,
  Room,
  SetupMachine,
  Step,
  Voice,
} from '../src/setup-machine.ts'

const REPLY = 'Board review, Friday at ten. Who comes?'

/** A machine that records each emit, in order. */
function recorded() {
  const m = new SetupMachine()
  const emits: string[] = []
  for (const name of [
    'askMicrophone',
    'startEngine',
    'stopEngine',
    'switchEngine',
    'askAgent',
    'acknowledge',
    'speak',
    'cancelSpeech',
    'muteTrack',
    'unmuteTrack',
    'switchMicrophone',
    'releaseMicrophone',
    'createRoom',
  ] as const)
    m.on(m[name], () => emits.push(name))
  /** The emits since the last call. */
  const took = () => emits.splice(0)
  return { m, took }
}

/** Talk is on and listens, with a live microphone. */
function listening() {
  const r = recorded()
  r.m.talk()
  r.m.microphoneReady()
  r.m.browserHears()
  r.took()
  return r
}

/** The agent speaks the first words of a reply. */
function speaking() {
  const r = listening()
  r.m.wordsHeard('Board review on Friday')
  r.m.pauseEnded('Board review on Friday')
  r.m.replyStarted(REPLY)
  r.m.speechBegan()
  r.took()
  return r
}

describe('SetupMachine', () => {
  it('starts on the talk step, with the agent, Talk off and Read aloud on', () => {
    const { m } = recorded()
    expect(m.matches(Step.Talk)).toBe(true)
    expect(m.matches(Mode.Agent)).toBe(true)
    expect(m.matches(Room.Draft)).toBe(true)
    expect(m.matches(Voice.Off)).toBe(true)
    expect(m.matches(Mic.Live)).toBe(true)
    expect(m.matches(Agent.Idle)).toBe(true)
    expect(m.matches(Reading.Quiet)).toBe(true)
    expect(m.matches(ReadAloud.On)).toBe(true)
  })

  it('talks, sends the words after the pause, and listens again after the turn of the agent', () => {
    const { m, took } = recorded()
    m.talk()
    expect(m.matches(Voice.Starting)).toBe(true)
    expect(took()).toEqual(['askMicrophone'])
    m.microphoneReady()
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(took()).toEqual(['startEngine'])
    m.browserHears()
    expect(m.matches(Engine.Browser)).toBe(true)
    m.wordsHeard('Board review')
    m.wordsHeard('Board review on Friday')
    expect(m.matches(Voice.Hearing)).toBe(true)
    expect(m.hearing).toBe('Board review on Friday')
    m.pauseEnded('Board review on Friday')
    expect(m.matches(Agent.Thinking)).toBe(true)
    expect(m.matches(Voice.Waiting)).toBe(true)
    expect(m.message).toBe('Board review on Friday')
    expect(m.hearing).toBe('')
    expect(took()).toEqual(['askAgent', 'acknowledge', 'stopEngine'])
    m.replyStarted(REPLY)
    expect(m.matches(Agent.Answering)).toBe(true)
    expect(took()).toEqual(['speak'])
    m.speechBegan()
    expect(m.matches(Reading.Speaking)).toBe(true)
    m.replyDone()
    expect(m.matches(Agent.Idle)).toBe(true)
    expect(m.matches(Voice.Waiting)).toBe(true)
    m.speechEnded()
    expect(m.matches(Reading.Quiet)).toBe(true)
    m.turnEnded()
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(took()).toEqual(['startEngine'])
  })

  it('mutes the conversation in each state: the microphone and the voice of the agent', () => {
    const { m, took } = recorded()
    m.talk()
    took()
    m.mute()
    expect(m.matches(Mic.Muted)).toBe(true)
    expect(took()).toEqual(['muteTrack'])
    m.microphoneReady()
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(took()).toEqual([])
    m.unmute()
    expect(m.matches(Mic.Live)).toBe(true)
    expect(took()).toEqual(['unmuteTrack', 'startEngine'])

    const s = speaking()
    s.m.mute()
    expect(s.m.matches(Mic.Muted)).toBe(true)
    expect(s.m.matches(Reading.Quiet)).toBe(true)
    expect(s.took()).toEqual(['muteTrack', 'cancelSpeech'])
    s.m.replyDone()
    s.m.turnEnded()
    expect(s.m.matches(Voice.Listening)).toBe(true)
    expect(s.took()).toEqual([])
  })

  it('drops the words when the person mutes while words come', () => {
    const { m, took } = listening()
    m.wordsHeard('Board')
    m.mute()
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(m.hearing).toBe('')
    expect(took()).toEqual(['muteTrack', 'stopEngine'])
    expect(m.can.wordsHeard).toBe(false)
  })

  it('says a short word at once when the words go to the agent, unless it must be quiet', () => {
    const live = listening()
    live.m.wordsHeard('Hello')
    live.m.pauseEnded('Hello')
    expect(live.took()).toContain('acknowledge')

    const quiet = listening()
    quiet.m.readAloudOff()
    quiet.m.wordsHeard('Hello')
    quiet.m.pauseEnded('Hello')
    expect(quiet.took()).not.toContain('acknowledge')
  })

  it('does not speak while muted, or with Read aloud off', () => {
    const muted = listening()
    muted.m.mute()
    muted.m.unmute()
    muted.m.wordsHeard('Hello')
    muted.m.pauseEnded('Hello')
    muted.m.mute()
    muted.took()
    muted.m.replyStarted(REPLY)
    expect(muted.took()).toEqual([])
    expect(muted.m.can.speechBegan).toBe(false)

    const quiet = listening()
    quiet.m.readAloudOff()
    quiet.m.wordsHeard('Hello')
    quiet.m.pauseEnded('Hello')
    quiet.took()
    quiet.m.replyStarted(REPLY)
    expect(quiet.took()).toEqual([])
  })

  it('stops the voice of the agent at Stop, and at Read aloud off', () => {
    const s = speaking()
    s.m.skip()
    expect(s.m.matches(Reading.Skipped)).toBe(true)
    expect(s.m.matches(Mic.Live)).toBe(true)
    expect(s.took()).toEqual(['cancelSpeech'])
    s.m.replyDone()
    expect(s.m.matches(Reading.Quiet)).toBe(true)

    const r = speaking()
    r.m.readAloudOff()
    expect(r.m.matches(Reading.Quiet)).toBe(true)
    expect(r.took()).toEqual(['cancelSpeech'])
  })

  it('changes to the engine of the site when the browser engine hears nothing', () => {
    const { m, took } = listening()
    m.engineDeaf()
    expect(m.matches(Engine.Server)).toBe(true)
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(took()).toEqual(['switchEngine'])
    m.siteHears()
    expect(m.can.engineDeaf).toBe(false)
  })

  it('fails with no microphone or no engine, and can try again', () => {
    const { m, took } = recorded()
    m.talk()
    m.microphoneBlocked()
    expect(m.matches(Voice.Failed)).toBe(true)
    took()
    m.talk()
    expect(m.matches(Voice.Starting)).toBe(true)
    m.microphoneReady()
    m.engineFailed()
    expect(m.matches(Voice.Failed)).toBe(true)
    expect(took()).toEqual(['askMicrophone', 'startEngine', 'releaseMicrophone'])
  })

  it('moves to the chosen microphone while it listens', () => {
    const { m, took } = listening()
    m.wordsHeard('Board')
    m.chooseMicrophone('headset')
    expect(m.matches(Voice.Listening)).toBe(true)
    expect(m.microphoneId).toBe('headset')
    expect(m.hearing).toBe('')
    expect(took()).toEqual(['switchMicrophone'])
  })

  it('stops Talk at Type instead, at the check step and in the hand mode', () => {
    const typed = listening()
    typed.m.hangUp()
    expect(typed.m.matches(Voice.Off)).toBe(true)
    expect(typed.took()).toEqual(['releaseMicrophone'])

    const checked = listening()
    checked.m.review()
    expect(checked.m.matches(Step.Check)).toBe(true)
    expect(checked.m.matches(Voice.Off)).toBe(true)
    expect(checked.took()).toEqual(['releaseMicrophone'])
    checked.m.back()
    expect(checked.m.matches(Step.Talk)).toBe(true)
    expect(checked.m.matches(Voice.Off)).toBe(true)

    const hand = speaking()
    hand.m.useHand()
    expect(hand.m.matches(Voice.Off)).toBe(true)
    expect(hand.m.matches(Reading.Quiet)).toBe(true)
    expect(hand.took()).toEqual(['releaseMicrophone', 'cancelSpeech'])
    expect(hand.m.can.talk).toBe(false)
    hand.m.useAgent()
    expect(hand.m.matches(Step.Talk)).toBe(true)
    expect(hand.m.can.talk).toBe(true)
  })

  it('opens the room only after the check, or by hand: the interview cannot open it', () => {
    const { m, took } = recorded()
    expect(m.can.openRoom).toBe(false)
    m.openRoom()
    expect(m.matches(Room.Draft)).toBe(true)
    expect(took()).toEqual([])

    m.review()
    expect(m.can.openRoom).toBe(true)
    m.back()
    expect(m.can.openRoom).toBe(false)

    m.useHand()
    expect(m.can.openRoom).toBe(true)
    m.openRoom()
    expect(m.matches(Room.Opening)).toBe(true)
    expect(took()).toEqual(['createRoom'])
  })

  it('opens the room, and offers it again when the relay made no room', () => {
    const { m, took } = recorded()
    m.review()
    m.openRoom()
    expect(m.matches(Room.Opening)).toBe(true)
    expect(took()).toEqual(['createRoom'])
    expect(m.can.openRoom).toBe(false)
    m.roomFailed()
    expect(m.matches(Room.Failed)).toBe(true)
    m.openRoom()
    m.roomOpened()
    expect(m.matches(Room.Open)).toBe(true)
  })
})
