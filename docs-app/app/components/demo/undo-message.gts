// The message after a delete in a document: what went, and Undo. It goes after 10 seconds. The time
// stops while the pointer or the focus is on it. Ctrl+Z does the same as Undo at any time.
import Component from '@glimmer/component'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button } from '@ember-joinery/ember'
import './documents.css'

/** The time in ms that the message shows. */
const SHOWN_MS = 10_000

interface UndoMessageSignature {
  Args: {
    /** The name of what went, for example the title of a card. */
    what: string
    onUndo: () => void
    /** The message goes: its time is over. */
    onEnd: () => void
  }
}

export default class UndoMessage extends Component<UndoMessageSignature> {
  #timer: ReturnType<typeof setTimeout> | undefined

  constructor(owner: Owner, args: UndoMessageSignature['Args']) {
    super(owner, args)
    this.start()
    registerDestructor(this, () => clearTimeout(this.#timer))
  }

  start = () => {
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.args.onEnd(), SHOWN_MS)
  }

  hold = () => clearTimeout(this.#timer)

  <template>
    <div
      class='doc-undo'
      role='group'
      aria-label='Deleted'
      {{on 'pointerenter' this.hold}}
      {{on 'pointerleave' this.start}}
      {{on 'focusin' this.hold}}
      {{on 'focusout' this.start}}
    >
      <span role='status'>“{{@what}}” is deleted</span>
      <Button @variant='outline' @size='sm' {{on 'click' @onUndo}}>Undo</Button>
    </div>
  </template>
}
