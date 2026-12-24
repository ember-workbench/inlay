import { describe, expect, it } from 'vitest'
import {
  colourRoles,
  CONTRAST_LIMIT,
  contrast,
  DEFAULT_LIVERY,
  mixColours,
  proposeLivery,
  ROOM_BRAND_LIMIT,
  ROOM_FONTS,
  ROOM_RADII,
  roomLivery,
  roomLiveryValue,
  tenantOf,
  themeFile,
  themeVariables,
} from '../src/index.ts'
import type { Livery } from '../src/index.ts'

const ACME: Livery = {
  tenant: 'acme-legal',
  brand: 'Acme Legal',
  mark: 'A',
  accent: '#1e3a5f',
  accentForeground: '#ffffff',
  background: '#fbf8f3',
  foreground: '#1b2430',
  tile: '#ece6da',
  radius: '3px',
  font: 'Georgia, serif',
  fontName: 'Georgia, serif',
  texts: {},
}

describe('contrast', () => {
  it('gives the WCAG contrast ratio of two colours, in each order', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#777777')).toBe(1)
    expect(contrast('#ffffff', '#1e3a5f').toFixed(1)).toBe('11.5')
    expect(contrast('#1b2430', '#fbf8f3').toFixed(1)).toBe('14.8')
    expect(contrast('#b7791f', '#ffffff').toFixed(1)).toBe('3.6')
  })

  it('reads capitals and refuses a value that is not a hex colour', () => {
    expect(contrast('#FFFFFF', '#000000')).toBeCloseTo(21, 5)
    expect(() => contrast('white', '#000000')).toThrow(/hex/)
    expect(() => contrast('#fff', '#000000')).toThrow(/hex/)
  })

  it('has a limit of 4.5:1', () => {
    expect(CONTRAST_LIMIT).toBe(4.5)
  })
})

describe('the theme file', () => {
  it('gives the seven custom properties, in order', () => {
    expect(themeVariables(ACME)).toEqual([
      ['--inlay-meeting-accent', '#1e3a5f'],
      ['--inlay-meeting-accent-foreground', '#ffffff'],
      ['--inlay-meeting-background', '#fbf8f3'],
      ['--inlay-meeting-foreground', '#1b2430'],
      ['--inlay-meeting-tile', '#ece6da'],
      ['--inlay-meeting-radius', '3px'],
      ['--inlay-meeting-font', 'Georgia, serif'],
    ])
  })

  it('writes the file of the tenant', () => {
    expect(themeFile(ACME)).toBe(
      [
        '/* livery/acme-legal.css · tenant acme-legal */',
        ':root {',
        '  --inlay-meeting-accent: #1e3a5f;',
        '  --inlay-meeting-accent-foreground: #ffffff;',
        '  --inlay-meeting-background: #fbf8f3;',
        '  --inlay-meeting-foreground: #1b2430;',
        '  --inlay-meeting-tile: #ece6da;',
        '  --inlay-meeting-radius: 3px;',
        '  --inlay-meeting-font: Georgia, serif;',
        '}',
        '',
      ].join('\n'),
    )
  })

  it('refuses a value that could end the declaration', () => {
    expect(() => themeFile({ ...ACME, font: 'serif; } body { display: none' })).toThrow(/font/)
    expect(() => themeFile({ ...ACME, tenant: 'a b' })).toThrow(/tenant/)
  })

  it('has a plain default with no brand', () => {
    expect(DEFAULT_LIVERY).toMatchObject({
      tenant: 'meetings',
      brand: 'Meetings',
      accent: '#047857',
      accentForeground: '#ffffff',
      background: '#ffffff',
      foreground: '#172026',
      tile: '#f4f7f8',
      radius: '8px',
      font: 'system-ui, sans-serif',
    })
  })
})

