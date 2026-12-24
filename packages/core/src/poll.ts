// Polls (FR-8, DEC-2). A vote is the key of the user id in the map `votes:<poll>`, so each user
// has one vote, also after two offline writes. The tally counts the keys on read. A closed poll
// refuses new votes in the client only: a poll is not a secure ballot.
import type { JsonObject, JsonValue, RecordMap } from './map'

/** One option of a poll. */
export interface PollOption {
  id: string
  label: string
}

/** The definition of a poll, in the map `poll:<id>`: the key `setup` and the key `closed`. */
export interface PollState {
  question: string
  options: PollOption[]
  closed: boolean
  /** Who wrote the poll. A poll from before 2026-12-23, or a poll that code made, can have none. */
  creator?: PollCreator
  /** True: a component shows the results to a person only after the vote of that person. */
  hideResults?: boolean
}

/** The person who wrote a poll. The name is a copy, so it shows also when the person is away. */
export interface PollCreator {
  id: string
  name: string
}

/** The settings of a poll. */
export interface PollSettings {
  creator?: PollCreator | undefined
  hideResults?: boolean | undefined
}

/** How many people voted, of the people who can vote. */
export interface PollTurnout {
  voted: number
  /** The people here, and the voters who left. */
  people: number
  /** The ids of the people here who did not vote. */
  waiting: string[]
}

/** The parts of a Dovetail `DocHandle` that a poll uses. */
export interface PollHandle {
  map(name: string): RecordMap
}

function readOptions(value: JsonValue | undefined): PollOption[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(option => {
    if (typeof option !== 'object' || option === null || Array.isArray(option)) return []
    const { id, label } = option
    return typeof id === 'string' && typeof label === 'string' ? [{ id, label }] : []
  })
}

function readCreator(value: JsonValue | undefined): PollCreator | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { id, name } = value
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : undefined
}

/** One poll of a document: its question and options in `poll:<id>`, its votes in `votes:<id>`. */
export class Poll {
  readonly definition: RecordMap
  readonly votes: RecordMap

  constructor(
    handle: PollHandle,
    readonly id = 'poll',
  ) {
    this.definition = handle.map(`poll:${id}`)
    this.votes = handle.map(`votes:${id}`)
  }

  /**
   * Writes the question and the options as one value (`setup`), so two setups at the same time
   * do not mix. It clears the votes and opens the poll.
   */
  setup(
    question: string,
    options: PollOption[],
    origin?: unknown,
    { creator, hideResults }: PollSettings = {},
  ): void {
    const ids = new Set(options.map(option => option.id))
    if (ids.size !== options.length) throw new Error('Each option of a poll needs its own id.')
    for (const [user] of this.votes.entries()) this.votes.delete(user, origin)
    this.#write({ question, options, creator, hideResults }, origin)
    this.definition.set('closed', false, origin)
  }

  #write(
    {
      question,
      options,
      creator,
      hideResults,
    }: Pick<PollState, 'question' | 'options'> & PollSettings,
    origin: unknown,
  ): void {
    this.definition.set(
      'setup',
      {
        question,
        options: options.map(({ id, label }): JsonObject => ({ id, label })),
        ...(creator ? { creator: { id: creator.id, name: creator.name } } : {}),
        ...(hideResults ? { hideResults } : {}),
      },
      origin,
    )
  }

  /**
   * Changes the labels of the options, by the id of the option. The votes stay: a vote is for the
   * id. An id that the poll does not have changes nothing.
   */
  relabel(labels: Readonly<Record<string, string>>, origin?: unknown): void {
    const state = this.state()
    const options = state.options.map(({ id, label }) => ({
      id,
      label: Object.hasOwn(labels, id) ? labels[id]! : label,
    }))
    this.#write({ ...state, options }, origin)
  }

  /** The question, the options and the state of the poll now. */
  state(): PollState {
    // A poll before `setup` was one value has the keys `question` and `options`.
    const setup = this.definition.get('setup')
    const value = (key: string) =>
      typeof setup === 'object' && setup !== null && !Array.isArray(setup)
        ? setup[key]
        : this.definition.get(key)
    const question = value('question')
    const creator = readCreator(value('creator'))
    return {
      question: typeof question === 'string' ? question : '',
      options: readOptions(value('options')),
      closed: this.definition.get('closed') === true,
      ...(creator ? { creator } : {}),
      ...(value('hideResults') === true ? { hideResults: true } : {}),
    }
  }

  /** Sets the vote of `user` to `option`. Throws when the poll is closed or has no such option. */
  vote(user: string, option: string, origin?: unknown): void {
    const { options, closed } = this.state()
    if (closed) throw new Error('The poll is closed.')
    if (!options.some(known => known.id === option)) {
      throw new Error(`The poll has no option "${option}".`)
    }
    this.votes.set(user, option, origin)
  }

  /** Removes the vote of `user`. Throws when the poll is closed. */
  unvote(user: string, origin?: unknown): void {
    if (this.state().closed) throw new Error('The poll is closed.')
    this.votes.delete(user, origin)
  }

  /** The option of the vote of `user`, or null. */
  voteOf(user: string): string | null {
    const option = this.votes.get(user)
    return typeof option === 'string' ? option : null
  }

  /** The users who voted for each option. A vote for an option that is not there is not counted. */
  voters(): Record<string, string[]> {
    // No prototype: an id from a peer can be `constructor` or `__proto__`.
    const voters: Record<string, string[]> = Object.create(null)
    for (const option of this.state().options) voters[option.id] = []
    for (const [user, option] of this.votes.entries()) {
      if (typeof option === 'string' && Object.hasOwn(voters, option)) voters[option]!.push(user)
    }
    return voters
  }

  /** The number of votes for each option. A vote for an option that is not there is not counted. */
  tally(): Record<string, number> {
    const counts: Record<string, number> = Object.create(null)
    for (const [option, users] of Object.entries(this.voters())) counts[option] = users.length
    return counts
  }

  /** The turnout, when the people with the ids `here` are in the document. */
  turnout(here: readonly string[]): PollTurnout {
    const voters = new Set(Object.values(this.voters()).flat())
    return {
      voted: voters.size,
      people: new Set([...here, ...voters]).size,
      waiting: [...new Set(here)].filter(id => !voters.has(id)),
    }
  }

  /** Closes the poll: the client refuses new votes. */
  close(origin?: unknown): void {
    this.definition.set('closed', true, origin)
  }

  /** Opens the poll again. */
  open(origin?: unknown): void {
    this.definition.set('closed', false, origin)
  }

  /** Calls `listener` at each change of the poll or its votes, local or merged. */
  onChange(listener: () => void): () => void {
    const stops = [this.definition.onChange(listener), this.votes.onChange(listener)]
    return () => stops.forEach(stop => stop())
  }
}
