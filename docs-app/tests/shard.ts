// The parts of the guide tests, for CI: each part runs in its own job (scripts/gate.mjs).

/** What QUnit says of a test. */
export interface TestInfo {
  testId: string
  module: string
}

declare global {
  // The types of QUnit do not have this option yet.
  interface Config {
    testFilter?: (test: TestInfo) => boolean
  }
}

/** A number from the text of a name. The same name gives the same number in each browser. */
function numberOf(name: string): number {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + letter.codePointAt(0)!) % 1_000_003
  return sum
}

/**
 * The part of each test, from 1 to `total`. The tests of one module go to the parts in turn, because
 * the slow tests are in a few modules. The part comes only from the name of the module and the place
 * of the test in it. So each job gives a test the same part, and each test is in exactly one part.
 */
export function shards(total: number): (test: TestInfo) => number {
  const places = new Map<string, Map<string, number>>()
  return ({ testId, module }) => {
    const tests = places.get(module) ?? new Map<string, number>()
    places.set(module, tests)
    // QUnit asks more than one time for a test. The first time gives its place.
    const place = tests.get(testId) ?? tests.size
    tests.set(testId, place)
    return ((numberOf(module) + place) % total) + 1
  }
}

/** True for the tests of the part `shard`, for example `1/3`. Throws for a text that is no part. */
export function inShard(shard: string): (test: TestInfo) => boolean {
  const [, index = 0, total = 0] = (/^(\d+)\/(\d+)$/.exec(shard) ?? []).map(Number)
  if (index < 1 || index > total) throw new Error(`"${shard}" is not a part, such as "1/3".`)
  const shardOf = shards(total)
  return test => shardOf(test) === index
}
