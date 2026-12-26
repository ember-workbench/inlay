import { module, test } from 'qunit'
import { setupApplicationTest, useScheme } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { label, role, testId, text } from '@harnessed-ts/core'
import type { Selector } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { InlayHarness } from '@inlay-ts/test-support'
import type { Paint } from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'
import type { Scheme } from 'docs-app/color-scheme'

/** Kolay loads the prose of a page after the route, and the room loads its engine after that. */
const TIMEOUT = 15000

/** The sheet starts IronCalc in a worker before it shows its cells. */
const PART_TIMEOUT = 30000

/** A relay that refuses each connection: nothing listens on port 1. */
const REFUSED = 'ws://localhost:1'

/** A room on the refused relay: the two panes sync in the page, with no network. */
class TestLocation extends Service {
  search = `?relay=${REFUSED}`
  hash = '#room=display-mode-room&engine=yjs'
  href = `https://ember-workbench.dev/inlay/demos/x${this.hash}`
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]

/**
 * The parts of each demo in the pane of Ana: one or more parts of the kind (Joinery, Formwright,
 * Lattice, CodeMirror, Spline or Meridian), with a text or a background of their own.
 */
const PARTS: Record<string, Selector[]> = {
  docs: [role('textbox', { name: 'Document of Ana' }), role('toolbar', { name: 'Format of Ana' })],
  board: [role('listbox', { name: 'To do' }), text('Ship the demos')],
  outline: [text('Plan the release')],
  // The colours of the syntax split a line in parts, so the check is on the editor.
  code: [role('textbox', { name: 'Ana: main.js' }), role('tab', { name: /^main\.js/ })],
  // The board is white paper with dark ink in each scheme (ALWAYS_LIGHT).
  whiteboard: [role('application', { name: 'Whiteboard of Ana' }), text('Who owns each step?')],
  slides: [role('button', { name: 'Plan' }), role('button', { name: 'Follow Ben' })],
  poll: [text('Which day for lunch?'), role('button', { name: 'Close the poll' })],
  form: [label('Where do we eat?')],
  map: [role('button', { name: 'Point' }), label('The canvas of the Map of Ana')],
  sheet: [text('Laptops'), role('tab', { name: 'Budget' })],
  meeting: [
    role('region', { name: 'Meeting panel of Ana' }),
    text('Welcome to the weekly meeting.'),
  ],
}

/** The page and its parts in each scheme: a dark background has a light text. */
const PAINT: Record<Scheme, Paint> = {
  light: { background: 'light', text: 'dark' },
  dark: { background: 'dark', text: 'light' },
}

/** The Code and Meeting windows are dark in each scheme, as a code editor and a call are. */
const ALWAYS_DARK = new Set(['code', 'meeting'])

/** The whiteboard is white paper with dark ink in each scheme, as a real whiteboard is. */
const ALWAYS_LIGHT = new Set(['whiteboard'])

/** Waits for the panes, then reads the page, the room and the parts of `kind`. */
async function checkPaint(kind: string, scheme: Scheme) {
  await visit(`/demos/${kind}`)
  const panes = InlayHarness.at(ember(), testId('demo-panes'))
  await panes.self.waitFor('visible', { timeout: TIMEOUT })
  const expected = PAINT[scheme]
  await InlayHarness.at(ember(), role('heading', { level: 1 })).paint.should.deep.equal(expected)
  await InlayHarness.at(ember(), testId('demo-note')).paint.should.deep.equal(expected)
  await InlayHarness.at(ember(), role('group', { name: 'Pane of Ana' })).paint.should.deep.equal(
    expected,
  )
  await InlayHarness.at(ember(), role('heading', { name: /^Ana/ }), ANA).paint.should.deep.equal(
    expected,
  )
  // A default Joinery button has the colours of the other scheme, as in Joinery.
  await InlayHarness.at(ember(), role('button', { name: 'Start a room' })).paint.should.deep.equal(
    PAINT[scheme === 'light' ? 'dark' : 'light'],
  )
  const inWindow = ALWAYS_DARK.has(kind)
    ? PAINT.dark
    : ALWAYS_LIGHT.has(kind)
      ? PAINT.light
      : expected
  for (const part of PARTS[kind] ?? []) {
    const harness = InlayHarness.at(ember(), part, ANA)
    await harness.self.waitFor('visible', { timeout: PART_TIMEOUT })
    await harness.paint.should.deep.equal(inWindow)
  }
}

/**
 * The live booking page of the guide (booking/demo.md): the title, the zone and the name field.
 * It is not a room with two panes, so it has its own check.
 */
const BOOKING_PARTS: Selector[] = [
  testId('inlay-booking-title'),
  testId('inlay-booking-zone'),
  label('Name'),
]

async function checkBookingPaint(scheme: Scheme) {
  await visit('/booking/demo')
  const page = InlayHarness.at(ember(), testId('inlay-booking-page'))
  await page.self.waitFor('visible', { timeout: TIMEOUT })
  const expected = PAINT[scheme]
  await InlayHarness.at(ember(), role('heading', { level: 1 })).paint.should.deep.equal(expected)
  await page.paint.should.deep.equal(expected)
  for (const part of BOOKING_PARTS) {
    const harness = InlayHarness.at(ember(), part, [testId('inlay-booking-page')])
    await harness.self.waitFor('visible', { timeout: TIMEOUT })
    await harness.paint.should.deep.equal(expected)
  }
  // The book button has the accent colours: those of the other scheme, as in Joinery.
  await InlayHarness.at(ember(), testId('inlay-booking-submit')).paint.should.deep.equal(
    PAINT[scheme === 'light' ? 'dark' : 'light'],
  )
}

for (const scheme of ['light', 'dark'] as const) {
  module(`Acceptance | demos | the ${scheme} scheme`, function (hooks) {
    setupApplicationTest(hooks)
    useScheme(hooks, scheme)

    hooks.beforeEach(function () {
      this.owner.register('service:demo-location', TestLocation)
    })

    for (const kind of Object.keys(PARTS)) {
      test(`${kind}: the page, the room and the parts of the panes are ${scheme}`, async function () {
        await checkPaint(kind, scheme)
        await a11yAudit()
      })
    }

    test(`booking: the live booking page and its parts are ${scheme}`, async function () {
      await checkBookingPaint(scheme)
      await a11yAudit()
    })
  })
}
