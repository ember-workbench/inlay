import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { clearRender, render, settled } from '@ember/test-helpers'
import { on } from '@ember/modifier'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { ember } from '@harnessed-ts/ember'
import { MeetingCall, MeetingPanel, MeetingPrejoin } from '@inlay-ts/ember'
import type {
  CallMediaTrack,
  MeetingTexts,
  PrejoinChoice,
  TranscriberState,
  BackgroundImage,
  EffectBackground,
  VideoEffect,
} from '@inlay-ts/ember'
import type { Meeting, MeetingDocument, TranscriptionConfig } from '@inlay-ts/core'
import {
  InlayHarness,
  MeetingCallHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
} from '@inlay-ts/test-support'
import {
  fakeAudio,
  FakeCall,
  FakeTranscriber,
  FakeDevices,
  fakeVideo,
  memoryMeeting,
  nameOf,
  stopFakeMedia,
} from 'test-app/stories/ember/meeting-fakes'
import { a11yAuditChecked } from '../helpers/a11y-audit-checked.ts'

const NOW = 1_800_000_000_000
const now = () => NOW

/** The lines that the test writes next to the component. */
class Log {
  @tracked lines: string[] = []
  add = (line: string) => (this.lines = [...this.lines, line])
}

const log = () => InlayHarness.at(ember(), testId('log'))

/** The lines of each list, in one text: `a | b | c`. */
const lines = (...lists: string[][]) => lists.flat().join(' | ')

/** The lines of a call log that replace a track. */
const replaced = (log: string[]) => log.filter(line => line.startsWith('replace'))

/** A choice of the pre-join check, as one line. */
const choiceLine = (choice: PrejoinChoice) =>
  [
    `join ${choice.name}`,
    `camera ${choice.camera ? 'on' : 'off'} ${choice.cameraId ?? '-'} ${choice.video ? 'track' : 'no track'}`,
    `microphone ${choice.microphone ? 'on' : 'off'} ${choice.microphoneId ?? '-'} ${choice.audio ? 'track' : 'no track'}`,
    `quality ${choice.quality}`,
  ].join(', ')

/** The `start` and `stop` of the fake engine, as the test shows them next to the call. */
const engineLog = () => InlayHarness.at(ember(), testId('engine'))

/** The lines of the transcript of the meeting, as the test shows them next to the call. */
const spoken = () => InlayHarness.at(ember(), testId('spoken'))

/** The state of the transcriber of the user, which the call view gives to the host app. */
class TranscriberNow implements TranscriberState {
  @tracked hearing: string | undefined
  @tracked failed = false
}

/** The configuration of the host app, which the app can change in a call. */
class HostApp {
  @tracked transcription: TranscriptionConfig | TranscriptionConfig[] | undefined
  /** The meeting of the call. A real app gets it after the first render. */
  @tracked meeting: Meeting | undefined
  constructor(transcription: TranscriptionConfig | TranscriptionConfig[] | undefined) {
    this.transcription = transcription
  }
}

const logOf = (engine: FakeTranscriber | undefined) => (engine?.log ?? []).join(' ')

/** Waits until the call shows `names` as the people who speak: the view reads the levels at an interval. */
async function speaks(view: MeetingCallHarness, names: string[]) {
  const wanted = names.join(' | ')
  for (let tries = 0; tries < 60 && (await view.speaking()).join(' | ') !== wanted; tries++) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await view.speaking.should.deep.equal(names)
}

/** Waits until the call has the layout `layout`: the view measures its width after the render. */
async function laidOut(view: MeetingCallHarness, layout: string) {
  for (let tries = 0; tries < 60 && (await view.layout()) !== layout; tries++) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await view.layout.should.equal(layout)
}

/** Waits until `done` gives true: a browser answers a request for a device later. */
async function until(done: () => boolean | Promise<boolean>) {
  for (let tries = 0; tries < 60 && !(await done()); tries++) {
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  await settled()
}

/** The tracks that the browser gave, and their states as text. */
class Tracks {
  tracks: MediaStreamTrack[] = []
  @tracked states = ''
  keep(stream: MediaStream) {
    this.tracks.push(...stream.getTracks())
    return stream
  }
  read() {
    this.states = this.tracks.map(track => track.readyState).join(' ')
  }
}

/** The images of a host app, and an engine that writes each background in a log. */
const IMAGES: readonly BackgroundImage[] = [
  { id: 'office', label: 'Office', url: '/office.jpg' },
  { id: 'beach', label: 'Beach', url: '/beach.jpg' },
]
const nameOfBackground = (background: EffectBackground) =>
  typeof background === 'string' ? background : background.image

/** A store in memory that has `effect` as the background of the last visit. */
function storeWith(effect?: string) {
  let kept = JSON.stringify({ effect })
  return { getItem: () => kept, setItem: (_key: string, value: string) => void (kept = value) }
}

let n = 0
const newId = () => `id-${++n}`

/** The tile of the presenter, which a test changes. */
class PresenterState {
  @tracked presenter: string | undefined = 'ben'
}

module('Ember | <Inlay::MeetingPrejoin>', function (hooks) {
  setupRenderingTest(hooks)
  hooks.afterEach(() => stopFakeMedia())

  async function show(devices: FakeDevices, name = '') {
    const out = new Log()
    const join = (choice: PrejoinChoice) => out.add(choiceLine(choice))
    await render(
      <template>
        <MeetingPrejoin @devices={{devices}} @name={{name}} @onJoin={{join}} />
        <p data-test-log>{{lines devices.log out.lines}}</p>
      </template>,
    )
    return new MeetingPrejoinHarness(ember())
  }

  test('shows a preview of the camera and the devices, with a name for each', async function () {
    const devices = new FakeDevices()
    const check = await show(devices)
    await check.state.should.equal('ready')
    await check.cameras.should.deep.equal(['Front camera', 'Camera 2'])
    await check.microphones.should.deep.equal(['Built-in microphone', 'Headset'])
    await check.camera.should.equal('Front camera')
    await check.previewTrack.should.not.be.null()
    await check.previewMirrored.should.be.true()
    await log().text.should.contain('video default')
    await a11yAuditChecked()
  })

  test('asks for the chosen camera and microphone, and joins with them', async function () {
    const devices = new FakeDevices()
    const check = await show(devices, 'Ana Lima')
    await check.state.should.equal('ready')
    await check.chooseCamera('Camera 2')
    await check.camera.should.equal('Camera 2')
    await check.chooseMicrophone('Headset')
    await check.microphone.should.equal('Headset')
    await log().text.should.contain('video cam-usb')
    await log().text.should.contain('audio mic-headset')
    await check.toggleMicrophone()
    await check.microphoneMuted.should.be.true()
    await check.join()
    await log().text.should.contain(
      'join Ana Lima, camera on cam-usb track, microphone off mic-headset track',
    )
  })

  test('the person chooses a blur before the call: the preview has it, and the next visit too', async function () {
    const devices = new FakeDevices()
    const saved = new Map<string, string>()
    const store = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    }
    const say = (line: string) => (devices.log = [...devices.log, line])
    const effect: VideoEffect = {
      async start(_track, level) {
        say(`blur ${level}`)
        if (level === 'light') throw new Error('no model')
        return { track: fakeVideo(`blur ${level}`), stop: () => void say('blur stop') }
      },
    }
    const out = new Log()
    const join = (choice: PrejoinChoice) => out.add(choiceLine(choice))
    const shown = async () => {
      await render(
        <template>
          <MeetingPrejoin
            @devices={{devices}}
            @name="Ana Lima"
            @onJoin={{join}}
            @videoEffect={{effect}}
            @store={{store}}
          />
          <p data-test-log>{{lines devices.log out.lines}}</p>
        </template>,
      )
      return new MeetingPrejoinHarness(ember())
    }
    const check = await shown()
    await check.state.should.equal('ready')
    await check.backgrounds.should.deep.equal(['Off', 'Light', 'Strong'])
    await check.background.should.equal('Off')
    const plain = await check.previewTrack()
    await check.chooseBackground('Strong')
    await until(() => devices.log.includes('blur strong'))
    await check.background.should.equal('Strong')
    await check.previewTrack.should.not.equal(plain)
    await a11yAuditChecked()
    // The engine refuses: the preview has the plain camera, and the screen says so.
    await check.chooseBackground('Light')
    await until(() => devices.log.includes('blur light'))
    await check.backgroundNote.should.equal(
      'The blur did not start. Your camera continues without it.',
    )
    await check.previewTrack.should.equal(plain)
    // The choice keeps its level, so the user can choose Off.
    await check.background.should.equal('Light')
    // A press of the pressed level tries the blur again.
    await check.chooseBackground('Light')
    await until(() => devices.log.filter(line => line === 'blur light').length === 2)
    await log().text.should.match(/blur light \| .*blur light/)
    await check.chooseBackground('Strong')
    await until(() => devices.log.filter(line => line === 'blur strong').length === 2)
    await check.backgroundNote.should.be.null()
    // The next visit on this device starts with the choice.
    const next = await shown()
    await next.state.should.equal('ready')
    await until(() => devices.log.filter(line => line === 'blur strong').length === 3)
    await next.background.should.equal('Strong')
    // The call gets the plain camera: the call starts its own blur from the store.
    await next.join()
    await log().text.should.contain('blur stop')
    await log().text.should.contain('join Ana Lima, camera on')
  })

  test('the person chooses an image before the call: the preview and the next visit have it', async function () {
    const devices = new FakeDevices()
    const store = storeWith()
    const say = (line: string) => (devices.log = [...devices.log, line])
    const state = { refuse: false }
    const effect: VideoEffect = {
      async start(_track, background) {
        await Promise.resolve()
        say(`background ${nameOfBackground(background)}`)
        if (state.refuse) throw new Error('no image')
        return { track: fakeVideo('background'), stop: () => undefined }
      },
    }
    const join = () => undefined
    const shown = async () => {
      await render(
        <template>
          <MeetingPrejoin
            @devices={{devices}}
            @onJoin={{join}}
            @videoEffect={{effect}}
            @backgrounds={{IMAGES}}
            @store={{store}}
          />
        </template>,
      )
      return new MeetingPrejoinHarness(ember())
    }
    const check = await shown()
    await check.state.should.equal('ready')
    await check.backgrounds.should.deep.equal(['Off', 'Light', 'Strong', 'Office', 'Beach'])
    const plain = await check.previewTrack()
    await check.chooseBackground('Office')
    await until(() => devices.log.includes('background /office.jpg'))
    await check.background.should.equal('Office')
    await check.previewTrack.should.not.equal(plain)
    await a11yAuditChecked()
    state.refuse = true
    const next = await shown()
    await next.state.should.equal('ready')
    await until(() => devices.log.filter(line => line.endsWith('/office.jpg')).length === 2)
    await next.background.should.equal('Office')
    await next.backgroundNote.should.equal(
      'The background did not start. Your camera continues without it.',
    )
  })

  test('asks the camera for the chosen picture quality, and joins with it', async function () {
    const devices = new FakeDevices()
    const check = await show(devices, 'Ana Lima')
    await check.state.should.equal('ready')
    await check.quality.should.equal('720p')
    await log().text.should.contain('video default 720')
    await check.chooseQuality('1080p')
    await check.quality.should.equal('1080p')
    // A new camera gets the chosen size too.
    await check.chooseCamera('Camera 2')
    await log().text.should.contain('video cam-usb 1080')
    await check.join()
    await log().text.should.contain('quality 1080')
  })

  test('keeps the camera when the browser refuses the new one', async function () {
    const devices = new FakeDevices()
    const check = await show(devices)
    await check.state.should.equal('ready')
    devices.refuse = 'cam-usb'
    await check.chooseCamera('Camera 2')
    await check.camera.should.equal('Front camera')
    await check.previewTrack.should.not.be.null()
    await check.state.should.equal('ready')
  })

  test('stops the camera and the microphone when the browser gives no list of the devices', async function () {
    const devices = new FakeDevices()
    const given = new Tracks()
    const { getUserMedia } = devices
    devices.getUserMedia = async constraints => given.keep(await getUserMedia(constraints))
    devices.enumerateDevices = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
    const check = await show(devices)
    await check.state.should.equal('blocked')
    given.read()
    await render(
      <template>
        <p data-test-log>{{given.states}}</p>
      </template>,
    )
    await log().text.should.equal('ended ended')
  })

  test('two quick choices of a camera: the last one wins, and the other one stops', async function () {
    const devices = new FakeDevices()
    const given = new Tracks()
    const { getUserMedia } = devices
    let answerFirst = () => {}
    const first = new Promise<void>(resolve => (answerFirst = resolve))
    const check = await show(devices)
    await check.state.should.equal('ready')
    devices.getUserMedia = async constraints => {
      const stream = given.keep(await getUserMedia(constraints))
      // The browser answers the first choice after the second one.
      if (given.tracks.length === 1) await first
      return stream
    }
    await check.chooseCamera('Camera 2')
    await check.chooseCamera('Front camera')
    await until(() => given.tracks.length === 2)
    answerFirst()
    await until(() => given.tracks[0]?.readyState === 'ended')
    given.read()
    await check.camera.should.equal('Front camera')
    await render(
      <template>
        <p data-test-log>{{given.states}}</p>
      </template>,
    )
    await log().text.should.equal('ended live')
  })

  test('turns the camera off in the preview', async function () {
    const check = await show(new FakeDevices())
    await check.state.should.equal('ready')
    await check.toggleCamera()
    await check.cameraOff.should.be.true()
    await check.previewTrack.should.be.null()
    await check.text.should.contain('Your camera is off.')
    await a11yAuditChecked()
  })

  test('needs a name, and joins with Enter in the name field', async function () {
    const check = await show(new FakeDevices())
    await check.state.should.equal('ready')
    await check.join()
    await check.nameProblem.should.equal('Type your name.')
    await log().text.should.not.contain('join')
    await a11yAuditChecked()
    await check.fillName('Ben Okafor')
    await check.pressOnName('Enter')
    await check.nameProblem.should.be.null()
    await log().text.should.contain('join Ben Okafor')
  })

  test('with no camera, a click on the place of the preview asks the browser again', async function () {
    const devices = new FakeDevices()
    devices.blocked = true
    const check = await show(devices)
    await check.state.should.equal('blocked')
    devices.blocked = false
    await check.askAgain()
    await check.state.should.equal('ready')
    await check.previewTrack.should.not.equal(null)
  })

  test('says when the browser gives no devices, and joins without them', async function () {
    const devices = new FakeDevices()
    devices.blocked = true
    const check = await show(devices, 'Chi Nguyen')
    await check.state.should.equal('blocked')
    await check.message.should.equal(
      'The browser gives no camera or microphone. You can join without them.',
    )
    await a11yAuditChecked()
    await check.join()
    await log().text.should.contain(
      'join Chi Nguyen, camera off - no track, microphone off - no track',
    )
  })

  test('shows the texts of the host (DEC-9)', async function () {
    const devices = new FakeDevices()
    const texts: Partial<MeetingTexts> = { join: 'Entrer', yourName: 'Votre nom' }
    const join = () => undefined
    await render(
      <template>
        <MeetingPrejoin @devices={{devices}} @texts={{texts}} @onJoin={{join}} />
      </template>,
    )
    const check = new MeetingPrejoinHarness(ember())
    await check.state.should.equal('ready')
    await check.text.should.contain('Entrer')
    await check.text.should.contain('Votre nom')
    await check.text.should.not.contain('Join now')
  })
})

