// A rank is a string that gives the order of records (a fractional index). A new rank between
// two ranks always exists, so a move never runs out of space (ADR 0001).

/** The digits of a rank, in the order of their character codes. */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
/** The last digit. */
const LAST = 'z'
const VALID = /^[0-9A-Za-z]*[1-9A-Za-z]$/

/** True when `rank` is a valid rank: `rankBetween` can use it. A rank from a peer is not trusted. */
export function isRank(rank: unknown): rank is string {
  return typeof rank === 'string' && VALID.test(rank)
}

function check(rank: string): void {
  if (!VALID.test(rank)) {
    throw new RangeError(`"${rank}" is not a rank: use 0-9, A-Z and a-z, with no 0 at the end.`)
  }
}

/** A digit after the first digit of `a` (0 when `a` is empty), or undefined with no such digit. */
function digitBetween(a: string, end: number): string | undefined {
  const low = a ? DIGITS.indexOf(a[0]!) : 0
  return end - low > 1 ? DIGITS[Math.round((low + end) / 2)]! : undefined
}

/**
 * A fraction between `0.a` and 1. It keeps each `z` at the start of `a`: a peer can write a rank
 * with very many digits, so this is a loop and not a recursion.
 */
function above(a: string): string {
  let n = 0
  while (a[n] === LAST) n++
  return a.slice(0, n) + digitBetween(a.slice(n), DIGITS.length)!
}

/** The midpoint of two fractions `0.a` and `0.b`. `a` < `b`. */
function midpoint(a: string, b: string): string {
  let n = 0
  while ((a[n] ?? '0') === b[n]) n++
  const [low, high] = [a.slice(n), b.slice(n)]
  const digit = digitBetween(low, DIGITS.indexOf(high[0]!))
  if (digit !== undefined) return b.slice(0, n) + digit
  if (high.length > 1) return b.slice(0, n + 1)
  return b.slice(0, n) + (low[0] ?? '0') + above(low.slice(1))
}

/**
 * A rank between `before` and `after`. Without `before`, the rank is before `after`; without
 * `after`, it is after `before`; without both, it is the first rank. Throws a `RangeError` when a
 * rank is not valid, or when `before` is not less than `after`.
 */
export function rankBetween(before?: string | null, after?: string | null): string {
  if (before) check(before)
  if (after) check(after)
  if (before && after && before >= after) {
    throw new RangeError(`"${before}" is not before "${after}".`)
  }
  return after ? midpoint(before ?? '', after) : above(before ?? '')
}

/** Compares two ranks, for a sort. */
export function compareRanks(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
