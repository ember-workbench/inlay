import { describe, expect, it } from 'vitest'
import { boardCardOf, initialsOf, safeColor } from '../src/board.ts'

const palette = { tags: { Docs: '#2563eb' }, people: { 'Jo Grant': '#2563eb' } }

describe('boardCardOf', () => {
  it('reads the fields of a card record, with the colours of the palette', () => {
    expect(
      boardCardOf(
        {
          id: 'c1',
          title: 'Write the guide',
          tags: ['Docs', 'Other', 7],
          assignee: 'Jo Grant',
          due: '2027-01-08',
        },
        palette,
      ),
    ).toEqual({
      title: 'Write the guide',
      tags: [
        { name: 'Docs', color: '#2563eb' },
        { name: 'Other', color: '#6b7280' },
      ],
      assignee: { name: 'Jo Grant', color: '#2563eb' },
      due: 'Jan 8',
    })
  })

  it('gives no tags, no assignee and no date for a card with only a title', () => {
    expect(boardCardOf({ id: 'c2', title: 'Plain' }, palette)).toEqual({
      title: 'Plain',
      tags: [],
      assignee: undefined,
      due: undefined,
    })
  })

  it('does not show a date that is not a calendar date', () => {
    expect(boardCardOf({ id: 'c3', title: 'T', due: 'soon' }, palette).due).toBeUndefined()
    expect(boardCardOf({ id: 'c3', title: 'T', due: '2027-13-40' }, palette).due).toBeUndefined()
    expect(boardCardOf({ id: 'c3', title: 'T', due: '2026-12-23' }, palette).due).toBe('Dec 23')
  })

  it('gives an assignee with no palette colour the fallback colour', () => {
    expect(boardCardOf({ id: 'c4', title: 'T', assignee: 'Zed' }, palette).assignee).toEqual({
      name: 'Zed',
      color: '#6b7280',
    })
    expect(boardCardOf({ id: 'c4', title: 'T', assignee: '' }, palette).assignee).toBeUndefined()
  })
})

describe('initialsOf', () => {
  it('gives the first letter of the first two words', () => {
    expect(initialsOf('Jo Grant')).toBe('JG')
    expect(initialsOf('ana')).toBe('A')
    expect(initialsOf('  Mara  de la Kim ')).toBe('MD')
    expect(initialsOf('')).toBe('')
  })
})

describe('safeColor', () => {
  it('keeps a hex colour, and replaces each other value', () => {
    expect(safeColor('#7c3aed')).toBe('#7c3aed')
    expect(safeColor('red')).toBe('#6b7280')
    expect(safeColor('#fff; background: url(x)')).toBe('#6b7280')
    expect(safeColor(undefined)).toBe('#6b7280')
  })
})
