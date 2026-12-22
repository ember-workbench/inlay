// The rules of packages/ember/src/board.css that need new CSS features. A browser without a
// feature must keep the rest of the look: the anchor rules are only in one `@supports` block, and
// the motion of the lifted card uses only `calc()`, `max()` and `clamp()`. Each browser of the
// gate has these features, so these tests read the text of the style sheet and open no page.
import { readFileSync } from 'node:fs'
import { expect, test as it } from '@playwright/test'

const css = readFileSync(
  new URL('../../packages/ember/src/board.css', import.meta.url),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//g, '')

const SUPPORTS = '@supports (position-anchor: --a) and (anchor-scope: all)'

/** The text of each block that starts with `prelude`, and the text outside those blocks. */
function split(text: string, prelude: string): { inside: string[]; outside: string } {
  const inside: string[] = []
  let outside = ''
  let at = 0
  for (;;) {
    const start = text.indexOf(prelude, at)
    if (start === -1) break
    outside += text.slice(at, start)
    const open = text.indexOf('{', start)
    let depth = 1
    let end = open + 1
    for (; end < text.length && depth > 0; end++) {
      if (text[end] === '{') depth++
      else if (text[end] === '}') depth--
    }
    inside.push(text.slice(open + 1, end - 1))
    at = end
  }
  return { inside, outside: outside + text.slice(at) }
}

const ANCHOR_RULES = [/anchor-scope\s*:/, /anchor-name\s*:/, /position-anchor\s*:/, /anchor\(/]

it.describe('board.css', () => {
  it('has the anchor rules of the drag preview only in the @supports block', () => {
    const { inside, outside } = split(css, SUPPORTS)
    expect(inside).toHaveLength(1)
    const block = inside[0] ?? ''
    for (const rule of ANCHOR_RULES) {
      expect(block).toMatch(rule)
      expect(outside).not.toMatch(rule)
    }
    expect(block).toMatch(/position:\s*fixed\s*!important/)
    expect(outside).not.toMatch(/position:\s*fixed/)
  })

  it('does not use abs() or sign(), which some browsers do not have', () => {
    expect(css).not.toMatch(/\b(?:abs|sign)\(/)
  })
})