describe('proposeLivery', () => {
  it('takes the first colour that passes with white text as the only accent', () => {
    const proposal = proposeLivery(['#1e3a5f', '#b7791f', '#fbf8f3'], ACME)
    expect(proposal.livery).toMatchObject({
      accent: '#1e3a5f',
      accentForeground: '#ffffff',
      background: '#fbf8f3',
      foreground: '#172026',
      tile: mixColours('#fbf8f3', '#172026', 0.08),
      brand: 'Acme Legal',
      radius: '3px',
    })
    expect(proposal.drops).toEqual([
      { hex: '#1e3a5f', role: 'accent', ratio: contrast('#1e3a5f', '#ffffff') },
      { hex: '#b7791f', role: 'unused', reason: 'contrast', ratio: contrast('#b7791f', '#ffffff') },
      { hex: '#fbf8f3', role: 'background', ratio: contrast('#fbf8f3', '#ffffff') },
    ])
    expect(proposal.accentFound).toBe(true)
  })

  it('takes a very dark colour as the background, with light text', () => {
    const proposal = proposeLivery(['#0e7490', '#0b1720'])
    expect(proposal.drops.map(drop => drop.role)).toEqual(['accent', 'background'])
    expect(proposal.livery).toMatchObject({
      accent: '#0e7490',
      background: '#0b1720',
      foreground: '#e6f1f4',
      tile: mixColours('#0b1720', '#e6f1f4', 0.08),
    })
  })

  it('prefers a very light background to a very dark one, and white when there is none', () => {
    expect(proposeLivery(['#1e3a5f', '#0b1720', '#fbf8f3']).livery.background).toBe('#fbf8f3')
    expect(proposeLivery(['#1e3a5f', '#b7791f']).livery.background).toBe('#ffffff')
  })

  it('uses one accent only: a second colour that passes is not used', () => {
    const proposal = proposeLivery(['#1e3a5f', '#0e7490'])
    expect(proposal.drops[1]).toMatchObject({ hex: '#0e7490', role: 'unused', reason: 'accent' })
  })

  it('takes the first colour when none passes, with the text that reads best on it', () => {
    const proposal = proposeLivery(['#b7791f'])
    expect(proposal.accentFound).toBe(false)
    expect(proposal.livery.accent).toBe('#b7791f')
    expect(proposal.livery.accentForeground).toBe('#172026')
    expect(proposal.drops[0]).toMatchObject({ role: 'accent' })
  })

  it('keeps the base for no colours, and reads capitals', () => {
    expect(proposeLivery([]).livery).toEqual(DEFAULT_LIVERY)
    expect(proposeLivery(['#1E3A5F']).drops[0]?.hex).toBe('#1e3a5f')
  })
})

describe('colourRoles', () => {
  it('gives each colour its role in a livery', () => {
    expect(colourRoles(['#1e3a5f', '#b7791f', '#fbf8f3', '#ece6da', '#1b2430'], ACME)).toEqual([
      { hex: '#1e3a5f', role: 'accent', ratio: contrast('#1e3a5f', '#ffffff') },
      { hex: '#b7791f', role: 'unused', reason: 'contrast', ratio: contrast('#b7791f', '#ffffff') },
      { hex: '#fbf8f3', role: 'background', ratio: contrast('#fbf8f3', '#ffffff') },
      { hex: '#ece6da', role: 'tile', ratio: contrast('#ece6da', '#ffffff') },
      { hex: '#1b2430', role: 'foreground', ratio: contrast('#1b2430', '#ffffff') },
    ])
  })
})

describe('tenantOf', () => {
  it('makes the tenant id from the brand', () => {
    expect(tenantOf('Acme Legal')).toBe('acme-legal')
    expect(tenantOf('  Tidewater  Clinic! ')).toBe('tidewater-clinic')
    expect(tenantOf('***')).toBe('default')
  })
})

