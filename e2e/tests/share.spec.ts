// The short link and the invite of a meeting: a host sets up the meeting of the design, opens
// the room, and gets the share sheet, the calendar links, the .ics file and the card picture. The
// pictures are in screenshots.spec.ts; these tests check the text.
import { readFileSync } from 'node:fs'
import { expect, test as it } from '@playwright/test'
import { CODE, openDesignMeeting } from './share-page'

it('the share sheet has the short link, the time and the calendar links', async ({ page }) => {
  await openDesignMeeting(page)
  const sheet = page.locator('[data-test-meet-share-sheet]')
  await expect(
    sheet.getByRole('heading', { name: 'Throughline with Tina and Devin' }),
  ).toBeVisible()
  await expect(sheet.locator('[data-test-meet-share-when]')).toHaveText(
    'Mon Dec 21, 10:00 to 10:45 AM Pacific',
  )
  const google = new URL(
    (await sheet.getByRole('link', { name: 'Google Calendar' }).getAttribute('href'))!,
  )
  expect(google.searchParams.get('dates')).toBe('20261221T180000Z/20261221T184500Z')
  expect(google.searchParams.get('location')).toBe(`https://meet.inlay.ember-workbench.dev/${CODE}`)
  const outlook = new URL(
    (await sheet.getByRole('link', { name: 'Outlook' }).getAttribute('href'))!,
  )
  expect(outlook.searchParams.get('startdt')).toBe('2026-12-21T18:00:00Z')
  // Go to the room closes the sheet; the join screen has the same link.
  await sheet.getByRole('button', { name: 'Go to the room' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByLabel('Meeting link', { exact: true })).toHaveValue(
    `meet.inlay.ember-workbench.dev/${CODE}`,
  )
})

it('Download .ics gives the event of the meeting', async ({ page }) => {
  await openDesignMeeting(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download .ics' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe(`${CODE}.ics`)
  const ics = readFileSync((await file.path())!, 'utf8')
  const unfolded = ics.replace(/\r\n /g, '')
  expect(unfolded).toContain(`UID:${CODE}@meet.inlay.ember-workbench.dev`)
  expect(unfolded).toContain('DTSTART:20261221T180000Z')
  expect(unfolded).toContain('DTEND:20261221T184500Z')
  expect(unfolded).toContain('SUMMARY:Throughline with Tina and Devin')
  expect(unfolded).toContain('· Recap (5 min)')
  expect(unfolded).toContain('TRIGGER:-PT10M')
})

it('the relay gets the card of the meeting, with a picture of 1200 x 630', async ({ page }) => {
  const { codeRequest } = await openDesignMeeting(page)
  const card = codeRequest().postDataJSON() as {
    title: string
    brand: string
    start: number
    end: number
    colours: Record<string, string>
    image: string
  }
  expect(card.title).toBe('Throughline with Tina and Devin')
  expect(card.brand).toBe('throughline')
  expect(card.start).toBe(Date.UTC(2026, 11, 21, 18))
  expect(card.end).toBe(Date.UTC(2026, 11, 21, 18, 45))
  expect(card.colours).toEqual({ background: '#f4f1ea', foreground: '#0c1a3c', accent: '#0c1a3c' })
  const png = Buffer.from(card.image, 'base64')
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
})
