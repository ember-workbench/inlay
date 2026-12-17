import { describe, expect, it } from 'vitest'
import {
  CONTRAST_LIMIT,
  contrast,
  DEFAULT_LIVERY,
  proposeLivery,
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
      tenant: 'default',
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
    expect(proposal.livery).toEqual(ACME)
    expect(proposal.drops).toEqual([
      { hex: '#1e3a5f', role: 'accent', ratio: contrast('#1e3a5f', '#ffffff') },
      { hex: '#b7791f', role: 'unused', reason: 'contrast', ratio: contrast('#b7791f', '#ffffff') },
      { hex: '#fbf8f3', role: 'background', ratio: contrast('#fbf8f3', '#ffffff') },
    ])
    expect(proposal.accentFound).toBe(true)
  })

  it('takes a very dark colour as the background, and makes text that passes on it', () => {
    const proposal = proposeLivery(['#0e7490', '#0b1720'])
    expect(proposal.drops.map(drop => drop.role)).toEqual(['accent', 'background'])
    const { livery } = proposal
    expect(livery.accent).toBe('#0e7490')
    expect(livery.background).toBe('#0b1720')
    expect(contrast(livery.foreground, livery.background)).toBeGreaterThanOrEqual(CONTRAST_LIMIT)
    expect(livery.tile).not.toBe(livery.background)
  })

  it('uses one accent only: a second colour that passes is not used', () => {
    const proposal = proposeLivery(['#1e3a5f', '#0e7490'])
    expect(proposal.drops[1]).toMatchObject({ hex: '#0e7490', role: 'unused', reason: 'accent' })
  })

  it('keeps the accent of the base when no colour passes', () => {
    const proposal = proposeLivery(['#b7791f'])
    expect(proposal.accentFound).toBe(false)
    expect(proposal.livery.accent).toBe(DEFAULT_LIVERY.accent)
    expect(proposal.drops[0]).toMatchObject({ role: 'unused', reason: 'contrast' })
  })

  it('keeps the base for no colours, and reads capitals', () => {
    expect(proposeLivery([]).livery).toEqual(DEFAULT_LIVERY)
    expect(proposeLivery(['#1E3A5F']).drops[0]?.hex).toBe('#1e3a5f')
  })

  it('gives a tile role to a colour that is the tile of the base', () => {
    const proposal = proposeLivery(['#1e3a5f', '#ece6da'], ACME)
    expect(proposal.drops[1]).toMatchObject({ role: 'tile' })
  })
})
