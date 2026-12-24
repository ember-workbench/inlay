// The form of `<Poll>` as one Switchyard statechart: a person writes the poll, answers the
// question about its votes, or changes the labels. The document keeps the state of the poll
// itself (no question, open or closed), so it is not here.
import { Machine, State, region, transition } from '@switchyard-ts/core'

/** The form that the person has open. */
export class PollForm extends State {
  declare private readonly brand: never
  /** No form: the poll of the document shows. */
  static Closed = PollForm.of('closed')
  /** The person writes the question and the options. */
  static Writing = PollForm.of('writing')
  /** The poll has votes, and an edit deletes them. The person chooses what to do. */
  static Asking = PollForm.of('asking')
  /** A vote came while the person wrote, so the same question shows. The draft stays. */
  static Interrupted = PollForm.of('interrupted')
  /** The person changes the labels of the options only. */
  static Relabelling = PollForm.of('relabelling')
}

/** The check of the form that the person has open. */
export class PollCheck extends State {
  declare private readonly brand: never
  /** The form has no problem to show. */
  static Ok = PollCheck.of('ok')
  /** The poll cannot start, or the labels cannot be saved. The form says why. */
  static Problem = PollCheck.of('problem')
}

/** The form of a poll. */
export class PollMachine extends Machine<{ form: PollForm; check: PollCheck }> {
  @region(PollForm) declare form: PollForm
  @region(PollCheck) declare check: PollCheck

  /** The person writes a new poll, edits a poll, or goes back to the draft. */
  @transition({
    from: [PollForm.Closed, PollForm.Asking, PollForm.Interrupted],
    to: PollForm.Writing,
  })
  write() {}

  /** The poll has votes: the question comes first, also when a vote came during the edit. */
  @transition({ from: PollForm.Closed, to: PollForm.Asking })
  @transition({ from: PollForm.Writing, to: PollForm.Interrupted })
  askFirst() {}

  /** The person changes the labels and keeps the votes. */
  @transition({ from: PollForm.Asking, to: PollForm.Relabelling })
  relabel() {}

  /** The person started the poll, saved the labels, or cancelled. */
  @transition({
    from: [PollForm.Writing, PollForm.Asking, PollForm.Relabelling],
    to: PollForm.Closed,
  })
  @transition({ from: PollCheck.Problem, to: PollCheck.Ok })
  done() {}

  /** The form cannot go: a text is missing, or a different person started the poll first. */
  @transition({ from: [PollCheck.Ok, PollCheck.Problem], to: PollCheck.Problem })
  rejected() {}

  /** The person changed the form, so the problem goes. */
  @transition({ from: PollCheck.Problem, to: PollCheck.Ok })
  changed() {}
}
