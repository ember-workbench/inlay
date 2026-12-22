import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import { guidFor } from '@ember/object/internals'
import type Owner from '@ember/owner'
import { Button, Label, RadioGroup } from '@ember-joinery/ember'
import type { Poll as PollModel, PollState } from '@inlay-ts/core'

export interface PollSignature {
  Args: {
    /** The poll: `new Poll(handle, id)` of `@inlay-ts/core`. */
    poll: PollModel
    /** The id of the local user. The vote of the user is the key of this id. */
    user: string
    /** The origin of each write, for example the undo scope of the person. */
    origin?: unknown
    /**
     * True: the poll shows the question and the votes, and a person cannot vote, close it or
     * open it. The options are disabled, and the button that closes the poll does not show.
     */
    readOnly?: boolean
  }
  Element: HTMLElement
}

const votes = (count: number) => (count === 1 ? '1 vote' : `${count} votes`)

/**
 * A co-edited poll (FR-8). Each user has one vote, and a new vote replaces the old one. The tally
 * counts the votes on read. A closed poll refuses new votes. A poll is not a secure ballot: a
 * client can write a vote with the id of a different user.
 */
export default class Poll extends Component<PollSignature> {
  /** Changes at each change of the poll, so the getters read it again. */
  @tracked private changes = 0
  readonly id = guidFor(this)

  constructor(owner: Owner, args: PollSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.poll.onChange(() => this.changes++),
    )
  }

  get state(): PollState {
    void this.changes
    return this.args.poll.state()
  }

  get options() {
    void this.changes
    const tally = this.args.poll.tally()
    return this.state.options.map(option => ({
      ...option,
      inputId: `${this.id}-${option.id}`,
      votes: votes(tally[option.id] ?? 0),
    }))
  }

  get mine(): string | null {
    void this.changes
    return this.args.poll.voteOf(this.args.user)
  }

  /** A person cannot vote in a closed poll, or in a read-only poll. */
  get disabled(): boolean {
    return this.state.closed || this.args.readOnly === true
  }

  vote = (option: string) => {
    if (this.args.readOnly) return
    this.args.poll.vote(this.args.user, option, this.args.origin)
  }

  toggle = () => {
    if (this.state.closed) this.args.poll.open(this.args.origin)
    else this.args.poll.close(this.args.origin)
  }

  <template>
    <section
      data-test-inlay-poll
      data-state={{if this.state.closed 'closed' 'open'}}
      aria-labelledby='{{this.id}}-question'
      style='display: grid; gap: 0.75rem'
      ...attributes
    >
      <p
        id='{{this.id}}-question'
        data-test-inlay-poll-question
        style='margin: 0; font-weight: 600'
      >
        {{this.state.question}}
      </p>
      <RadioGroup
        @value={{this.mine}}
        @onValueChange={{this.vote}}
        @disabled={{this.disabled}}
        aria-labelledby='{{this.id}}-question'
        style='display: grid; gap: 0.5rem'
        as |group|
      >
        {{#each this.options key='id' as |option|}}
          <div style='display: flex; align-items: center; gap: 0.75rem'>
            <group.Item @value={{option.id}} id={{option.inputId}} />
            <Label for={{option.inputId}} data-test-inlay-poll-option>{{option.label}}</Label>
            <span data-test-inlay-poll-votes>{{option.votes}}</span>
          </div>
        {{/each}}
      </RadioGroup>
      {{#unless @readOnly}}
        <div>
          <Button @variant='outline' data-test-inlay-poll-toggle {{on 'click' this.toggle}}>
            {{if this.state.closed 'Open the poll' 'Close the poll'}}
          </Button>
        </div>
      {{/unless}}
    </section>
  </template>
}