module('Ember | <Inlay::MeetingCall>', function (hooks) {
  setupRenderingTest(hooks)
  hooks.afterEach(() => stopFakeMedia())

  async function show(
    call: FakeCall,
    options: {
      meeting?: Meeting
      share?: boolean
      transcription?: TranscriptionConfig | TranscriptionConfig[]
      engine?: FakeTranscriber
      /** The call shows before the app has the meeting. */
      lateMeeting?: boolean
      effect?: VideoEffect
      backgrounds?: readonly BackgroundImage[]
      store?: Pick<Storage, 'getItem' | 'setItem'>
      userOf?: (peer: string) => string | undefined
    } = {},
  ) {
    const devices = new FakeDevices()
    const out = new Log()
    const left = () => out.add('left')
    const { meeting, engine, effect, backgrounds, store, userOf } = options
    const host = new HostApp(options.transcription)
    if (!options.lateMeeting) host.meeting = meeting
    const said = new Log()
    const line = ({ user, name, text }: { user: string; name: string; text: string }) =>
      text.length > 40 ? `${user} ${text.length}` : `${user} ${name}: ${text}`
    meeting?.onChange(() => (said.lines = meeting.transcript().map(line)))
    const shareDevices = options.share === false ? undefined : devices
    const states = new Log()
    const state = (now: TranscriberState) =>
      states.add(`${now.hearing ?? '-'}${now.failed ? ' failed' : ''}`)
    await render(
      <template>
        <MeetingCall
          @call={{call}}
          @name="Ana Lima"
          @nameOf={{nameOf}}
          @devices={{shareDevices}}
          @meeting={{host.meeting}}
          @user="ana"
          @onLeave={{left}}
          @transcription={{host.transcription}}
          @onTranscriber={{state}}
          @now={{now}}
          @newId={{newId}}
          @videoEffect={{effect}}
          @backgrounds={{backgrounds}}
          @store={{store}}
          @userOf={{userOf}}
        />
        <p data-test-log>{{lines call.log out.lines}}</p>
        <p data-test-engine>{{logOf engine}}</p>
        <p data-test-spoken>{{lines said.lines}}</p>
        <p data-test-states>{{lines states.lines}}</p>
      </template>,
    )
    return { view: new MeetingCallHarness(ember()), devices, host }
  }

  /** A call of Ana with Ben and Chi, with a camera and a microphone. */
  function threePeople() {
    const call = new FakeCall()
    call.publish('video', fakeVideo('Ana'))
    call.publish('audio', fakeAudio())
    call.join()
    call.addPeer('ben')
    call.addPeer('chi', { camera: false })
    call.log = []
    return call
  }

  test('shows a tile for each person in a grid, and plays the audio of each other person', async function () {
    const { view } = await show(threePeople())
    await view.state.should.equal('connected')
    await view.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor', 'Chi Nguyen'])
    await view.tileMedia.should.deep.equal([
      'Ana Lima (you): video',
      'Ben Okafor: video',
      'Chi Nguyen: initials',
    ])
    await view.mirrored.should.deep.equal(['Ana Lima (you)'])
    await view.audio.should.deep.equal(['ben', 'chi'])
    await view.speaker.should.be.null()
    await view.controls.should.deep.equal([
      'Mute microphone',
      'Turn off camera',
      'Share screen',
      'Speaker view',
      'More',
      'Leave',
    ])
    await view.controlIcons.should.equal(6)
    await a11yAuditChecked()
  })

  test('the grid has more columns when the call has more people', async function () {
    const call = new FakeCall()
    call.join()
    await render(
      <template><MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} /></template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.columns.should.equal(1)
    call.addPeer('ben')
    await settled()
    await view.columns.should.equal(2)
    call.addPeer('chi')
    call.addPeer('dan')
    await settled()
    await view.columns.should.equal(2)
    call.addPeer('eve')
    await settled()
    await view.columns.should.equal(3)
  })

  test('a host puts marks on the tile of a person', async function () {
    const call = new FakeCall()
    call.join()
    call.addPeer('ben')
    const marks = (id: string) =>
      id === 'ben' ? [{ symbol: '✋', label: 'Hand raised' }] : undefined
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @marksOf={{marks}} />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.marks.should.deep.equal(['Hand raised'])
    await a11yAuditChecked()
  })

  test('the name label has its own colours, and shows a host and a muted microphone', async function () {
    const call = threePeople()
    const meeting = memoryMeeting()
    const { view } = await show(call, { meeting })
    // The label does not take the background of the page: a page can make that one transparent.
    await view.captionColours.should.deep.equal({
      background: 'var(--inlay-meeting-caption-background, rgb(17 22 28 / 0.8))',
      color: 'var(--inlay-meeting-caption-foreground, #ffffff)',
    })
    await view.hosts.should.deep.equal(['Ana Lima (you)'])
    await view.muted.should.deep.equal([])
    await view.toggleMicrophone()
    await view.muted.should.deep.equal(['Ana Lima (you)'])
    await view.captions.should.deep.equal([
      'Ana Lima (you) · host · muted',
      'Ben Okafor',
      'Chi Nguyen',
    ])
    await a11yAuditChecked()
  })

  test('shows who speaks, from the level of each microphone', async function () {
    const call = threePeople()
    const levels = new Map<unknown, number>()
    const meterOf = (track: unknown) => ({
      read: () => levels.get(track) ?? 0,
      stop: () => undefined,
    })
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @meterOf={{meterOf}} />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.speaking.should.deep.equal([])
    const ben = call.remoteTracks.find(entry => entry.peer === 'ben' && entry.kind === 'audio')
    levels.set(ben?.track, 0.6)
    await speaks(view, ['Ben Okafor'])
    levels.set(call.local('audio'), 0.6)
    await speaks(view, ['Ana Lima (you)', 'Ben Okafor'])
    // A muted microphone gives no speech.
    call.mute('audio', true)
    levels.clear()
    await speaks(view, [])
    await a11yAuditChecked()
  })

  test('shows a person whose link reconnects, and a poor connection', async function () {
    const call = threePeople()
    const qualityOf = (id: string) => (id === 'chi' ? ('poor' as const) : undefined)
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @qualityOf={{qualityOf}} />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.reconnecting.should.deep.equal([])
    await view.poor.should.deep.equal(['Chi Nguyen'])
    call.setLink('ben', 'disconnected')
    await settled()
    await view.reconnecting.should.deep.equal(['Ben Okafor'])
    call.setLink('ben', 'connected')
    await settled()
    await view.reconnecting.should.deep.equal([])
    await a11yAuditChecked()
  })

  test('the user hides the own tile, and a note brings it back', async function () {
    const call = threePeople()
    const { view } = await show(call)
    await view.openTileMenu('Ana Lima (you)')
    await view.menuItems.should.deep.equal(['Pin for me', 'Hide self view'])
    await view.chooseMenuItem('Hide self view')
    // The other tiles take the space. Other people continue to see the user.
    await view.tiles.should.deep.equal(['Ben Okafor', 'Chi Nguyen'])
    await view.selfHidden.should.equal('Your view is hidden')
    await log().text.should.equal('')
    await a11yAuditChecked()
    await view.showSelf()
    await view.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor', 'Chi Nguyen'])
    await view.selfHidden.should.be.null()
  })

  test('the More menu hides the own tile and shows it again', async function () {
    const { view } = await show(threePeople())
    await view.openMore()
    await view.menuItems.should.contain('Hide self view')
    await view.chooseMenuItem('Hide self view')
    await view.tiles.should.deep.equal(['Ben Okafor', 'Chi Nguyen'])
    await view.openMore()
    await view.chooseMenuItem('Hide self view')
    await view.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor', 'Chi Nguyen'])
  })

  /**
   * The full screen and the picture-in-picture of the browser, as a fake: a test click is not a
   * real gesture, so the browser refuses the real ones. `end()` is the browser that ends the stage.
   */
  function fakeStage(call?: FakeCall) {
    // The log of the call shows what the test asked the browser.
    const log = { push: (line: string) => call && (call.log = [...call.log, line]) }
    const state = {
      refuse: false,
      full: null as Element | null,
      floating: null as HTMLVideoElement | null,
    }
    const enterFull = Element.prototype.requestFullscreen
    const float = HTMLVideoElement.prototype.requestPictureInPicture
    Element.prototype.requestFullscreen = function (this: Element) {
      log.push('full')
      if (state.refuse) return Promise.reject(new Error('refused'))
      state.full = this
      return Promise.resolve()
    }
    HTMLVideoElement.prototype.requestPictureInPicture = function (this: HTMLVideoElement) {
      log.push('floating')
      state.floating = this
      return Promise.resolve({} as PictureInPictureWindow)
    }
    // The browser sends the event to the element that had the screen.
    const endFull = () => {
      const element = state.full
      state.full = null
      element?.dispatchEvent(new Event('fullscreenchange', { bubbles: true }))
    }
    const fake = (name: string, get: () => unknown) =>
      Object.defineProperty(document, name, { configurable: true, get })
    fake('fullscreenElement', () => state.full)
    fake('pictureInPictureEnabled', () => true)
    fake('pictureInPictureElement', () => state.floating)
    fake('exitFullscreen', () => () => {
      log.push('exit full')
      endFull()
      return Promise.resolve()
    })
    fake('exitPictureInPicture', () => () => {
      log.push('exit floating')
      const video = state.floating
      state.floating = null
      video?.dispatchEvent(new Event('leavepictureinpicture', { bubbles: true }))
      return Promise.resolve()
    })
    return {
      state,
      /** The browser ends the stage: the user pressed Escape, or closed the floating window. */
      end() {
        endFull()
        const video = state.floating
        state.floating = null
        video?.dispatchEvent(new Event('leavepictureinpicture', { bubbles: true }))
      },
      remove() {
        Element.prototype.requestFullscreen = enterFull
        HTMLVideoElement.prototype.requestPictureInPicture = float
        for (const name of [
          'fullscreenElement',
          'pictureInPictureEnabled',
          'pictureInPictureElement',
          'exitFullscreen',
          'exitPictureInPicture',
        ]) {
          Reflect.deleteProperty(document, name)
        }
      },
    }
  }

  test('captions show the last line of the transcript on the video, while the transcript is on', async function () {
    const browser = fakeStage()
    try {
      const meeting = memoryMeeting()
      const { view } = await show(threePeople(), { meeting })
      await view.openMore()
      await view.menuItems.should.deep.equal([
        'Captions',
        'Hide self view',
        'Full screen',
        'Picture-in-picture',
      ])
      // Captions need the transcript of the meeting.
      await view.disabledMenuItems.should.deep.equal(['Captions'])
      await view.closeMenu()
      meeting.setTranscribing('ana', true)
      await settled()
      await view.openMore()
      await view.disabledMenuItems.should.deep.equal([])
      await view.chooseMenuItem('Captions')
      await view.caption.should.be.null()
      // An old line is not a caption.
      meeting.addLine({ id: 'l0', user: 'ben', name: 'Ben Okafor', text: 'Before', at: NOW - 9000 })
      await settled()
      await view.caption.should.be.null()
      meeting.addLine({
        id: 'l1',
        user: 'ben',
        name: 'Ben Okafor',
        text: 'We start with the agenda.',
        at: NOW,
      })
      await settled()
      await view.caption.should.equal('Ben Okafor We start with the agenda.')
      await a11yAuditChecked()
      meeting.setTranscribing('ana', false)
      await settled()
      await view.caption.should.be.null()
    } finally {
      browser.remove()
    }
  })

  test('full screen: the call fills the screen until the user or the browser ends it', async function () {
    const call = threePeople()
    const browser = fakeStage(call)
    try {
      const { view } = await show(call)
      await view.stage.should.equal('window')
      await view.openMore()
      await view.chooseMenuItem('Full screen')
      await view.stage.should.equal('full')
      // The user presses Escape: the browser ends the full screen.
      browser.end()
      await until(async () => (await view.stage()) === 'window')
      await view.stage.should.equal('window')
      await view.openMore()
      await view.chooseMenuItem('Full screen')
      await view.openMore()
      await view.chooseMenuItem('Full screen')
      await view.stage.should.equal('window')
      await log().text.should.contain('full | full | exit full')
      // The browser refuses: the call stays in the window.
      browser.state.refuse = true
      await view.openMore()
      await view.chooseMenuItem('Full screen')
      await until(async () => (await view.stage()) === 'window')
      await view.stage.should.equal('window')
    } finally {
      browser.remove()
    }
  })

  test('picture-in-picture: the large tile floats until the user closes the window', async function () {
    const call = threePeople()
    const browser = fakeStage(call)
    try {
      const { view } = await show(call)
      await view.openMore()
      await view.chooseMenuItem('Picture-in-picture')
      await view.stage.should.equal('floating')
      browser.end()
      await until(async () => (await view.stage()) === 'window')
      await view.stage.should.equal('window')
      await log().text.should.contain('floating')
      await log().text.should.not.contain('exit floating')
    } finally {
      browser.remove()
    }
  })

  test('a host asks an other person to mute from the tile menu', async function () {
    const call = threePeople()
    const meeting = memoryMeeting()
    meeting.onChange(() => {
      const asked = meeting.requestsFor('ben').map(request => `${request.type} ${request.target}`)
      if (asked.length > 0) call.log = [...call.log, ...asked]
    })
    const { view } = await show(call, { meeting })
    await view.chooseTileAction('Ben Okafor', 'Ask to mute')
    await log().text.should.contain('mute ben')
    // The own tile has no request, and a person who is not a host has none.
    await view.openTileMenu('Ana Lima (you)')
    await view.menuItems.should.not.contain('Ask to mute')
    await view.closeMenu()
    meeting.setRole('ana', 'ben', 'host')
    meeting.setRole('ben', 'ana', null)
    await settled()
    // One action has no menu: the button is the action.
    await view.tileActions.should.deep.equal([
      'Ana Lima (you): Pin for me',
      'Ana Lima (you): Options for Ana Lima (you)',
      'Ben Okafor: Pin for me',
      'Chi Nguyen: Pin for me',
    ])
  })

  test('the user pins a tile: it is the large tile until the user removes the pin', async function () {
    const call = threePeople()
    const { view } = await show(call)
    await view.speaker.should.be.null()
    await view.chooseTileAction('Chi Nguyen', 'Pin for me')
    await view.speaker.should.equal('Chi Nguyen')
    await view.pinned.should.deep.equal(['Chi Nguyen'])
    await view.tiles.should.deep.equal(['Chi Nguyen', 'Ana Lima (you)', 'Ben Okafor'])
    await a11yAuditChecked()
    await view.chooseTileAction('Chi Nguyen', 'Unpin')
    await view.speaker.should.be.null()
    await view.pinned.should.deep.equal([])
  })

  test('each tile has the actions of its person, and an action that is on has a mark', async function () {
    const call = threePeople()
    const { effect } = fakeEffect(call)
    const { view } = await show(call, { meeting: memoryMeeting(), effect })
    const own = 'Ana Lima (you)'
    // Ana is a host: she can ask the other people to mute.
    await view.tileActions.should.deep.equal([
      `${own}: Background`,
      `${own}: Pin for me`,
      `${own}: Options for ${own}`,
      'Ben Okafor: Ask to mute',
      'Ben Okafor: Pin for me',
      'Ben Okafor: Options for Ben Okafor',
      'Chi Nguyen: Ask to mute',
      'Chi Nguyen: Pin for me',
      'Chi Nguyen: Options for Chi Nguyen',
    ])
    await view.chooseTileAction(own, 'Background')
    await view.backgrounds.should.deep.equal(['Off', 'Light blur', 'Strong blur'])
    await view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    await view.chooseTileAction(own, 'Pin for me')
    await view.tileActionsOn.should.deep.equal([`${own}: Background`, `${own}: Unpin`])
    await view.openTileMenu(own)
    await view.backgroundShown.should.equal('Light blur')
    await view.closeMenu()
    await a11yAuditChecked()
  })

  test('with @userOf, a mute request and a host mark use the id of the user, not of the peer', async function () {
    const meeting = memoryMeeting()
    meeting.setRole('ana', 'user-ben', 'host')
    const call = threePeople()
    meeting.onChange(() => {
      const asked = meeting.requestsFor('user-ben').map(({ type, target }) => `${type} ${target}`)
      if (asked.length > 0) call.log = [...call.log, ...asked]
    })
    const userOf = (peer: string) => (peer === 'chi' ? undefined : `user-${peer}`)
    const { view } = await show(call, { meeting, userOf })
    await view.hosts.should.deep.equal(['Ana Lima (you)', 'Ben Okafor'])
    await view.chooseTileAction('Ben Okafor', 'Ask to mute')
    await log().text.should.contain('mute user-ben')
    // The app does not know the user of Chi yet, so there is nobody to ask.
    await view.tileActions.should.not.contain('Chi Nguyen: Ask to mute')
  })

  test('a shared screen has only the pin', async function () {
    const call = threePeople()
    const { view } = await show(call, { meeting: memoryMeeting() })
    await view.toggleShare()
    const screen = 'Ana Lima (you) shares the screen'
    await until(async () => (await view.tiles()).includes(screen))
    await view.tileActions.should.contain(`${screen}: Pin for me`)
    await view.tileActions.should.not.contain(`${screen}: Options for ${screen}`)
  })

  test('the pin ends when the pinned person leaves', async function () {
    const call = threePeople()
    const { view } = await show(call)
    await view.chooseTileAction('Ben Okafor', 'Pin for me')
    await view.speaker.should.equal('Ben Okafor')
    call.removePeer('ben')
    await settled()
    await view.speaker.should.be.null()
    await view.tiles.should.deep.equal(['Ana Lima (you)', 'Chi Nguyen'])
  })

  test('the large tile of the speaker view is the other person who spoke last', async function () {
    const call = threePeople()
    const levels = new Map<unknown, number>()
    const meterOf = (track: unknown) => ({
      read: () => levels.get(track) ?? 0,
      stop: () => undefined,
    })
    await render(
      <template>
        <MeetingCall
          @call={{call}}
          @name="Ana Lima"
          @nameOf={{nameOf}}
          @meterOf={{meterOf}}
          @layout="speaker"
        />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.speaker.should.equal('Ben Okafor')
    const chi = call.remoteTracks.find(entry => entry.peer === 'chi' && entry.kind === 'audio')
    levels.set(chi?.track, 0.6)
    await speaks(view, ['Chi Nguyen'])
    await view.speaker.should.equal('Chi Nguyen')
  })

  test('an open menu of the large tile closes when a different person speaks', async function () {
    const call = threePeople()
    const meeting = memoryMeeting()
    const levels = new Map<unknown, number>()
    const meterOf = (track: unknown) => ({
      read: () => levels.get(track) ?? 0,
      stop: () => undefined,
    })
    await render(
      <template>
        <div style="width: 340px">
          <MeetingCall
            @call={{call}}
            @name="Ana Lima"
            @nameOf={{nameOf}}
            @meeting={{meeting}}
            @user="ana"
            @meterOf={{meterOf}}
            @layout="speaker"
          />
        </div>
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.openTileMenu('Ben Okafor')
    await view.menuItems.should.deep.equal(['Ask to mute', 'Pin for me'])
    const chi = call.remoteTracks.find(entry => entry.peer === 'chi' && entry.kind === 'audio')
    levels.set(chi?.track, 0.6)
    await speaks(view, ['Chi Nguyen'])
    await view.speaker.should.equal('Chi Nguyen')
    await view.menuItems.should.deep.equal([])
  })

  test('the tile of the person who presents has the mark "Presenting"', async function () {
    const call = new FakeCall()
    call.join()
    call.addPeer('ben')
    const state = new PresenterState()
    await render(
      <template>
        <MeetingCall
          @call={{call}}
          @name="Ana Lima"
          @nameOf={{nameOf}}
          @presenter={{state.presenter}}
        />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.presenting.should.deep.equal(['Ben Okafor'])
    await view.presentingMark.should.equal('Presenting')
    await a11yAuditChecked()
    state.presenter = 'local'
    await settled()
    await view.presenting.should.deep.equal(['Ana Lima (you)'])
    state.presenter = undefined
    await settled()
    await view.presenting.should.deep.equal([])
    await view.presentingMark.should.be.null()
  })

  test('a narrow view shows one large tile and a strip of small tiles', async function () {
    const call = threePeople()
    class Box {
      @tracked width = 800
    }
    const box = new Box()
    const style = (width: number) => `width: ${width}px`
    await render(
      <template>
        <div style={{style box.width}}>
          <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} />
        </div>
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await laidOut(view, 'grid')
    await view.speaker.should.be.null()
    box.width = 400
    await settled()
    await laidOut(view, 'speaker')
    await view.speaker.should.equal('Ben Okafor')
    box.width = 800
    await settled()
    await laidOut(view, 'grid')
  })

  /** A blur engine as a fake. It writes what the view asks into the log of the call. */
  function fakeEffect(call: FakeCall) {
    const say = (line: string) => (call.log = [...call.log, line])
    const held: (() => void)[] = []
    const state = {
      refuse: false,
      hold: false,
      /** Lets each start that waits go on. */
      release: () => held.splice(0).forEach(go => go()),
      /** The camera tracks that the engine got, in order. */
      inputs: [] as CallMediaTrack[],
    }
    const effect: VideoEffect = {
      async start(track, level) {
        say(`blur ${nameOfBackground(level)}`)
        state.inputs.push(track)
        if (state.hold) await new Promise<void>(resolve => held.push(resolve))
        if (state.refuse) throw new Error('no model')
        return {
          track: fakeVideo(`Ana ${nameOfBackground(level)}`),
          stop: () => void say('blur stop'),
        }
      },
    }
    return { effect, state }
  }

  test('the user blurs the background: the call gets the picture with the blur', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.backgrounds.should.deep.equal(['Off', 'Light blur', 'Strong blur'])
    await view.background.should.equal('Off')
    // The plain camera shows until the engine is ready.
    state.hold = true
    await view.chooseBackground('Light blur')
    await view.captions.should.contain('Ana Lima (you) · The blur starts…')
    await log().text.should.equal('blur light')
    state.release()
    await until(() => call.log.length === 2)
    await log().text.should.equal('blur light | replace video')
    await view.captions.should.contain('Ana Lima (you)')
    await a11yAuditChecked()
    await view.openMore()
    await view.background.should.equal('Light blur')
    state.hold = false
    await view.chooseBackground('Strong blur')
    // The run of the light blur stops when the call has the strong one.
    await until(() => call.log.length === 5)
    await view.openMore()
    await view.background.should.equal('Strong blur')
    // Off: the call gets the plain camera again.
    await view.chooseBackground('Off')
    await log().text.should.equal(
      'blur light | replace video | blur strong | replace video | blur stop | blur stop | replace video',
    )
    await view.openMore()
    await view.background.should.equal('Off')
  })

  test('the user chooses an image of the host app as the background, and the next call has it', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const store = storeWith()
    const { view } = await show(call, { effect, store, backgrounds: IMAGES })
    await view.openMore()
    await view.backgrounds.should.deep.equal([
      'Off',
      'Light blur',
      'Strong blur',
      'Office',
      'Beach',
    ])
    await view.background.should.equal('Off')
    state.hold = true
    await view.chooseBackground('Beach')
    await view.captions.should.contain('Ana Lima (you) · The background starts…')
    state.release()
    await until(() => call.log.length === 2)
    await log().text.should.equal('blur /beach.jpg | replace video')
    await a11yAuditChecked()
    await view.openMore()
    await view.background.should.equal('Beach')
    state.hold = false
    await view.chooseBackground('Office')
    await until(() => call.log.length === 5)
    await log().text.should.contain('blur /office.jpg | replace video | blur stop')

    const next = threePeople()
    const again = await show(next, { effect: fakeEffect(next).effect, store, backgrounds: IMAGES })
    await until(() => next.log.includes('blur /office.jpg'))
    await again.view.openMore()
    await again.view.background.should.equal('Office')
  })

  test('a new camera gets the image that is on before the call gets its picture', async function () {
    const call = threePeople()
    const { effect } = fakeEffect(call)
    const { view } = await show(call, { effect, backgrounds: IMAGES })
    await view.openMore()
    await view.chooseBackground('Office')
    await until(() => call.log.length === 2)
    call.log = []
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 3)
    await log().text.should.equal('blur /office.jpg | replace video | blur stop')
  })

  test('an image that the host app does not have now is the strong blur, never the room', async function () {
    const call = threePeople()
    const { effect } = fakeEffect(call)
    const { view } = await show(call, {
      effect,
      store: storeWith('image:garden'),
      backgrounds: IMAGES,
    })
    await until(() => call.log.includes('blur strong'))
    await view.openMore()
    await view.background.should.equal('Strong blur')
  })

  test('says so when the image did not start: the camera continues', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    state.refuse = true
    const { view } = await show(call, { effect, backgrounds: IMAGES })
    await view.openMore()
    await view.chooseBackground('Office')
    await until(async () => (await view.message()) !== null)
    await view.message.should.equal(
      'The background did not start. Your camera continues without it.',
    )
  })

  test('the user turns the blur off while it loads: the late picture never goes to the call', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    state.hold = true
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Light blur')
    await view.openMore()
    await view.chooseBackground('Off')
    await view.openMore()
    await view.background.should.equal('Off')
    await view.closeMenu()
    state.release()
    await until(() => call.log.length === 2)
    await log().text.should.equal('blur light | blur stop')
  })

  test('a camera change while the blur loads: the blur goes to the new camera', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    state.hold = true
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Strong blur')
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 3)
    state.release()
    // The run of the old camera stops. The run of the new camera goes to the call.
    await until(() => call.log.length === 5)
    await log().text.should.equal(
      'blur strong | replace video | blur strong | blur stop | replace video',
    )
    await view.openMore()
    await view.background.should.equal('Strong blur')
  })

  test('the view goes away while a new camera gets its blur: no picture goes to the call after it', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    state.hold = true
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 3)
    await clearRender()
    state.release()
    await until(() => call.log.length === 6)
    await render(
      <template>
        <p data-test-log>{{lines call.log}}</p>
      </template>,
    )
    // The view gave the plain camera back, then the late run of the new camera stopped.
    await log().text.should.equal(
      'blur light | replace video | blur light | blur stop | replace video | blur stop',
    )
  })

  test('a new camera gets the blur that is on before the call gets its picture', async function () {
    const call = threePeople()
    const { effect } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openDevices('camera')
    await view.backgrounds.should.deep.equal(['Off', 'Light blur', 'Strong blur'])
    await view.chooseBackground('Strong blur')
    await until(() => call.log.length === 2)
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 5)
    await log().text.should.contain(
      'blur strong | replace video | blur strong | replace video | blur stop',
    )
    await view.openTileMenu('Ana Lima (you)')
    await view.background.should.equal('Strong blur')
  })

  test('says so when the blur did not start: the camera continues, and the user tries again', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    state.refuse = true
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Strong blur')
    await until(() => call.log.length === 1)
    await view.message.should.equal('The blur did not start. Your camera continues without it.')
    await log().text.should.equal('blur strong')
    await a11yAuditChecked()
    state.refuse = false
    await view.retryBackground()
    await until(() => call.log.length === 3)
    await log().text.should.equal('blur strong | blur strong | replace video')
    await view.message.should.be.null()
  })

  test('the blur of the last call starts with the next call, and no engine means no choice', async function () {
    const call = threePeople()
    const saved = new Map<string, string>()
    const store = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    }
    const { effect } = fakeEffect(call)
    const first = await show(call, { effect, store })
    await first.view.openMore()
    await first.view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    // The view goes away: the call gets the plain camera again.
    await clearRender()
    const second = await show(call, { effect, store })
    await until(() => call.log.length === 6)
    await log().text.should.equal(
      'blur light | replace video | blur stop | replace video | blur light | replace video',
    )
    await second.view.openMore()
    await second.view.background.should.equal('Light blur')
    const plain = await show(threePeople())
    await plain.view.openMore()
    await plain.view.backgrounds.should.deep.equal([])
  })

  /** Checks that `track` is on or off: the page shows it for a moment, and the harness reads it. */
  async function trackIs(call: FakeCall, track: CallMediaTrack | undefined, want: 'on' | 'off') {
    const before = call.log
    call.log = [...before, `track ${track?.enabled ? 'on' : 'off'}`]
    await log().text.should.match(new RegExp(`track ${want}$`))
    call.log = before
    await settled()
  }

  /** A store with the blur `level` of the last call. */
  function keptBlur(level: 'light' | 'strong') {
    const saved = new Map([['inlay:meeting:view', JSON.stringify({ effect: level })]])
    return {
      saved,
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    }
  }

  test('a kept blur: the engine reads the camera on, and the call sends no picture until the blur is on', async function () {
    const call = threePeople()
    const camera = call.local('video')
    const { effect, state } = fakeEffect(call)
    state.hold = true
    const { view } = await show(call, { effect, store: keptBlur('light') })
    await until(() => call.log.length === 1)
    // While the engine starts, the plain camera sends nothing.
    await trackIs(call, camera, 'off')
    // The user turns the camera off and on while the blur loads: the camera still sends nothing.
    await view.toggleCamera()
    await view.cameraOff.should.be.true()
    await view.toggleCamera()
    await view.cameraOff.should.be.false()
    await trackIs(call, camera, 'off')
    state.release()
    await until(() => call.log.length === 2)
    await log().text.should.equal('blur light | replace video')
    // The engine reads a camera that is on, so its picture is not black.
    await trackIs(call, state.inputs[0], 'on')
    await trackIs(call, call.local('video'), 'on')
  })

  test('camera off with the blur on turns off the camera too, also a new camera', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    await view.toggleCamera()
    await trackIs(call, state.inputs[0], 'off')
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 6)
    await log().text.should.equal(
      'blur light | replace video | mute video | blur light | replace video | blur stop',
    )
    await view.cameraOff.should.be.true()
    await trackIs(call, state.inputs[1], 'off')
  })

  test('the user turns the blur off while a new camera gets it: the call gets the plain new camera', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    state.hold = true
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 3)
    await view.openMore()
    await view.chooseBackground('Off')
    await until(() => call.log.length === 5)
    state.release()
    // The late run of the new camera stops, and the call gets the new camera with no blur.
    await until(() => call.log.length === 7)
    await log().text.should.equal(
      'blur light | replace video | blur light | blur stop | replace video | blur stop | replace video',
    )
    await view.openMore()
    await view.background.should.equal('Off')
  })

  test('the user changes the level while a new camera gets the blur: the call sends no picture until it is on', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const { view } = await show(call, { effect })
    await view.openMore()
    await view.chooseBackground('Light blur')
    await until(() => call.log.length === 2)
    state.hold = true
    await view.openDevices('camera')
    await view.chooseDevice('Camera 2')
    await until(() => call.log.length === 3)
    await view.openMore()
    await view.chooseBackground('Strong blur')
    await until(() => call.log.length === 4)
    state.release()
    // The light run of the new camera is old. The strong blur comes on the old camera first, then
    // the new camera starts it again.
    await until(() => call.log.length === 10)
    await log().text.should.equal(
      'blur light | replace video | blur light | blur strong | blur stop | replace video | blur stop | blur stop | replace video | blur strong',
    )
    await trackIs(call, call.local('video'), 'off')
    state.release()
    await until(() => call.log.length === 11)
    await log().text.should.match(/blur strong \| replace video$/)
    await trackIs(call, call.local('video'), 'on')
    await view.openMore()
    await view.background.should.equal('Strong blur')
  })

  test('a blur that did not start shows its level, so the user can choose Off', async function () {
    const call = threePeople()
    const { effect, state } = fakeEffect(call)
    const store = keptBlur('light')
    state.refuse = true
    const { view } = await show(call, { effect, store })
    await until(() => call.log.length === 1)
    await view.openMore()
    await view.background.should.equal('Light blur')
    await view.chooseBackground('Off')
    await view.openMore()
    await view.background.should.equal('Off')
    // The store has the plain camera for the next call.
    call.log = [...call.log, store.saved.get('inlay:meeting:view') ?? '']
    await log().text.should.contain('"selfHidden":false}')
    await log().text.should.not.contain('light"')
  })

  test('the choice to hide the own tile stays in the store of the host app', async function () {
    const call = threePeople()
    const saved = new Map<string, string>()
    const store = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    }
    const shown = async () => {
      await render(
        <template>
          <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @store={{store}} />
        </template>,
      )
      return new MeetingCallHarness(ember())
    }
    const first = await shown()
    await first.openMore()
    await first.chooseMenuItem('Hide self view')
    await first.tiles.should.deep.equal(['Ben Okafor', 'Chi Nguyen'])
    // The next call on this device starts with the own tile hidden.
    const second = await shown()
    await second.tiles.should.deep.equal(['Ben Okafor', 'Chi Nguyen'])
    await second.showSelf()
    const third = await shown()
    await third.tiles.should.deep.equal(['Ana Lima (you)', 'Ben Okafor', 'Chi Nguyen'])
  })

  test('the user changes the microphone and the camera in the call', async function () {
    const call = threePeople()
    const devices = new FakeDevices()
    const changed = new Log()
    const onDevice = (kind: string, _track: unknown, id: string) => changed.add(`${kind} ${id}`)
    await render(
      <template>
        <MeetingCall
          @call={{call}}
          @name="Ana Lima"
          @nameOf={{nameOf}}
          @devices={{devices}}
          @onDevice={{onDevice}}
        />
        <p data-test-log>{{lines (replaced call.log) devices.log changed.lines}}</p>
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.toggleMicrophone()
    await view.openDevices('microphone')
    await view.deviceNames.should.deep.equal(['Built-in microphone', 'Headset', 'Speakers'])
    await view.selectedDevices.should.deep.equal(['Built-in microphone', 'Speakers'])
    await view.chooseDevice('Headset')
    await until(() => changed.lines.length === 1)
    await log().text.should.equal('replace audio | audio mic-headset | audio mic-headset')
    // The new microphone is muted, as the one before it.
    await view.microphoneMuted.should.be.true()
    await view.muted.should.deep.equal(['Ana Lima (you)'])
    await view.openDevices('microphone')
    await view.selectedDevices.should.deep.equal(['Headset', 'Speakers'])
    await view.closeMenu()

    await view.openDevices('camera')
    await view.deviceNames.should.deep.equal(['Front camera', 'Camera 2'])
    await view.chooseDevice('Camera 2')
    await until(() => changed.lines.length === 2)
    await log().text.should.equal(
      'replace audio | replace video | audio mic-headset | video cam-usb | audio mic-headset | video cam-usb',
    )
    await view.message.should.be.null()
    await a11yAuditChecked()
  })

  test('says so when the browser refuses a device, and keeps the device before it', async function () {
    const call = threePeople()
    const devices = new FakeDevices()
    devices.refuse = 'mic-headset'
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @devices={{devices}} />
        <p data-test-log>{{lines (replaced call.log)}}</p>
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.openDevices('microphone')
    await view.chooseDevice('Headset')
    await until(async () => (await view.message()) !== null)
    await view.message.should.equal('The device did not change.')
    await log().text.should.equal('')
    await a11yAuditChecked()
    await view.openDevices('microphone')
    await view.selectedDevices.should.deep.equal(['Built-in microphone', 'Speakers'])
  })

  test('the call has no device menus without the devices of the browser', async function () {
    const { view } = await show(threePeople(), { share: false })
    await view.hasDeviceMenus.should.be.false()
  })

  test('the view follows a change of @layout after the start', async function () {
    class State {
      @tracked layout: 'grid' | 'speaker' = 'grid'
    }
    const state = new State()
    const call = threePeople()
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @layout={{state.layout}} />
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.speaker.should.be.null()
    state.layout = 'speaker'
    await settled()
    await view.speaker.should.equal('Ben Okafor')
    // the control of the person wins while the host keeps the layout
    await view.toggleSpeakerView()
    await view.speaker.should.be.null()
  })

  test('a host gives its own controls in the controls block', async function () {
    const call = threePeople()
    const out = new Log()
    const left = () => out.add('left')
    await render(
      <template>
        <MeetingCall @call={{call}} @name="Ana Lima" @nameOf={{nameOf}} @onLeave={{left}}>
          <:controls as |controls|>
            <button
              type="button"
              aria-pressed={{if controls.microphoneMuted "true" "false"}}
              data-test-inlay-meeting-mute
              {{on "click" controls.toggleMicrophone}}
            >Mic</button>
            <button
              type="button"
              aria-pressed={{if controls.cameraOff "true" "false"}}
              data-test-inlay-meeting-camera-off
              {{on "click" controls.toggleCamera}}
            >Cam</button>
            <button
              type="button"
              data-test-inlay-meeting-leave
              {{on "click" controls.leave}}
            >Go</button>
          </:controls>
        </MeetingCall>
        <p data-test-log>{{lines call.log out.lines}}</p>
      </template>,
    )
    const view = new MeetingCallHarness(ember())
    await view.controls.should.deep.equal(['Mic', 'Cam', 'Go'])
    await view.toggleMicrophone()
    await view.microphoneMuted.should.be.true()
    await view.toggleCamera()
    await view.cameraOff.should.be.true()
    await view.leave()
    await log().text.should.equal('mute audio | mute video | leave | left')
  })

  test('mutes the microphone and turns off the camera, and Tab goes through the controls (FR-B5)', async function () {
    const { view } = await show(threePeople())
    await view.toggleMicrophone()
    await view.microphoneMuted.should.be.true()
    await view.toggleCamera()
    await view.cameraOff.should.be.true()
    await view.tileMedia.should.contain('Ana Lima (you): initials')
    await view.toggleMicrophone()
    await view.microphoneMuted.should.be.false()
    // Each control is a native button, so Enter and Space press it. Tab goes through them.
    await view.pressOn('Mute microphone', 'Tab')
    await view.focusedControl.should.equal('Microphone and speaker devices')
    await view.pressOn('Share screen', 'Tab')
    await view.focusedControl.should.equal('Speaker view')
    await log().text.should.equal('mute audio | mute video | unmute audio')
  })

  test('shows the person who shares a screen large in the speaker view', async function () {
    const call = threePeople()
    const { view } = await show(call)
    await view.toggleSpeakerView()
    await view.speakerView.should.be.true()
    await view.speaker.should.equal('Ben Okafor')
    call.addPeer('dan', { screen: true })
    await settled()
    await view.speaker.should.equal('Dan Ross shares the screen')
    await view.tileMedia.should.contain('Dan Ross shares the screen: screen')
    await a11yAuditChecked()
  })

  test('shares the screen and stops it', async function () {
    const { view, devices } = await show(threePeople())
    await view.toggleShare()
    await view.sharing.should.be.true()
    await view.tileMedia.should.contain('Ana Lima (you) shares the screen: screen')
    await view.mirrored.should.deep.equal([])
    await view.toggleShare()
    await view.sharing.should.be.false()
    await log().text.should.equal('publish screen | unpublish screen')
    devices.shareRefused = true
    await view.toggleShare()
    await view.sharing.should.be.false()
    await view.message.should.equal('The screen share did not start.')
  })

  test('has no share control without the devices', async function () {
    const { view } = await show(threePeople(), { share: false })
    await view.canShare.should.be.false()
  })

  test('says when the mesh is full (more than 4 people)', async function () {
    const call = threePeople()
    const { view } = await show(call)
    call.setFull(true)
    await settled()
    await view.state.should.equal('full')
    await view.message.should.equal('This meeting is full. A meeting takes up to 4 people now.')
    await a11yAuditChecked()
  })

  test('says when the call joins and when it reconnects', async function () {
    const call = new FakeCall()
    call.setState('joining')
    const { view } = await show(call)
    await view.state.should.equal('joining')
    await view.message.should.equal('Joining the meeting.')
    call.setState('reconnecting')
    await settled()
    await view.state.should.equal('reconnecting')
    await view.message.should.equal('The connection dropped. Reconnecting.')
    await a11yAuditChecked()
  })

  test('leaves the call', async function () {
    const { view } = await show(threePeople())
    await view.leave()
    await view.state.should.equal('left')
    await view.message.should.equal('You left the meeting.')
    await log().text.should.equal('leave | left')
  })

  test('shows the mute request of a host, and mutes (the server does not enforce it yet)', async function () {
    const meeting = memoryMeeting()
    meeting.setRole('ana', 'ben', 'cohost')
    const { view } = await show(threePeople(), { meeting })
    await view.muteRequest.should.be.null()
    meeting.request('ben', { id: 'r1', type: 'mute', target: 'ana', at: NOW })
    await settled()
    await view.muteRequest.should.equal('A host asks you to mute your microphone.')
    await a11yAuditChecked()
    await view.acceptMuteRequest()
    await view.muteRequest.should.be.null()
    await view.microphoneMuted.should.be.true()
    // A host who clicks two times makes two requests: one answer resolves both.
    meeting.request('ben', { id: 'r2', type: 'mute', target: 'ana', at: NOW })
    meeting.request('ben', { id: 'r3', type: 'mute', target: 'ana', at: NOW })
    await settled()
    await view.dismissMuteRequest()
    await view.muteRequest.should.be.null()
  })

  test('follows a meeting that the app gets after the call shows', async function () {
    const engine = new FakeTranscriber('fake')
    try {
      const meeting = memoryMeeting()
      const transcription = { engine: 'fake' }
      const { host } = await show(threePeople(), {
        meeting,
        transcription,
        engine,
        lateMeeting: true,
      })
      host.meeting = meeting
      await settled()
      await engineLog().text.should.equal('')
      meeting.setTranscribing('ana', true)
      await settled()
      await engineLog().text.should.equal('start')
    } finally {
      engine.remove()
    }
  })

  test('writes the words of the user into the transcript while a host has it on (WI-B15)', async function () {
    const engine = new FakeTranscriber('fake')
    try {
      const meeting = memoryMeeting()
      const transcription = { engine: 'fake' }
      const { view } = await show(threePeople(), { meeting, transcription, engine })
      await view.transcribing.should.be.null()
      await engineLog().text.should.equal('')
      meeting.setTranscribing('ana', true)
      await settled()
      await engineLog().text.should.equal('start')
      await view.transcribing.should.equal(
        'The meeting writes a transcript of your words. The audio stays on this device.',
      )
      await a11yAuditChecked()
      // A text that can change is not a line.
      engine.say('Hello', false)
      engine.say('Hello all')
      await settled()
      await spoken().text.should.equal('ana Ana Lima: Hello all')
      // A muted microphone has no words: the engine stops, and starts again after.
      await view.toggleMicrophone()
      await engineLog().text.should.equal('start stop')
      await view.transcribing.should.be.null()
      await view.toggleMicrophone()
      await engineLog().text.should.equal('start stop start')
      meeting.setTranscribing('ana', false)
      await settled()
      await engineLog().text.should.equal('start stop start stop')
    } finally {
      engine.remove()
    }
  })

  test('cuts a long text into lines of the limit, and stops the engine when the user leaves', async function () {
    const engine = new FakeTranscriber('fake')
    try {
      const meeting = memoryMeeting()
      meeting.setTranscribing('ana', true)
      const transcription = { engine: 'fake' }
      const { view } = await show(threePeople(), { meeting, transcription, engine })
      await engineLog().text.should.equal('start')
      engine.say('x'.repeat(4500))
      await settled()
      await spoken().text.should.equal('ana 2000 | ana 2000 | ana 500')
      await view.leave()
      await engineLog().text.should.equal('start stop')
    } finally {
      engine.remove()
    }
  })

  test('uses the first engine of a list that starts, and tells the host app what it hears', async function () {
    const cloud = new FakeTranscriber('fake-cloud', 'third-party')
    const broken = new FakeTranscriber('fake-broken')
    const engine = new FakeTranscriber('fake')
    const states = () => InlayHarness.at(ember(), testId('states'))
    try {
      const meeting = memoryMeeting()
      meeting.setTranscribing('ana', true)
      // The first engine has no permission, and the second engine ends with an error.
      const transcription = [
        { engine: 'fake-cloud' },
        { engine: 'fake-broken' },
        { engine: 'fake' },
      ]
      const { view } = await show(threePeople(), { meeting, transcription, engine })
      broken.end()
      await settled()
      await engineLog().text.should.equal('start')
      await view.transcribing.should.equal(
        'The meeting writes a transcript of your words. The audio stays on this device.',
      )
      engine.say('Hello', false)
      engine.say('Hello all')
      await settled()
      await states().text.should.equal('Hello | -')
      // The last engine of the list ends: the transcript of the user failed.
      engine.end()
      await settled()
      await view.message.should.equal('The transcript of your words did not start.')
      await states().text.should.equal('Hello | - | - failed')
    } finally {
      cloud.remove()
      broken.remove()
      engine.remove()
    }
  })

  test('starts an engine that sends the audio to a third party only when the configuration permits it', async function () {
    const engine = new FakeTranscriber('fake-cloud', 'third-party')
    try {
      const meeting = memoryMeeting()
      meeting.setTranscribing('ana', true)
      const { view } = await show(threePeople(), {
        meeting,
        engine,
        transcription: { engine: 'fake-cloud' },
      })
      await engineLog().text.should.equal('')
      await view.transcribing.should.be.null()
      await view.message.should.equal('The transcript of your words did not start.')
      await show(threePeople(), {
        meeting,
        engine,
        transcription: { engine: 'fake-cloud', allowThirdParty: true },
      })
      await engineLog().text.should.equal('start')
      await view.transcribing.should.equal(
        'The meeting writes a transcript of your words. The audio goes to a service outside the meeting.',
      )
    } finally {
      engine.remove()
    }
  })

  test('stops the engine when the host app takes the configuration away, or the engine ends', async function () {
    const engine = new FakeTranscriber('fake')
    try {
      const meeting = memoryMeeting()
      meeting.setTranscribing('ana', true)
      const transcription = { engine: 'fake' }
      const call = threePeople()
      const { view, host } = await show(call, { meeting, transcription, engine })
      await engineLog().text.should.equal('start')
      // A person says no to the transcript of the own words, and the app removes the engine.
      host.transcription = undefined
      await settled()
      await engineLog().text.should.equal('start stop')
      await view.transcribing.should.be.null()
      host.transcription = { engine: 'fake' }
      await settled()
      await engineLog().text.should.equal('start stop start')
      // A new microphone: the engine must hear the new track.
      call.replace('audio', fakeAudio())
      await settled()
      await engineLog().text.should.equal('start stop start stop start')
      // The server of the engine closes the connection.
      engine.end()
      await settled()
      await engineLog().text.should.equal('start stop start stop start stop')
      await view.transcribing.should.be.null()
      await view.message.should.equal('The transcript of your words did not start.')
    } finally {
      engine.remove()
    }
  })

  test('starts no engine with no transcription configuration', async function () {
    const meeting = memoryMeeting()
    meeting.setTranscribing('ana', true)
    const { view } = await show(threePeople(), { meeting })
    await view.transcribing.should.be.null()
    await view.message.should.be.null()
  })
})

