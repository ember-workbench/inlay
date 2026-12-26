import { describe, expect, it } from 'vitest'
import { initialOf, inkOn } from '../src/ink.ts'

describe('inkOn', () => {
  it('gives dark text on a light color and white text on a dark color', () => {
    for (const color of ['#34d399', '#fbbf24', '#fb7185', '#38bdf8', '#fff', '#FFFF', '#fbbf24cc'])
      expect(inkOn(color), color).toBe('#0b1215')
    for (const color of ['#1d4ed8', '#b91c1c', '#0f766e', '#7c3aed', '#000', '#1d4ed8cc'])
      expect(inkOn(color), color).toBe('#ffffff')
  })
})

describe('initialOf', () => {
  it('gives the whole first character of a name in upper case', () => {
    expect(initialOf(' ana lima')).toBe('A')
    expect(initialOf('🚀 Rocket')).toBe('🚀')
    expect(initialOf(' ')).toBe('')
  })
})
