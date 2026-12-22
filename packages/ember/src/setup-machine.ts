// The setup page of Meet as one Switchyard statechart: the step, the room, the mode, and Talk
// (the voice, the big button, the engine, the turn of the agent and its voice). The design page
// is docs-app/machines/meet-setup. Each state value and each event method has a JSDoc line: the
// design page shows it as the note of the state and the reason of the transition.
//
// Each event changes one region. A region that must follow a different region uses `@always`
// with a guard, so the body of each event runs one time and emits its work one time. The page
// does the work of each emit, and sends each result as an event.
import { Machine, State, always, region, transition } from '@switchyard-ts/core'

/** The step of the setup with the agent: talk or type, then check the meeting. */
export class Step extends State {
  declare private readonly brand: never
  /** The person tells the agent about the meeting. */
  static Talk = Step.of('talk')
  /** The page shows the meeting to check: the name, the time, the agenda and the documents. */
  static Check = Step.of('check')
}

/** The room of the setup. */
export class Room extends State {
  declare private readonly brand: never
  /** The room is not open yet. */
  static Draft = Room.of('draft')
  /** The page asked the relay to make the room and to write the setup into it. */
  static Opening = Room.of('opening')
  /** The room is open. The page goes to the join screen of the room. */
  static Open = Room.of('open')
  /** The relay made no room. The page offers Open the room again. */
  static Failed = Room.of('failed')
}

/** How the person fills the setup. */
export class Mode extends State {
  declare private readonly brand: never
  /** The agent asks and fills the form. The person talks or types. */
  static Agent = Mode.of('agent')
  /** The person fills the form by hand. Talk is off. */
  static Hand = Mode.of('hand')
}

/** Talk: the conversation with the agent by voice. */
export class Voice extends State {
  declare private readonly brand: never
  /** Talk is not on. The person can type. */
  static Off = Voice.of('off')
  /** The page asked the browser for the microphone. */
  static Starting = Voice.of('starting')
  /** The engine runs and waits for words. The bars follow the microphone. */
  static Listening = Voice.of('listening')
  /** The person speaks. The words show while they come. */
  static Hearing = Voice.of('hearing')
  /** The turn of the agent: the engine is off, so the agent does not hear itself. */
  static Waiting = Voice.of('waiting')
  /** No microphone, or no engine. The page says why, and the person can type. */
  static Failed = Voice.of('failed')
}

/** The big button. It works in each state of Talk. */
export class Mic extends State {
  declare private readonly brand: never
  /** The page hears the person. */
  static Live = Mic.of('live')
  /** The conversation is muted: no word goes to the agent, and the agent does not speak. */
  static Muted = Mic.of('muted')
}

/** The speech engine that turns the voice into words. */
export class Engine extends State {
  declare private readonly brand: never
  /** The speech engine of the browser: it gives the words while the person speaks. */
  static Browser = Engine.of('browser')
  /** An engine of this site: it gives the words after a short pause. */
  static Server = Engine.of('server')
}

/** The turn of the agent in Talk. */
export class Agent extends State {
  declare private readonly brand: never
  /** The agent waits for a message. */
  static Idle = Agent.of('idle')
  /** The agent has the message and wrote no word yet. The wave moves. */
  static Thinking = Agent.of('thinking')
  /** The words of the reply come. */
  static Answering = Agent.of('answering')
}

/** The voice of the agent. */
export class Reading extends State {
  declare private readonly brand: never
  /** The agent does not speak. */
  static Quiet = Reading.of('quiet')
  /** The speaker reads the reply. The bars follow the agent, and Stop shows. */
  static Speaking = Reading.of('speaking')
  /** The person pressed Stop. The rest of this reply is not read. */
  static Skipped = Reading.of('skipped')
}

/** The Read replies aloud switch. */
export class ReadAloud extends State {
  declare private readonly brand: never
  /** The agent reads each reply while Talk is on. */
  static On = ReadAloud.of('on')
  /** The replies are text only. */
  static Off = ReadAloud.of('off')
}

/**
 * The setup page of Meet. It emits the work of the page (`askMicrophone`, `startEngine`,
 * `askAgent`, `speak`). The browser, the engine, the agent and the speaker send each result as
 * an event. The setup itself (the name, the time, the agenda) is in `SetupDraft`, not here.
 */