module('Ember | <Inlay::MeetingPanel>', function (hooks) {
  setupRenderingTest(hooks)

  async function show(
    meeting: Meeting,
    user = 'ana',
    name = 'Ana Lima',
    transcriber?: TranscriberState,
  ) {
    const out = new Log()
    await render(
      <template>
        <MeetingPanel
          @meeting={{meeting}}
          @user={{user}}
          @name={{name}}
          @transcriber={{transcriber}}
          @now={{now}}
          @newId={{newId}}
          @onCopyTranscript={{out.add}}
        />
        <p data-test-log>{{lines out.lines}}</p>
      </template>,
    )
    return new MeetingPanelHarness(ember())
  }

  test('a message about a document is a card that opens the document', async function () {
    const meeting = memoryMeeting()
    meeting.openDocument({ id: 'd1', doc: 'd-1', kind: 'poll', title: 'Poll' })
    const base = { user: 'ben', name: 'Ben Okafor', at: NOW }
    meeting.say({ ...base, id: 'm1', text: 'Which day?', document: 'd1' })
    // The time of a peer is not trusted: this one is a number, and not a date.
    meeting.say({ ...base, id: 'm2', text: 'Which room?', document: 'closed', at: 1e300 })
    const opened = new Log()
    const open = (document: { id: string }) => opened.add(document.id)
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @onOpenDocument={{open}} />
        <p data-test-log>{{lines opened.lines}}</p>
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.messages.should.deep.equal(['Ben Okafor: Which day?', 'Ben Okafor: Which room?'])
    // The second document is closed, so its message has no button.
    await panel.cardButtons.should.deep.equal(['Open the poll →'])
    await panel.openCard()
    await log().text.should.equal('d1')
    await a11yAuditChecked()
  })

  test('sends chat messages, and says each new message in the live region (FR-B5)', async function () {
    const meeting = memoryMeeting()
    const panel = await show(meeting)
    await panel.state.should.equal('chat')
    await panel.tabs.should.deep.equal([
      'Chat',
      'Hands',
      'Reactions',
      'Agenda',
      'Documents',
      'Transcript',
    ])
    await panel.empty.should.equal('No messages yet.')
    await a11yAuditChecked()
    await panel.send('Hello')
    await panel.type('<b>Plain</b> text')
    await panel.pressOnMessage('Enter')
    await panel.messages.should.deep.equal(['Ana Lima: Hello', 'Ana Lima: <b>Plain</b> text'])
    await panel.draft.should.equal('')
    meeting.say({ id: 'b1', user: 'ben', name: 'Ben Okafor', text: 'Hi', at: NOW + 1 })
    await settled()
    await panel.messages.should.contain('Ben Okafor: Hi')
    await panel.announcement.should.equal('Message from Ben Okafor: Hi')
    await a11yAuditChecked()
  })

  test('fits a narrow pane of a phone, with each tab and the send button', async function () {
    const meeting = memoryMeeting()
    await render(
      <template>
        <div style="width: 300px">
          <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @now={{now}} />
        </div>
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.fits.should.be.true()
    await panel.open('Agenda')
    await panel.addItem('A long agenda item with a long title for a narrow pane')
    await panel.fits.should.be.true()
  })

  test('in a low panel each tab scrolls to its last item, and its controls stay in the panel', async function () {
    const meeting = memoryMeeting()
    for (let index = 0; index < 16; index++) {
      const id = `p${index}`
      const name = `Person ${index}`
      meeting.say({ id, user: id, name, text: 'Hello', at: NOW + index })
      meeting.raiseHand({ user: id, name, at: NOW + index })
      meeting.react({ user: id, name, reaction: 'heart', at: NOW })
      meeting.openDocument({ id, doc: id, kind: 'board', title: `Board ${index}` })
    }
    await render(
      <template>
        <div style="display: grid; grid-template-rows: minmax(0, 1fr); width: 360px; height: 320px">
          <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @now={{now}} />
        </div>
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.open('Agenda')
    for (let index = 0; index < 8; index++) await panel.addItem(`Item ${index}`)
    for (const tab of ['Chat', 'Hands 16', 'Reactions', 'Agenda', 'Documents']) {
      await panel.open(tab)
      await panel.scrollsToEnd.should.be.true()
      await a11yAuditChecked()
    }
  })

  test('a web address in a message is a link that opens in a new tab', async function () {
    const meeting = memoryMeeting()
    const panel = await show(meeting)
    await panel.send('Read https://ember-workbench.dev/jig/ before the call.')
    await panel.messages.should.deep.equal([
      'Ana Lima: Read https://ember-workbench.dev/jig/ before the call.',
    ])
    await panel.links.should.deep.equal(['https://ember-workbench.dev/jig/'])
    await panel.linkAddress.should.equal('https://ember-workbench.dev/jig/')
    await panel.previews.should.deep.equal([])
    await panel.send('javascript:alert(1)')
    await panel.links.should.deep.equal(['https://ember-workbench.dev/jig/'])
    await a11yAuditChecked()
  })

  test('with @unfurl, a message with a link has a preview card, one request for each address', async function (assert) {
    const meeting = memoryMeeting()
    const asked: string[] = []
    const unfurl = (url: string) => {
      asked.push(url)
      return Promise.resolve(
        url.includes('jig')
          ? {
              url,
              title: 'Jig',
              description: 'Stories for Ember components.',
              image: null,
              site: 'Ember Workbench',
            }
          : null,
      )
    }
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @unfurl={{unfurl}} />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.send('https://ember-workbench.dev/jig/')
    await panel.send('Again: https://ember-workbench.dev/jig/ and https://a.dev/none')
    await panel.send('https://a.dev/none')
    await settled()
    await panel.previews.should.deep.equal(['Ember Workbench: Jig', 'Ember Workbench: Jig'])
    assert.deepEqual(
      asked,
      ['https://ember-workbench.dev/jig/', 'https://a.dev/none'],
      'the panel asks one time for each address',
    )
    await a11yAuditChecked()
  })

  test('a preview that does not come, or that is not a preview, shows no card', async function () {
    const meeting = memoryMeeting()
    const unfurl = (url: string) =>
      url.includes('down')
        ? Promise.reject(new Error('The server is down.'))
        : Promise.resolve({ url: 'javascript:alert(1)', title: 'Bad' })
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @unfurl={{unfurl}} />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.send('https://a.dev/down')
    await panel.send('https://a.dev/bad')
    await settled()
    await panel.links.should.deep.equal(['https://a.dev/down', 'https://a.dev/bad'])
    await panel.previews.should.deep.equal([])
  })

  test('refuses an empty message', async function () {
    const panel = await show(memoryMeeting())
    await panel.send('   ')
    await panel.messageProblem.should.equal('Type a message of no more than 2000 characters.')
    await panel.messages.should.deep.equal([])
    await a11yAuditChecked()
  })

  test('a host chooses the tabs, and the hands tab says how many hands are up', async function () {
    const meeting = memoryMeeting()
    const tabs = ['chat', 'hands', 'agenda'] as const
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @tabs={{tabs}} />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.tabs.should.deep.equal(['Chat', 'Hands', 'Agenda'])
    meeting.raiseHand({ user: 'ben', name: 'Ben Okafor', at: NOW })
    await settled()
    await panel.tabs.should.deep.equal(['Chat', 'Hands 1', 'Agenda'])
  })

  test('a host gives a name for the own messages of the user', async function () {
    const meeting = memoryMeeting()
    const texts = { ownMessageName: 'You' }
    meeting.say({ id: 'm1', user: 'ana', name: 'Ana Lima', text: 'Hello', at: NOW })
    meeting.say({ id: 'm2', user: 'ben', name: 'Ben Okafor', text: 'Hi', at: NOW + 1 })
    await render(
      <template>
        <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @texts={{texts}} />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.messages.should.deep.equal(['You: Hello', 'Ben Okafor: Hi'])
  })

  test('a host turns the transcript on, and each line shows with its speaker (WI-B15)', async function () {
    const meeting = memoryMeeting()
    const panel = await show(meeting)
    await panel.transcriptNotice.should.be.null()
    await panel.open('Transcript')
    await panel.state.should.equal('transcript')
    await panel.empty.should.equal('The transcript has no lines.')
    await panel.transcriptSwitch.should.equal('Record')
    await panel.toggleTranscript()
    await panel.transcriptSwitch.should.equal('Stop')
    await panel.transcriptNotice.should.equal('This meeting writes a transcript.')
    meeting.addLine({
      id: 'l2',
      user: 'ben',
      name: 'Ben Okafor',
      text: 'Hi <b>Ana</b>',
      at: NOW + 2,
    })
    meeting.addLine({ id: 'l1', user: 'ana', name: 'Ana Lima', text: 'Hello all', at: NOW + 1 })
    await settled()
    await panel.transcript.should.deep.equal(['Ana Lima: Hello all', 'Ben Okafor: Hi <b>Ana</b>'])
    await a11yAuditChecked()
    await panel.copyTranscript()
    await log().text.should.equal('Ana Lima: Hello all\nBen Okafor: Hi <b>Ana</b>')
    await panel.toggleTranscript()
    await panel.transcriptNotice.should.be.null()
    // The lines stay after the transcript goes off.
    await panel.transcript.should.deep.equal(['Ana Lima: Hello all', 'Ben Okafor: Hi <b>Ana</b>'])
  })

  test('shows the text that the engine of the user hears now, and says when the engine failed', async function () {
    const meeting = memoryMeeting()
    meeting.setTranscribing('ana', true)
    const state = new TranscriberNow()
    const panel = await show(meeting, 'ana', 'Ana Lima', state)
    await panel.open('Transcript')
    await panel.hearing.should.be.null()
    await panel.transcriptProblem.should.be.null()
    state.hearing = 'Hello a'
    await settled()
    await panel.hearing.should.equal('Ana Lima Hello a')
    await a11yAuditChecked()
    state.hearing = undefined
    state.failed = true
    await settled()
    await panel.hearing.should.be.null()
    await panel.transcriptProblem.should.equal('The transcript of your words did not start.')
    // With the transcript off, the engine does not run, so it has no failure to show.
    meeting.setTranscribing('ana', false)
    await settled()
    await panel.transcriptProblem.should.be.null()
  })

  test('a guest sees the transcript and its notice on each tab, with no switch', async function () {
    const meeting = memoryMeeting()
    const panel = await show(meeting, 'ben', 'Ben Okafor')
    await panel.open('Transcript')
    await panel.canSetTranscript.should.be.false()
    meeting.setTranscribing('ana', true)
    await settled()
    await panel.announcement.should.equal('This meeting writes a transcript.')
    await panel.open('Chat')
    await panel.transcriptNotice.should.equal('This meeting writes a transcript.')
    meeting.setTranscribing('ana', false)
    await settled()
    await panel.announcement.should.equal('The transcript is off.')
  })

  test('raises and lowers the hand, and says each new hand', async function () {
    const meeting = memoryMeeting()
    const panel = await show(meeting)
    await panel.pressOnTab('Chat', 'ArrowRight')
    await panel.state.should.equal('hands')
    await panel.empty.should.equal('No raised hands.')
    await panel.toggleHand()
    await panel.handRaised.should.be.true()
    meeting.raiseHand({ user: 'ben', name: 'Ben Okafor', at: NOW + 5 })
    await settled()
    await panel.hands.should.deep.equal(['Ana Lima', 'Ben Okafor'])
    await panel.announcement.should.equal('Ben Okafor raised a hand.')
    await a11yAuditChecked()
    await panel.toggleHand()
    await panel.handRaised.should.be.false()
    await panel.hands.should.deep.equal(['Ben Okafor'])
  })

  test('sends a reaction, and shows each recent reaction', async function () {
    const meeting = memoryMeeting()
    meeting.react({ user: 'ben', name: 'Ben Okafor', reaction: 'heart', at: NOW - 1000 })
    meeting.react({ user: 'chi', name: 'Chi Nguyen', reaction: 'party', at: NOW - 60_000 })
    const panel = await show(meeting)
    await panel.open('Reactions')
    await panel.state.should.equal('reactions')
    await panel.reactionButtons.should.deep.equal([
      'Thumbs up',
      'Clap',
      'Laugh',
      'Heart',
      'Party',
      'Surprise',
    ])
    await panel.reactions.should.deep.equal(['Ben Okafor: Heart'])
    await panel.react('Clap')
    await panel.reactions.should.deep.equal(['Ben Okafor: Heart', 'Ana Lima: Clap'])
    await a11yAuditChecked()
  })

  test('adds, checks, moves and removes agenda items', async function () {
    const panel = await show(memoryMeeting())
    await panel.open('Agenda')
    await panel.state.should.equal('agenda')
    await panel.empty.should.equal('The agenda is empty.')
    await panel.addItem('News')
    await panel.addItem('Plans')
    await panel.check('News')
    await panel.agenda.should.deep.equal(['[x] News', '[ ] Plans'])
    await a11yAuditChecked()
    await panel.moveUp('Plans')
    await panel.agenda.should.deep.equal(['[ ] Plans', '[x] News'])
    await panel.moveDown('Plans')
    await panel.agenda.should.deep.equal(['[x] News', '[ ] Plans'])
    await panel.remove('News')
    await panel.agenda.should.deep.equal(['[ ] Plans'])
  })

  /** A meeting with a board and a poll open, and a panel that logs each document it opens. */
  async function showDocuments(meeting = memoryMeeting()) {
    meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
    meeting.openDocument({ id: 'd2', doc: 'poll-7', kind: 'poll', title: 'Lunch' })
    const out = new Log()
    const openDocument = (document: MeetingDocument) => out.add(`open ${document.doc}`)
    await render(
      <template>
        <MeetingPanel
          @meeting={{meeting}}
          @user="ana"
          @name="Ana Lima"
          @now={{now}}
          @newId={{newId}}
          @onOpenDocument={{openDocument}}
        />
        <p data-test-log>{{lines out.lines}}</p>
      </template>,
    )
    return { meeting, panel: new MeetingPanelHarness(ember()) }
  }

  test('says when no document is open in the meeting (WI-B4)', async function () {
    const panel = await show(memoryMeeting())
    await panel.open('Documents')
    await panel.state.should.equal('documents')
    await panel.empty.should.equal('No documents are open in the meeting.')
    await a11yAuditChecked()
  })

  test('lists the documents of the meeting and opens one (WI-B4)', async function () {
    const { panel } = await showDocuments()
    await panel.open('Documents')
    await panel.documents.should.deep.equal(['Sprint board', 'Lunch'])
    await a11yAuditChecked()
    await panel.openDocument('Lunch')
    await log().text.should.equal('open poll-7')
  })

  test('presents a document, and the button of the presented document is disabled (WI-B4)', async function () {
    const { meeting, panel } = await showDocuments()
    await panel.open('Documents')
    await panel.presenting.should.deep.equal([])
    await panel.present('Sprint board')
    await panel.presenting.should.deep.equal(['Sprint board'])
    await panel.canPresent('Sprint board').should.be.false()
    await panel.canPresent('Lunch').should.be.true()
    if (meeting.presentation()?.user !== 'ana')
      throw new Error('The panel did not write the presentation of the user.')
    await a11yAuditChecked()
  })

  test('with @onPresent the host decides: the panel writes no presentation', async function () {
    const meeting = memoryMeeting()
    meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
    const asked: string[] = []
    const present = (document: MeetingDocument) => asked.push(document.title)
    await render(
      <template>
        <MeetingPanel
          @meeting={{meeting}}
          @user="ana"
          @name="Ana Lima"
          @tab="documents"
          @onPresent={{present}}
        />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.present('Sprint board')
    if (asked.join() !== 'Sprint board') throw new Error(`The host got: ${asked.join()}`)
    if (meeting.presentation() !== null) throw new Error('The panel wrote a presentation.')
    await panel.presenting.should.deep.equal([])
  })

  test('@openDisabled disables each Open button, for a host that shows a stage', async function () {
    const meeting = memoryMeeting()
    meeting.openDocument({ id: 'd1', doc: 'board-42', kind: 'board', title: 'Sprint board' })
    const open = () => undefined
    await render(
      <template>
        <MeetingPanel
          @meeting={{meeting}}
          @user="ana"
          @name="Ana Lima"
          @tab="documents"
          @onOpenDocument={{open}}
          @openDisabled={{true}}
        />
      </template>,
    )
    const panel = new MeetingPanelHarness(ember())
    await panel.canOpen('Sprint board').should.be.false()
    await panel.canPresent('Sprint board').should.be.true()
    await a11yAuditChecked()
  })

  test('says who presents, and has no presenter block and no Follow control', async function () {
    const { meeting, panel } = await showDocuments()
    meeting.present({ user: 'ben', name: 'Ben Okafor', document: 'd1', at: NOW })
    await settled()
    await panel.announcement.should.equal('Ben Okafor presents Sprint board.')
    await panel.hasFollow.should.be.false()
    await log().text.should.equal('')
    await panel.open('Documents')
    await panel.presenting.should.deep.equal(['Sprint board'])
    meeting.stopPresenting('ben')
    await settled()
    await panel.presenting.should.deep.equal([])
  })
})
