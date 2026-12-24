// Takes `meet.built.png`: the poll in a real call of three people, to put beside `AMeet.dc.html`,
// and `meet-writing.built.png`, the form, to put beside `AMeetCreate.dc.html`.
//
//   RELAY_PORT=5187 node docs-app/e2e/relay.ts
//   pnpm --filter docs-app start --port 4392
//   node docs/design/poll/meet.mjs [meet page]
//
// A call has four people at most, so the picture of six people is the story (`compare.mjs`).
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const here = dirname(fileURLToPath(import.meta.url))
const MEET = process.argv[2] ?? 'http://localhost:4392/meet?relay=ws://localhost:5187'

const browser = await chromium.launch({
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})

async function person() {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    permissions: [],
  })
  await context.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('No device in this picture.', 'NotAllowedError'))
  })
  const page = await context.newPage()
  page.on('pageerror', error => console.error(`page error: ${error.message}`))
  return page
}

async function join_(page, name) {
  await page.getByLabel('Your name').fill(name)
  await page.getByRole('button', { name: 'Join now' }).click()
  await page.locator('[data-test-inlay-meeting-call][data-state="connected"]').waitFor()
  await page.getByRole('tab', { name: 'Workspace', exact: true }).click()
}

const shoot = async (page, file) => {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(here, file) })
  console.log(file)
}

try {
  const joe = await person()
  await joe.goto(MEET, { timeout: 90_000 })
  await joe.getByRole('button', { name: 'Start a room' }).click()
  await joe.getByLabel('Meeting link').waitFor()
  await joe.waitForFunction(() =>
    /room=|^\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(location.hash + location.pathname),
  )
  await joe.waitForTimeout(1500)
  const link = joe.url()
  await join_(joe, 'Joe G')
  const others = await Promise.all([person(), person()])
  for (const [index, page] of others.entries()) {
    await page.goto(link)
    await join_(page, ['Ana M', 'Ray K'][index])
  }
  await joe.getByRole('button', { name: 'New poll' }).click()
  await joe.getByLabel('Question').fill('Which day for lunch?')
  for (const [index, day] of ['Tuesday', 'Thursday', 'Friday'].entries())
    await joe.getByLabel(`Option ${index + 1}`).fill(day)
  await joe.getByLabel('Question').focus()
  await shoot(joe, 'meet-writing.built.png')
  const [ana] = others
  await ana.getByRole('tab', { name: 'Poll Draft' }).click()
  console.log('Ana sees:', await ana.locator('[data-test-inlay-poll-note]').innerText())
  await joe.getByRole('button', { name: 'Start the poll' }).click()
  // A real pointer on the row: a vote, the vote taken back, and the vote again.
  const row = joe.locator('.inlay-poll-row').first()
  for (const checked of ['true', 'false', 'true']) {
    await row.click({ position: { x: 300, y: 30 } })
    await joe.locator(`[role="radio"][aria-checked="${checked}"]`).first().waitFor()
    const mine = await joe.getByRole('radio', { name: 'Tuesday' }).getAttribute('aria-checked')
    if (mine !== checked) throw new Error(`The vote is ${mine}, not ${checked}.`)
  }
  await ana.getByRole('radio', { name: 'Thursday' }).click()
  await ana.locator('[data-test-inlay-poll-face]').nth(1).waitFor()
  await joe.locator('[data-test-inlay-poll-face]').nth(1).waitFor()
  await joe.mouse.move(5, 5)
  // Ray did not open the poll, and the others still see the name.
  await ana.getByText('2 of 3 people voted · waiting for Ray').waitFor()
  await shoot(ana, 'meet.built.png')
  // A person who loads the page again keeps the poll and the vote.
  await joe.reload()
  await join_(joe, 'Joe G')
  await joe.getByRole('tab', { name: /^Poll/ }).click()
  console.log('Joe after a reload:', await joe.locator('[data-test-inlay-poll-owner]').innerText())
  console.log('Turnout:', await joe.locator('[data-test-inlay-poll-turnout]').innerText())
} finally {
  await browser.close()
}