export class SetupMachine extends Machine<{
  step: Step
  room: Room
  mode: Mode
  voice: Voice
  mic: Mic
  engine: Engine
  agent: Agent
  reading: Reading
  readAloud: ReadAloud
}> {
  @region(Step) declare step: Step
  @region(Room) declare room: Room
  @region(Mode) declare mode: Mode
  @region(Voice) declare voice: Voice
  @region(Mic) declare mic: Mic
  @region(Engine) declare engine: Engine
  @region(Agent) declare agent: Agent
  @region(Reading) declare reading: Reading
  @region(ReadAloud) declare readAloud: ReadAloud

  /** The words of the person since the last message. */
  hearing = ''
  /** The last message of Talk to the agent. */
  message = ''
  /** The reply of the agent so far. */
  reply = ''
  /** The chosen microphone, or undefined for the default one. */
  microphoneId: string | undefined = undefined

  // ------------------------------------------------------------------ guards

  /** The page can use Talk: the talk step, with the agent. */
  get canTalk(): boolean {
    return this.matches(Step.Talk) && this.matches(Mode.Agent)
  }

  /** Talk is on: the page has the microphone, or asks for it. */
  get talking(): boolean {
    return !this.matches(Voice.Off) && !this.matches(Voice.Failed)
  }

  /** The page hears the person now. */
  get live(): boolean {
    return this.matches(Mic.Live)
  }

  /** The agent thinks or writes. */
  get agentBusy(): boolean {
    return this.matches(Agent.Thinking) || this.matches(Agent.Answering)
  }

  /** The agent must not speak: muted, Read aloud is off, or Talk is off. */
  get mustBeQuiet(): boolean {
    return this.matches(Mic.Muted) || this.matches(ReadAloud.Off) || !this.talking
  }

  // ------------------------------------------------------------------ the setup page

  /** The person fills the form by hand, so Talk stops. */
  @transition({ from: Mode.Agent, to: Mode.Hand })
  useHand() {}

  /** The person goes back to the agent. */
  @transition({ from: Mode.Hand, to: Mode.Agent })
  useAgent() {}

  /** The person checks the meeting. Talk stops. */
  @transition({ from: Step.Talk, to: Step.Check })
  review() {}

  /** The person goes back to talk. */
  @transition({ from: Step.Check, to: Step.Talk })
  back() {}

  /** The hand mode has no check step: the agent starts again on the talk step. */
  @always({ from: Step.Check, to: Step.Talk, guard: (m: SetupMachine) => m.matches(Mode.Hand) })
  leaveCheck() {}

  /**
   * The person opens the room: the page makes it on the relay and writes the setup into it. With
   * the agent, the check comes first: the interview cannot open the room.
   */
  @transition({
    from: [Room.Draft, Room.Failed],
    to: Room.Opening,
    guard: (m: SetupMachine) => !m.canTalk,
  })
  openRoom() {
    this.emit(this.createRoom)
  }

  /** The relay made the room. */
  @transition({ from: Room.Opening, to: Room.Open })
  roomOpened() {}

  /** The relay made no room. */
  @transition({ from: Room.Opening, to: Room.Failed })
  roomFailed() {}

  // ------------------------------------------------------------------ Talk

  /** The person starts Talk: the page asks for the microphone. */
  @transition({
    from: [Voice.Off, Voice.Failed],
    to: Voice.Starting,
    guard: (m: SetupMachine) => m.canTalk,
  })
  talk() {
    this.hearing = ''
    this.emit(this.askMicrophone)
  }

  /** The person types instead: the page lets the microphone go. */
  @transition({
    from: [Voice.Starting, Voice.Listening, Voice.Hearing, Voice.Waiting],
    to: Voice.Off,
  })
  hangUp() {
    this.hearing = ''
    this.emit(this.releaseMicrophone)
  }

  /** The browser gave the microphone. The engine starts, unless the person muted. */
  @transition({ from: Voice.Starting, to: Voice.Listening })
  microphoneReady() {
    if (this.live) this.emit(this.startEngine)
  }

  /** The browser gave no microphone. */
  @transition({ from: Voice.Starting, to: Voice.Failed })
  microphoneBlocked() {}

  /** The engine gave words. They show at once, also before they are final. */
  @transition({
    from: [Voice.Listening, Voice.Hearing],
    to: Voice.Hearing,
    guard: (m: SetupMachine) => m.live,
  })
  wordsHeard(text: string) {
    this.hearing = text
  }

  /** No engine can start. */
  @transition({ from: [Voice.Listening, Voice.Hearing], to: Voice.Failed })
  engineFailed() {
    this.hearing = ''
    this.emit(this.releaseMicrophone)
  }

  /** The person picked a microphone: the page moves to it. The words so far go. */
  @transition({ from: [Voice.Listening, Voice.Hearing], to: Voice.Listening })
  chooseMicrophone(id: string) {
    this.microphoneId = id
    this.hearing = ''
    this.emit(this.switchMicrophone)
  }

  /** The agent has the turn: the engine stops, so the agent does not hear itself. */
  @always({
    from: [Voice.Listening, Voice.Hearing],
    to: Voice.Waiting,
    guard: (m: SetupMachine) => m.agentBusy,
  })
  yieldTurn() {
    if (this.live) this.emit(this.stopEngine)
  }

  /** The reply ended and the agent does not speak, so the page listens again. */
  @transition({
    from: Voice.Waiting,
    to: Voice.Listening,
    guard: (m: SetupMachine) => !m.agentBusy,
  })
  turnEnded() {
    if (this.live) this.emit(this.startEngine)
  }

  /** The person muted while words came: the words go, and nothing is sent. */
  @always({ from: Voice.Hearing, to: Voice.Listening, guard: (m: SetupMachine) => !m.live })
  dropWords() {
    this.hearing = ''
  }

  /** The page left the talk step, or the person fills by hand: Talk stops. */
  @always({
    from: [Voice.Starting, Voice.Listening, Voice.Hearing, Voice.Waiting, Voice.Failed],
    to: Voice.Off,
    guard: (m: SetupMachine) => !m.canTalk,
  })
  stopTalk() {
    this.hearing = ''
    this.emit(this.releaseMicrophone)
  }

  // ------------------------------------------------------------------ the big button

  /** The person mutes the conversation: the microphone and the voice of the agent. */
  @transition({ from: Mic.Live, to: Mic.Muted })
  mute() {
    this.emit(this.muteTrack)
    if (this.matches(Voice.Listening) || this.matches(Voice.Hearing)) this.emit(this.stopEngine)
  }

  /** The person talks again. The engine starts if the page listens. */
  @transition({ from: Mic.Muted, to: Mic.Live })
  unmute() {
    this.emit(this.unmuteTrack)
    if (this.matches(Voice.Listening)) this.emit(this.startEngine)
  }

  // ------------------------------------------------------------------ the engine

  /** The speech engine of the browser started. */
  @transition({ from: [Engine.Browser, Engine.Server], to: Engine.Browser })
  browserHears() {}

  /** An engine of this site started. */
  @transition({ from: [Engine.Browser, Engine.Server], to: Engine.Server })
  siteHears() {}

  /** The browser engine heard nothing for 2 s of speech, so an engine of this site hears. */
  @transition({ from: Engine.Browser, to: Engine.Server, guard: (m: SetupMachine) => m.talking })
  engineDeaf() {
    this.emit(this.switchEngine)
  }

  // ------------------------------------------------------------------ the agent

  /**
   * The person was quiet after the last word, so the words go to the agent. The voice says a
   * short word at once ("Okay"), so the person hears that the page heard them.
   */
  @transition({
    from: Agent.Idle,
    to: Agent.Thinking,
    guard: (m: SetupMachine) => m.matches(Voice.Hearing),
  })
  pauseEnded(text: string) {
    this.message = text
    this.hearing = ''
    this.reply = ''
    this.emit(this.askAgent, { text })
    if (!this.mustBeQuiet) this.emit(this.acknowledge)
  }

  /** The first words of the reply came. The speaker reads them now, while the rest comes. */
  @transition({ from: Agent.Thinking, to: Agent.Answering })
  replyStarted(text: string) {
    this.reply = text
    if (!this.mustBeQuiet) this.emit(this.speak)
  }

  /** The reply is complete. */
  @transition({ from: [Agent.Thinking, Agent.Answering], to: Agent.Idle })
  replyDone() {}

  /** The agent gave no reply. The page listens again. */
  @transition({ from: [Agent.Thinking, Agent.Answering], to: Agent.Idle })
  replyFailed() {}

  // ------------------------------------------------------------------ the voice of the agent

  /** The speaker plays the first piece. */
  @transition({
    from: Reading.Quiet,
    to: Reading.Speaking,
    guard: (m: SetupMachine) => !m.mustBeQuiet,
  })
  speechBegan() {}

  /** The speaker played the last piece. */
  @transition({ from: Reading.Speaking, to: Reading.Quiet })
  speechEnded() {}

  /** The person pressed Stop: the voice stops, and the text stays. */
  @transition({ from: Reading.Speaking, to: Reading.Skipped })
  skip() {
    this.emit(this.cancelSpeech)
  }

  /** The person muted, turned Read aloud off, or Talk stopped: the agent stops at once. */
  @always({
    from: Reading.Speaking,
    to: Reading.Quiet,
    guard: (m: SetupMachine) => m.mustBeQuiet,
  })
  silence() {
    this.emit(this.cancelSpeech)
  }

  /** The skipped reply is complete, so the next reply is read. */
  @always({ from: Reading.Skipped, to: Reading.Quiet, guard: (m: SetupMachine) => !m.agentBusy })
  skipDone() {}

  /** The person turns Read replies aloud on. */
  @transition({ from: ReadAloud.Off, to: ReadAloud.On })
  readAloudOn() {}

  /** The person turns Read replies aloud off. */
  @transition({ from: ReadAloud.On, to: ReadAloud.Off })
  readAloudOff() {}

  // ------------------------------------------------------------------ emitted events

  askMicrophone() {}
  startEngine() {}
  stopEngine() {}
  switchEngine() {}
  askAgent() {}
  acknowledge() {}
  speak() {}
  cancelSpeech() {}
  muteTrack() {}
  unmuteTrack() {}
  switchMicrophone() {}
  releaseMicrophone() {}
  createRoom() {}
}
