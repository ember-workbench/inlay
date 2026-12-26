// What the relay can write to a log. A meeting can hold private text, and the name of a room is its
// key, so a log gets a mark of the room, and an error without the values of a statement.
import { createHash } from 'node:crypto'

/**
 * The mark of `room` in a log: the first 12 digits of the SHA-256 of its name. An operator who has
 * the name finds its lines: `printf %s inlay-demo:<id> | sha256sum | cut -c1-12`.
 */
export const roomMark = (room: string): string =>
  createHash('sha256').update(room).digest('hex').slice(0, 12)

/** The causes of an error that a log gets. An error can be its own cause. */
export const MAX_CAUSES = 5

/** What a log can have of an error. An error of Postgres has a severity. */
interface Fields {
  name: string
  message: string
  stack?: string
  cause?: unknown
  severity?: string
  code?: string
  table?: string
  constraint?: string
}

/** The fields of `value`. A value that is not an error can be private, so its type stands for it. */
const fieldsOf = (value: unknown): Fields =>
  value instanceof Error
    ? value
    : { name: 'Error', message: `a value that is not an error (${typeof value})` }

/** The name and the code of `value`, for the text of an AggregateError. */
function shortName(value: unknown): string {
  if (!(value instanceof Error)) return fieldsOf(value).message
  const { name, code } = fieldsOf(value)
  return [name, code].filter(Boolean).join(' ')
}

/**
 * The text of `error` for a log. Postgres can quote a value, so its code and its names stand for its
 * text. The text of an AggregateError has the names and the codes of its errors.
 */
export function textOf(error: unknown): string {
  const { message, severity, code, table, constraint } = fieldsOf(error)
  if (error instanceof AggregateError) {
    return [message, error.errors.map(shortName).join(', ')].filter(Boolean).join(': ')
  }
  if (severity === undefined) return message
  return `Postgres refused a statement: ${[code, table, constraint].filter(Boolean).join(', ')}`
}

/** The frames: the last lines of the stack. The text comes before them, and can have a line break. */
const framesOf = ({ stack = '', message }: Fields): string =>
  /(?:\n {4}at .*)*$/.exec(stack.replace(message, ''))![0]

/**
 * A copy of `error`: its name, its text, its code, its frames and its causes. Postgres and a bucket
 * put values and keys into the other fields, so those stay out. `change` gets each text.
 */
export function copyOf(
  error: unknown,
  change: (text: string) => string,
  causes = MAX_CAUSES,
): Error {
  const fields = fieldsOf(error)
  const { name, code, cause } = fields
  const text = change(textOf(error))
  const deeper = cause !== undefined && causes > 0
  const copy = new Error(text, deeper ? { cause: copyOf(cause, change, causes - 1) } : {})
  copy.name = name
  copy.stack = `${name}: ${text}${framesOf(fields)}`
  return code === undefined ? copy : Object.assign(copy, { code })
}

/** `error` for a log, with the fields of `copyOf`. A value that is not an error stays as it is. */
export function forLog(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  const copy = copyOf(error, text => text)
  // The stack has the name. Node writes `Error [TypeError]` when the error also has it.
  for (let e: unknown = copy; e instanceof Error; e = e.cause) Reflect.deleteProperty(e, 'name')
  return copy
}
