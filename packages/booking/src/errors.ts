// The errors of the booking module. A message is fixed text for its code: it never contains a
// secret, an email address or other text from a visitor.

const ERRORS = {
  INVALID_INPUT: { status: 400, message: 'The request is not valid.' },
  PAGE_NOT_FOUND: { status: 404, message: 'The booking page does not exist.' },
  SLOT_UNAVAILABLE: { status: 409, message: 'This time is not a slot of the booking page.' },
  SLOT_TAKEN: { status: 409, message: 'This slot is no longer free. Choose a different slot.' },
  IDEMPOTENCY_CONFLICT: {
    status: 409,
    message: 'A different booking already used this idempotency key.',
  },
  BOOKING_IN_PROGRESS: {
    status: 409,
    message: 'A booking with this idempotency key is in progress. Try again in a moment.',
  },
  RATE_LIMITED: { status: 429, message: 'Too many requests. Try again later.' },
  INVALID_PAGE: { status: 500, message: 'The booking page has a setting that is not valid.' },
  CALENDAR_FAILED: { status: 502, message: 'The calendar did not accept the booking. Try again.' },
  MEETING_FAILED: { status: 502, message: 'The meeting was not made. Try again.' },
} as const

export type BookingErrorCode = keyof typeof ERRORS

export interface BookingErrorDetails {
  /** The name of the input field or page setting that is not valid. Never its value. */
  field?: string
  /** For `RATE_LIMITED`: the time to wait. */
  retryAfterMs?: number
  cause?: unknown
}

/** An error of the booking module. `code` says what is wrong, and `status` is its HTTP status. */
export class BookingError extends Error {
  readonly status: number
  readonly field?: string
  readonly retryAfterMs?: number

  constructor(
    readonly code: BookingErrorCode,
    details: BookingErrorDetails = {},
  ) {
    const { status, message } = ERRORS[code]
    super(
      details.field === undefined ? message : `${message} Field: ${details.field}.`,
      details.cause === undefined ? undefined : { cause: details.cause },
    )
    this.name = 'BookingError'
    this.status = status
    if (details.field !== undefined) this.field = details.field
    if (details.retryAfterMs !== undefined) this.retryAfterMs = details.retryAfterMs
  }
}
