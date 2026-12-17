// A host sets the livery by hand: the brand name, pasted hex codes, one colour changed with the
// colour input, the corners and the font, then a reset. The preview, the contrast pills, the list
// of colours and the theme file follow.
import { expect, test as it } from '@playwright/test'
import { computed, expectLine, expectLines, rgb, SetupPage, style, test } from './setup-page'

const DEFAULT_FILE = (tenant: string) => [
  `/* livery/${tenant}.css · tenant ${tenant} */`,
  ':root {',
  '  --inlay-meeting-accent: #047857;',
  '  --inlay-meeting-accent-foreground: #ffffff;',
  '  --inlay-meeting-background: #ffffff;',
  '  --inlay-meeting-foreground: #172026;',
  '  --inlay-meeting-tile: #f4f7f8;',
  '  --inlay-meeting-radius: 8px;',
  '  --inlay-meeting-font: system-ui, sans-serif;',
  '}',
]

it('the host sets the livery by hand, and the preview and the theme file follow', async ({
  page,
}) => {
  const setup = await new SetupPage(page).open()
  await setup.mode('By hand').click()
  const checks = test(setup.livery, 'inlay-setup-check')
  const drops = test(setup.livery, 'inlay-setup-drop')
  const brand = test(setup.preview, 'inlay-setup-brand')

  // The default livery.
  await expect.poll(() => setup.tokens()).toEqual([
    '#047857',
    '#ffffff',
    '#ffffff',
    '#172026',
    '#f4f7f8',
  ])
  await expect.poll(() => setup.themeFile()).toEqual(DEFAULT_FILE('meetings'))
  await expectLines(checks, ['Text on accent 5.5:1 passes', 'Text on background 16.5:1 passes'])
  await expect(drops).toHaveCount(0)
  await expectLine(brand, 'Meetings')

  // The brand name: the preview, the hint of the card and the name of the theme file.
  await setup.field('Brand name').fill('Acme Legal')
  await expectLine(brand, 'Acme Legal')
  await expect(setup.livery).toContainText('Each meeting of Acme Legal uses it.')
  await expect.poll(() => setup.themeFile()).toEqual(DEFAULT_FILE('acme-legal'))

  // Pasted hex codes: each one gets a role, or the reason that it is not used.
  await setup.field('Paste hex codes').fill('#1e3a5f, #b7791f, #fbf8f3')
  await setup.livery.getByRole('button', { name: 'Use these' }).click()
  await expect.poll(() => setup.tokens()).toEqual([
    '#1e3a5f',
    '#ffffff',
    '#fbf8f3',
    '#172026',
    '#e9e7e3',
  ])
  await expect(setup.field('Accent')).toHaveValue('#1e3a5f')
  await expect(setup.field('Background')).toHaveValue('#fbf8f3')
  await expectLines(drops, [
    '#1e3a5f Accent: buttons and marks',
    '#b7791f Not used. White text on it is 3.6:1, under 4.5:1.',
    '#fbf8f3 Background',
  ])
  await expectLines(checks, ['Text on accent 11.5:1 passes', 'Text on background 15.6:1 passes'])
  await expect(checks.first()).toHaveAttribute('data-passes', 'true')
  await expect(checks.last()).toHaveAttribute('data-passes', 'true')
  await expect.poll(() => setup.themeFile()).toEqual([
    '/* livery/acme-legal.css · tenant acme-legal */',
    ':root {',
    '  --inlay-meeting-accent: #1e3a5f;',
    '  --inlay-meeting-accent-foreground: #ffffff;',
    '  --inlay-meeting-background: #fbf8f3;',
    '  --inlay-meeting-foreground: #172026;',
    '  --inlay-meeting-tile: #e9e7e3;',
    '  --inlay-meeting-radius: 8px;',
    '  --inlay-meeting-font: system-ui, sans-serif;',
    '}',
  ])
  // The preview, as the browser paints it.
  await expect.poll(() => computed(setup.preview, '--inlay-meeting-accent')).toBe('#1e3a5f')
  await expect.poll(() => style(setup.preview, 'background-color')).toBe(rgb('#fbf8f3'))
  await expect.poll(() => style(setup.preview, 'color')).toBe(rgb('#172026'))
  await expect.poll(() => style(setup.preview, 'border-radius')).toBe('8px')

  // One colour with the colour input: white text on the accent becomes a dark blue, and fails.
  await setup.field('Text on accent').fill('#2b4a6f')
  await expect.poll(() => setup.tokens()).toEqual([
    '#1e3a5f',
    '#2b4a6f',
    '#fbf8f3',
    '#172026',
    '#e9e7e3',
  ])
  await expectLines(checks, ['Text on accent 1.3:1 fails', 'Text on background 15.6:1 passes'])
  await expect(checks.first()).toHaveAttribute('data-passes', 'false')
  await expect(checks.last()).toHaveAttribute('data-passes', 'true')
  await expect
    .poll(() => setup.themeFile())
    .toContain('  --inlay-meeting-accent-foreground: #2b4a6f;')
  await expect
    .poll(() => computed(setup.preview, '--inlay-meeting-accent-foreground'))
    .toBe('#2b4a6f')

  // The text on the background fails too, with a text near the background.
  await setup.field('Text').fill('#e0ddd8')
  await expectLines(checks, ['Text on accent 1.3:1 fails', 'Text on background 1.3:1 fails'])
  await expect.poll(() => style(setup.preview, 'color')).toBe(rgb('#e0ddd8'))
  await setup.field('Text').fill('#172026')
  await expectLines(checks, ['Text on accent 1.3:1 fails', 'Text on background 15.6:1 passes'])

  // The corners and the font.
  await setup.field('Corners').selectOption({ label: 'Square, 0 px' })
  await setup.field('Font').selectOption({ label: 'Georgia, serif' })
  await expect.poll(() => setup.themeFile()).toContain('  --inlay-meeting-radius: 0px;')
  await expect.poll(() => setup.themeFile()).toContain('  --inlay-meeting-font: Georgia, serif;')
  await expect.poll(() => style(setup.preview, 'border-radius')).toBe('0px')
  await expect.poll(() => style(setup.preview, 'font-family')).toMatch(/^Georgia/)

  // Reset to the default: each value, the brand and the list of colours.
  await setup.livery.getByRole('button', { name: 'Reset to the default' }).click()
  await expect.poll(() => setup.tokens()).toEqual([
    '#047857',
    '#ffffff',
    '#ffffff',
    '#172026',
    '#f4f7f8',
  ])
  await expect.poll(() => setup.themeFile()).toEqual(DEFAULT_FILE('meetings'))
  await expectLines(checks, ['Text on accent 5.5:1 passes', 'Text on background 16.5:1 passes'])
  await expect(drops).toHaveCount(0)
  await expect(setup.field('Brand name')).toHaveValue('Meetings')
  await expect(setup.field('Corners')).toHaveValue('8px')
  await expect(setup.field('Font')).toHaveValue('sans')
  await expect.poll(() => style(setup.preview, 'background-color')).toBe(rgb('#ffffff'))
  await expect.poll(() => style(setup.preview, 'border-radius')).toBe('8px')
  await expect.poll(() => style(setup.preview, 'font-family')).toMatch(/^Inter/)
})