describe('the livery of a room (2026-12-17)', () => {
  const stored = {
    brand: 'Acme Legal',
    accent: '#1e3a5f',
    accentForeground: '#ffffff',
    background: '#fbf8f3',
    foreground: '#1b2430',
    tile: '#ece6da',
    radius: '3px',
    font: 'Georgia, serif',
  }

  it('keeps the brand, the five colours, the corners and the font, and nothing else', () => {
    expect(roomLiveryValue({ ...ACME, texts: { join: 'Join' } })).toEqual(stored)
  })

  it('reads the stored value as a livery: the tenant, the mark and the font name follow', () => {
    expect(roomLivery(stored)).toEqual(ACME)
    expect(roomLivery({ ...stored, accent: '#1E3A5F', extra: 'x' })?.accent).toBe('#1e3a5f')
    expect(roomLivery({ ...stored, brand: '' })).toMatchObject({
      brand: '',
      mark: 'M',
      tenant: 'default',
    })
  })

  it('keeps the brand, the corners and the font as they are, and a colour in lower case', () => {
    expect(roomLiveryValue({ ...ACME, brand: '#ABCDEF', tile: '#ABCDEF' })).toEqual({
      ...stored,
      brand: '#ABCDEF',
      tile: '#abcdef',
    })
    expect(() => roomLiveryValue({ ...ACME, radius: '99px', font: 'x' })).toThrow(
      'The radius "99px" of the room livery is not valid.',
    )
    expect(() => roomLiveryValue({ ...ACME, font: 3 as unknown as string })).toThrow(
      'The font "3" of the room livery is not valid.',
    )
  })

  it('takes the whole first character of the brand as the mark', () => {
    expect(roomLivery({ ...stored, brand: ' 🚀 Rocket' })?.mark).toBe('🚀')
    expect(roomLivery({ ...stored, brand: 'acme' })?.mark).toBe('A')
  })

  it('offers the corners and the fonts of the setup page only', () => {
    expect(ROOM_RADII).toEqual(['0px', '3px', '8px', '14px'])
    expect(ROOM_FONTS).toEqual([
      { font: 'system-ui, sans-serif', name: 'The system sans' },
      { font: 'Georgia, serif', name: 'Georgia, serif' },
    ])
    expect(roomLivery(roomLiveryValue(DEFAULT_LIVERY))).toEqual(DEFAULT_LIVERY)
  })

  // Each person can write the meeting document, and a page puts these values in a style.
  const bad: [string, unknown][] = [
    ['a colour name', { ...stored, accent: 'red' }],
    ['a short hex colour', { ...stored, background: '#fff' }],
    ['a colour with more CSS', { ...stored, tile: '#ece6da; background: url(x)' }],
    ['a colour that is not text', { ...stored, foreground: 0x1b2430 }],
    ['corners that the page does not offer', { ...stored, radius: '99px' }],
    ['corners with more CSS', { ...stored, radius: '3px; color: red' }],
    ['a font that the page does not offer', { ...stored, font: 'Comic Sans MS' }],
    ['a font with more CSS', { ...stored, font: 'Georgia, serif; color: red' }],
    ['a brand that is too long', { ...stored, brand: 'A'.repeat(ROOM_BRAND_LIMIT + 1) }],
    ['a brand with a control character', { ...stored, brand: 'Acme\u0000Legal' }],
    ['a brand with a new line', { ...stored, brand: 'Acme\nLegal' }],
    ['a brand that turns the text direction', { ...stored, brand: 'Acme \u202eLegal' }],
    ['a brand that is not text', { ...stored, brand: ['Acme'] }],
    ['a missing value', { ...stored, tile: undefined }],
  ]

  it.each(bad)('reads no livery for %s', (_name, value) => {
    expect(roomLivery(value)).toBeUndefined()
  })

  it.each([null, 'Acme', 3, [], ['#1e3a5f']])('reads no livery from %j', value => {
    expect(roomLivery(value)).toBeUndefined()
  })

  it('refuses to keep a livery that a page would not read', () => {
    for (const [, value] of bad.slice(0, 12)) {
      const livery = { ...ACME, ...(value as Partial<Livery>) }
      expect(() => roomLiveryValue(livery)).toThrow(/not valid/)
    }
    expect(roomLiveryValue({ ...ACME, brand: 'A'.repeat(ROOM_BRAND_LIMIT) }).brand).toHaveLength(
      ROOM_BRAND_LIMIT,
    )
  })
})
