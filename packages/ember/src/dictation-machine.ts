// Dictation (dictation.ts) as a Switchyard statechart: off, starting, listening or failed.
// `Dictation` does the work and sends each result. Each state value and event has a JSDoc line.
import { Machine, State, transition } from '@switchyard-ts/core'

/** What the dictation does now. */
export class Listen extends State {
  declare private readonly brand: never
  /** The dictation does not listen. The text box keeps the words. */
  static Off = Listen.of('off')
  /** The page asked the browser for the microphone. */
  static Starting = Listen.of('starting')
  /** An engine writes the words into the text box. */
  static Listening = Listen.of('listening')
  /** No microphone, or no engine. The page says why. */
  static Failed = Listen.of('failed')
}

/** The dictation of a text box. */
export class DictationMachine extends Machine<Listen> {
  /** The person starts to dictate: the page asks for the microphone. */
  @transition({ from: [Listen.Off, Listen.Failed], to: Listen.Starting })
  begin() {}

  /** An engine started on the microphone, also after the engine before it ended. */
  @transition({ from: [Listen.Starting, Listen.Listening], to: Listen.Listening })
  engineStarted() {}

  /** No microphone, or no engine is left. */
  @transition({ from: [Listen.Starting, Listen.Listening], to: Listen.Failed })
  failed() {}

  /** The person stops, or the page goes. */
  @transition({ from: [Listen.Starting, Listen.Listening], to: Listen.Off })
  end() {}
}
