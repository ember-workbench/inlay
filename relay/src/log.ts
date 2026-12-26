// What the relay can write to a log. A meeting can hold private text, and the name of a room is its
// key, so a log gets a mark of the room, and an error without the values of a statement.
import { createHash } from 'node:crypto'

/**
 * The mark of `room` in a log: the first 12 digits of the SHA-256 of its name. An operator who has
 * the name finds its lines: `printf %s inlay-demo:<id> | sha256sum | cut -c1-12`.
 */
export const roomMark = (room: string): string =>
  createHash('sha256').update(room).digest('hex').slice(0, 12)

/** The fields of an error that `forLog` reads. An error of Postgres has a severity. */
interface Fields {
  severity?: string
  code?: string
  table?: string
  constraint?: string
}

/** The text of `error`. Postgres can quote a value, so its code and its names stand for its text. */
function textOf(error: Error & Fields): string {
  if (error.severity === undefined) return error.message
  const { code, table, constraint } = error
  return `Postgres refused a statement: ${[code, table, constraint].filter(Boolean).join(', ')}`
}

/**
 * `error` for a log: its name, its text, its code, its frames and its cause. Postgres and a bucket
 * put values and keys into the other fields, so those stay out.
 */
export function forLog(error: unknown): unknown {
  if (!(error instanceof Error)) return error
  const text = textOf(error)
  const { code } = error as Fields
  const safe = new Error(text, error.cause === undefined ? {} : { cause: forLog(error.cause) })
  // The frames are the last lines of the stack. The lines before them have the text of the error.
  const frames = /(?:\n {4}at .*)*$/.exec(error.stack ?? '')![0]
  safe.stack = `${error.name}: ${text}${frames}`
  return code === undefined ? safe : Object.assign(safe, { code })
}
