// The check of the fields of a visitor. The service and the client in the browser use the same
// rules, so a form shows each problem that the server would refuse.
import type { Visitor } from './types'

export const MAX_NAME_LENGTH = 100
export const MAX_EMAIL_LENGTH = 254
export const MAX_NOTE_LENGTH = 1000
const CONTROL = /\p{Cc}/u
const CONTROL_IN_NOTE = /[^\P{Cc}\n\t]/u
// One address: a local part, one `@`, and a domain with a dot. No name, no list, no comment.
const EMAIL =
  /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/

/** A field of the visitor that `book` checks. */
export type VisitorField = 'name' | 'email' | 'note'

/** The value of each field of a visitor input, after the same clean-up that `book` does. */
export function cleanedVisitor(input: Record<string, unknown>): {
  name: string | undefined
  email: string | undefined
  note: string | undefined
} {
  const { name, email, note } = input
  return {
    name: typeof name === 'string' ? name.trim() : undefined,
    email: typeof email === 'string' ? email.trim() : undefined,
    note: typeof note === 'string' ? note.replaceAll('\r\n', '\n') : undefined,
  }
}

/** True when the field of `input` passes the check of `book`. */
export function visitorFieldOk(field: VisitorField, input: Record<string, unknown>): boolean {
  const clean = cleanedVisitor(input)
  if (field === 'name')
    return (
      clean.name !== undefined &&
      clean.name !== '' &&
      clean.name.length <= MAX_NAME_LENGTH &&
      !CONTROL.test(clean.name)
    )
  if (field === 'email')
    return (
      clean.email !== undefined &&
      clean.email.length <= MAX_EMAIL_LENGTH &&
      !CONTROL.test(clean.email) &&
      EMAIL.test(clean.email)
    )
  if (input.note === undefined) return true
  return (
    clean.note !== undefined &&
    clean.note.length <= MAX_NOTE_LENGTH &&
    !CONTROL_IN_NOTE.test(clean.note)
  )
}

export const VISITOR_FIELDS: readonly VisitorField[] = ['name', 'email', 'note']

/**
 * The fields of a visitor that `book` refuses, in the order that `book` checks them. A form in
 * the browser uses it to show each problem before it sends the request. The first field of the
 * list is the field of the `INVALID_INPUT` error of `book`.
 */
export function visitorProblems(visitor: Visitor): VisitorField[] {
  const input = visitor as unknown as Record<string, unknown>
  return VISITOR_FIELDS.filter(field => !visitorFieldOk(field, input))
}
