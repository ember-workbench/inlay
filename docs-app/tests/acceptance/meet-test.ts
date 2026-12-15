import { module, test } from 'qunit'
import { setupApplicationTest } from 'docs-app/tests/helpers'
import { visit } from '@ember/test-helpers'
import Service from '@ember/service'
import { role, testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import {
  DemoHarness,
  InlayHarness,
  MeetingCallHarness,
  MeetingPrejoinHarness,
} from '@inlay-ts/test-support'
import { a11yAudit } from 'ember-a11y-testing/test-support'

const TIMEOUT = 15000

/** The location of the meet page. The relay is a local port with no server, so no call connects. */
class MeetLocation extends Service {
  search = '?relay=ws://localhost:9'
  hash = ''
  #listeners = new Set<() => void>()
  get href(): string {
    return `https://meet.inlay.ember-workbench.dev/meet${this.hash}`
  }
  setHash(hash: string) {
    this.hash = hash
    for (const listener of this.#listeners) listener()
  }
  onHashChange(listener: () => void) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

/** One fake camera: the video track of a canvas. */
class FakeMedia extends Service {
  devices = {
    getUserMedia: () => {
      const canvas = document.createElement('canvas')
      return Promise.resolve(canvas.captureStream(1))
    },
    enumerateDevices: () =>
      Promise.resolve([{ deviceId: 'cam', kind: 'videoinput', label: 'Front camera' }]),
  }
}

const ROOM = role('region', { name: 'Meet room' })

module('Acceptance | the meet page', function (hooks) {
  setupApplicationTest(hooks)

  hooks.beforeEach(function () {
    this.owner.register('service:demo-location', MeetLocation)
    this.owner.register('service:demo-media', FakeMedia)
  })

  test('a person starts a room and gets its link, with no guide chrome', async function () {
    await visit('/meet')
    const room = DemoHarness.at(ember(), ROOM)
    await room.self.waitFor('visible', { timeout: TIMEOUT })
    await room.start()
    await room.link.should.match(
      /^https:\/\/meet\.inlay\.ember-workbench\.dev\/meet#room=[a-z0-9-]{36}$/,
    )
    await InlayHarness.at(ember(), role('navigation', { name: 'Guide' })).should.be.absent()
    await a11yAudit()
  })

  test('a person with the link checks the camera, joins the call and leaves it', async function () {
    this.owner.lookup('service:demo-location').setHash('#room=3f0c2a4e-1b5d-4c6f-8a7b-9d0e1f2a3b4c')
    await visit('/meet')
    const prejoin = MeetingPrejoinHarness.at(ember(), testId('inlay-meeting-prejoin'), [ROOM])
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await prejoin.join()
    const call = MeetingCallHarness.at(ember(), testId('inlay-meeting-call'), [ROOM])
    await call.self.waitFor('visible', { timeout: TIMEOUT })
    // The fake devices have no screen share.
    await call.canShare.should.be.false()
    await call.leave()
    await prejoin.self.waitFor('visible', { timeout: TIMEOUT })
    await call.should.be.absent()
  })
})
