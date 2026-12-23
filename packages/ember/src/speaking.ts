// Who speaks in a call: from the level of the microphone of each person. The call view shows a
// ring on the tile of a person who speaks, and the speaker view shows that person large.

/** A level at this value or above it is speech. The levels are from 0 to 1 (audio-meter.ts). */
export const SPEAK_LEVEL = 0.12

/** A person speaks for this many milliseconds after the last sound, so the mark does not flash. */
export const SPEAK_HOLD = 900

/** The people who speak now, from the level of each person at each read. */
export class Speaking {
  /** The time of the last sound of each person who is in the call. */
  readonly #heard = new Map<string, number>()
  /** The people who spoke at the last read. */
  #now = new Set<string>()
  #latest: string | undefined

  /** The person who started to speak last and is in the call, or undefined. */
  get latest(): string | undefined {
    return this.#latest
  }

  /**
   * Takes the level of each person in the call at the time `now` (milliseconds). Gives the ids
   * of the people who speak, in the order of `levels`.
   */
  read(levels: ReadonlyMap<string, number>, now: number): string[] {
    for (const id of [...this.#heard.keys()]) if (!levels.has(id)) this.#heard.delete(id)
    for (const [id, level] of levels) if (level >= SPEAK_LEVEL) this.#heard.set(id, now)
    const speaks = [...levels.keys()].filter(id => {
      const heard = this.#heard.get(id)
      return heard !== undefined && now - heard < SPEAK_HOLD
    })
    const started = speaks.findLast(id => !this.#now.has(id))
    if (started !== undefined) this.#latest = started
    else if (this.#latest !== undefined && !levels.has(this.#latest)) this.#latest = speaks[0]
    this.#now = new Set(speaks)
    return speaks
  }
}
