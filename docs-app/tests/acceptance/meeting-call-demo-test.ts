import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { configure, getConfig, role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { MeetingCallHarness, MeetingPrejoinHarness } from '@inlay-ts/test-support'

/** WebRTC and the in-page server take some seconds to connect two peers. */
const TIMEOUT = 15000

/** A page with no room: the two panes call each other in the page. */
class PageLocation extends Service {
  search = ''
  hash = '#engine=yjs'
  href = `https://ember-workbench.dev/inlay/demos/meeting${this.hash}`
  setHash(hash: string) {
    this.hash = hash
  }
  onHashChange() {
    return () => {}
  }
}

/** A camera with no camera: the video track of a canvas. */
function canvasStream(): MediaStream {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 90
  return canvas.captureStream(1)
}

/** The media devices of the demo, with one fake camera and no microphone. */
class FakeMedia extends Service {
  devices = {
    getUserMedia: () => Promise.resolve(canvasStream()),
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
  }
}

const ANA = [role('group', { name: 'Pane of Ana' })]
const BEN = [role('group', { name: 'Pane of Ben' })]

module('Acceptance | the meeting demo: a call', function (hooks) {
  setupApplicationTest(hooks)

  let before = getConfig()

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', PageLocation)
    this.owner.register('service:demo-media', FakeMedia)
    // A matcher waits for the WebRTC connection of the two panes.
    before = { ...getConfig() }
    configure({ defaultTimeout: TIMEOUT, retryAssertions: true })
  })

  hooks.afterEach(function () {
    configure({ defaultTimeout: before.defaultTimeout, retryAssertions: before.retryAssertions })
  })

  test('the two panes of one page call each other, and each shows the video of the other', async function () {
    await visit('/demos/meeting')
    for (const pane of [ANA, BEN]) {
      const prejoin = MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), pane)
      await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
      await prejoin.join()
    }
    const ana = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), ANA)
    const ben = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), BEN)
    await ana.tileMedia.should.include('Ben: video')
    await ben.tileMedia.should.include('Ana: video')
  })
})
