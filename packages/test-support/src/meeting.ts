import { Harness, label, role, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'
import { elementOf } from './paint'

/** Text on one line: each run of white space is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/** The text of the first match of `query`, on one line, or null when nothing matches. */
async function textOrNull(query: Query): Promise<string | null> {
  return (await query.count()) === 0 ? null : oneLine(await query.first().text())
}

/** True when the toggle button `query` is pressed. */
async function pressed(query: Query): Promise<boolean> {
  return (await query.attribute('aria-pressed')) === 'true'
}

/** The groups of choices of the join screen. */
type DeviceSection = 'microphone' | 'camera' | 'quality' | 'background'

/**
 * `<Inlay::MeetingPrejoin>`: the camera and microphone check before a person joins. `state()` is
 * `asking`, `ready` or `blocked`.
 */
@Harness({ host: testId('inlay-meeting-prejoin') })
export class MeetingPrejoinHarness extends InlayHarness {
  /** The message of the check (asking or blocked), or null. */
  async message(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-message')))
  }

  /** The background choices of the join screen: `Off` and the levels of the blur. */
  async backgrounds(): Promise<string[]> {
    return this.#names('background')
  }

  /** The background choice that is on. */
  async background(): Promise<string> {
    return this.#chosen('background')
  }

  /** Chooses the background `name`. */
  async chooseBackground(name: string): Promise<void> {
    await this.#choose('background', name)
  }

  /** The note of the blur (it starts, or it did not start), or null. */
  async backgroundNote(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-prejoin-background-note')))
  }

  /** Clicks "Try the camera again", which asks the browser for the camera again. */
  async askAgain(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-ask-again')).click()
  }

  /** Types `name` in the name field. */
  async fillName(name: string): Promise<void> {
    await this.elementBy(testId('inlay-meeting-name')).fill(name)
  }

  /** The problem text of the name field, or null. */
  async nameProblem(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-name-problem')))
  }

  /** The labels of the cameras in the menu. */
  async cameras(): Promise<string[]> {
    return this.#names('camera')
  }

  /** The labels of the microphones in the menu. */
  async microphones(): Promise<string[]> {
    return this.#names('microphone')
  }

  /** The label of the chosen camera. */
  async camera(): Promise<string> {
    return this.#chosen('camera')
  }

  /** The label of the chosen microphone. */
  async microphone(): Promise<string> {
    return this.#chosen('microphone')
  }

  /** The label of the chosen picture quality. */
  async quality(): Promise<string> {
    return this.#chosen('quality')
  }

  /** Chooses the picture quality `label`, for example `1080p`. */
  async chooseQuality(label: string): Promise<void> {
    await this.#choose('quality', label)
  }

  /** Chooses the camera `label`. */
  async chooseCamera(label: string): Promise<void> {
    await this.#choose('camera', label)
  }

  /** Chooses the microphone `label`. */
  async chooseMicrophone(label: string): Promise<void> {
    await this.#choose('microphone', label)
  }

  async #chosen(section: DeviceSection): Promise<string> {
    const choices = this.elementBy(testId('inlay-meeting-prejoin-choices'))
    return (await choices.attribute(`data-${section}`)) ?? ''
  }

  /** The rows of the open menu. The menu is in the top layer, out of the host. */
  #rows() {
    return InlayHarness.at(this._env, testId('inlay-meeting-prejoin-choice')).self
  }

  /** Opens the menu that has `section`: a phone has one menu, and a computer has three. */
  async #open(section: DeviceSection): Promise<void> {
    const controls = this.elementBy(testId('inlay-meeting-prejoin-devices'))
    const ids = await controls.map(control =>
      control.attribute('data-test-inlay-meeting-prejoin-devices'),
    )
    const own = ids.indexOf(section === 'quality' ? 'camera' : section)
    await controls.nth(own === -1 ? 0 : own).click()
  }

  /** The names of the choices of `section`, and their places in the menu. */
  async #section(section: DeviceSection): Promise<{ name: string; index: number }[]> {
    const rows = this.#rows()
    const sections = await rows.map(row => row.attribute('data-section'))
    const names = (await rows.texts()).map(oneLine)
    return names
      .map((name, index) => ({ name, index }))
      .filter(({ index }) => sections[index] === section)
  }

  async #names(section: DeviceSection): Promise<string[]> {
    await this.#open(section)
    const names = (await this.#section(section)).map(({ name }) => name)
    await this.#rows().first().press('Escape')
    return names
  }

  async #choose(section: DeviceSection, name: string): Promise<void> {
    await this.#open(section)
    const row = (await this.#section(section)).find(one => one.name === name)
    if (!row) throw new Error(`The menu has no choice "${name}".`)
    await this.#rows().nth(row.index).click()
  }

  /** The initials in place of the picture, or null when the picture shows. */
  async face(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-prejoin-face')))
  }

  /** The heading: the title of the meeting, or a text of the host without a meeting. */
  async heading(): Promise<string> {
    return oneLine(await this.elementBy(role('heading')).text())
  }

  /** The text of the name field. */
  async name(): Promise<string> {
    return this.elementBy(testId('inlay-meeting-name')).inputValue()
  }

  /** The line below the heading, or null. */
  async note(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-prejoin-note')))
  }

  /** The text of the Join button. */
  async joinText(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-meeting-join')).text())
  }

  /** The id of the track that the preview shows, or null when it shows none. */
  async previewTrack(): Promise<string | null> {
    const video = this.elementBy(testId('inlay-meeting-preview'))
    return (await video.count()) === 0 ? null : video.attribute('data-track')
  }

  /** True when the preview shows the camera as a mirror does. */
  async previewMirrored(): Promise<boolean> {
    const video = this.elementBy(testId('inlay-meeting-preview'))
    return (await video.attribute('data-mirrored')) === 'true'
  }

  /** True when the microphone is muted. */
  async microphoneMuted(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-mute')))
  }

  /** True when the camera is off. */
  async cameraOff(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-camera-off')))
  }

  /** Mutes or unmutes the microphone. */
  async toggleMicrophone(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-mute')).click()
  }

  /** Turns the camera off or on. */
  async toggleCamera(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-camera-off')).click()
  }

  /** Clicks the join button. */
  async join(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-join')).click()
  }

  /** Presses `key` on the name field (for example `Enter`). */
  async pressOnName(key: string): Promise<void> {
    await this.elementBy(testId('inlay-meeting-name')).press(key)
  }

  /** The title of the meeting, or null without a meeting. */
  async meetingTitle(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-prejoin-title')))
  }

  /** The time of the meeting, or null. */
  async meetingWhen(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-prejoin-when')))
  }
}

/**
 * `<Inlay::MeetingCall>`: the call view. `state()` is `lobby`, `joining`, `connected`,
 * `reconnecting`, `left` or `full`.
 */
@Harness({ host: testId('inlay-meeting-call') })
export class MeetingCallHarness extends InlayHarness {
  /** The caption of each tile, in order: the name and the marks, as `Ana Lima (you) · host`. */
  async captions(): Promise<string[]> {
    const names = await this.tiles()
    const marks = await this.elementBy(testId('inlay-meeting-tile-caption')).map(caption =>
      caption.attribute('data-status'),
    )
    return names.map((name, index) => [name, marks[index]].filter(Boolean).join(' · '))
  }

  /** The background and the text colour of the name label of the first tile, as its style has them. */
  async captionColours(): Promise<{ background: string; color: string }> {
    const style =
      (await this.elementBy(testId('inlay-meeting-tile-caption')).first().attribute('style')) ?? ''
    const value = (property: string) =>
      new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`, 'u').exec(style)?.[1]?.trim() ?? ''
    return { background: value('background'), color: value('color') }
  }

  /** The name of each tile that has the attribute `name` with the value `value`, in order. */
  async #tilesWith(name: string, value: string): Promise<string[]> {
    const tiles = await this.elementBy(testId('inlay-meeting-tile')).map(async tile =>
      (await tile.attribute(name)) === value
        ? oneLine((await tile.attribute('aria-label')) ?? '')
        : null,
    )
    return tiles.filter(tile => tile !== null)
  }

  /** The name of each tile that shows a host badge. */
  async hosts(): Promise<string[]> {
    return this.#tilesWith('data-host', 'true')
  }

  /** The name of each tile that shows a muted microphone. */
  async muted(): Promise<string[]> {
    return this.#tilesWith('data-muted', 'true')
  }

  /** The name of each tile of a person who speaks now. */
  async speaking(): Promise<string[]> {
    return this.#tilesWith('data-speaking', 'true')
  }

  /** The name of each tile of a person whose link reconnects. */
  async reconnecting(): Promise<string[]> {
    return this.#tilesWith('data-link', 'reconnecting')
  }

  /** The name of each tile that shows a poor connection. */
  async poor(): Promise<string[]> {
    return this.#tilesWith('data-quality', 'poor')
  }

  /** The background colour of the initials of each tile with no video, in order. */
  async avatarColours(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-tile-initials')).map(async initials => {
      const style = (await initials.attribute('style')) ?? ''
      return /background:\s*([^;]+)/.exec(style)?.[1]?.trim() ?? ''
    })
  }

  /** The name of each tile, in order. */
  async tiles(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-tile-name')).texts()).map(oneLine)
  }

  /** Each tile as `name: what it shows`: `screen`, `video` or `initials`. */
  async tileMedia(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-tile')).map(async tile => {
      const name = oneLine((await tile.attribute('aria-label')) ?? '')
      return `${name}: ${(await tile.attribute('data-show')) ?? ''}`
    })
  }

  /** The name of each tile that shows its video as a mirror does: the own camera only. */
  async mirrored(): Promise<string[]> {
    const tiles = await this.elementBy(testId('inlay-meeting-tile')).map(async tile =>
      (await tile.attribute('data-mirrored')) === 'true'
        ? oneLine((await tile.attribute('aria-label')) ?? '')
        : null,
    )
    return tiles.filter(name => name !== null)
  }

  /** The name of each mark that the host put on a tile, in the order of the tiles. */
  async marks(): Promise<string[]> {
    const marks = this.elementBy(testId('inlay-meeting-tile-mark'))
    const count = await marks.count()
    const names: string[] = []
    for (let index = 0; index < count; index++)
      names.push((await marks.nth(index).attribute('aria-label')) ?? '')
    return names
  }

  /** The name of each tile with the "Presenting" mark, in the order of the tiles. */
  async presenting(): Promise<string[]> {
    const tiles = await this.elementBy(testId('inlay-meeting-tile')).map(async tile =>
      (await tile.attribute('data-presenting')) === 'true'
        ? oneLine((await tile.attribute('aria-label')) ?? '')
        : null,
    )
    return tiles.filter(name => name !== null)
  }

  /** The text of the mark of the presenter, or null when no tile has it. */
  async presentingMark(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-tile-presenting')))
  }

  /** The largest count of columns of the tiles: it grows with the count of people. */
  async columns(): Promise<number> {
    return Number(await this.elementBy(testId('inlay-meeting-tiles')).attribute('data-columns'))
  }

  /** The name of the large tile of the speaker view, or null in the grid view. */
  async speaker(): Promise<string | null> {
    const tile = this.elementBy(testId('inlay-meeting-speaker'))
    return (await tile.count()) === 0 ? null : tile.attribute('aria-label')
  }

  /** The peer of each remote audio element that plays. */
  async audio(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-audio')).map(async audio =>
      String(await audio.attribute('data-peer')),
    )
  }

  /** The message of the call (joining, reconnecting, left or full), or null. */
  async message(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-message')))
  }

  /**
   * The names of the buttons of the view that have a text, in order: the controls, and a request
   * of a host. The menu button of a tile has an icon only, so it is not in the list.
   */
  async controls(): Promise<string[]> {
    return (await this.elementBy(role('button')).texts()).map(oneLine).filter(name => name !== '')
  }

  /** `grid` or `speaker`: the layout of the tiles now. */
  async layout(): Promise<string | null> {
    return this.self.attribute('data-layout')
  }

  /** Opens the menu of the tile with the name `name`. */
  async openTileMenu(name: string): Promise<void> {
    await this.elementBy(role('button', { name: `Options for ${name}` })).click()
  }

  /**
   * Each action on a tile, as `tile: action`, in order. It has also the actions that a small tile
   * keeps in its menu.
   */
  async tileActions(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-tile-action')).map(
      async action =>
        `${await action.attribute('data-tile')}: ${await action.attribute('aria-label')}`,
    )
  }

  /** Each action that is on, for example the blur and the pin, as `tile: action`. */
  async tileActionsOn(): Promise<string[]> {
    const names = await this.tileActions()
    const on = await this.elementBy(testId('inlay-meeting-tile-action')).map(
      async action => (await action.attribute('data-on')) === 'true',
    )
    return names.filter((_, index) => on[index])
  }

  /** Presses the action `action` on the tile with the name `name`. */
  async chooseTileAction(name: string, action: string): Promise<void> {
    const names = await this.tileActions()
    const index = names.indexOf(`${name}: ${action}`)
    if (index === -1) throw new Error(`No action "${name}: ${action}" in: ${names.join(', ')}`)
    await this.elementBy(testId('inlay-meeting-tile-action')).nth(index).click()
  }

  /** Opens the More menu of the controls. */
  async openMore(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-more')).click()
  }

  /** True when the view has the device menus of the microphone and the camera. */
  async hasDeviceMenus(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-meeting-devices')).count()) > 0
  }

  /** Opens the device menu of the microphone (with the speakers) or of the camera. */
  async openDevices(kind: 'microphone' | 'camera'): Promise<void> {
    await this.elementBy(testId('inlay-meeting-devices'))
      .nth(kind === 'microphone' ? 0 : 1)
      .click()
  }

  /** The names of the devices of the open menu, in order. */
  async deviceNames(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-device')).texts()).map(oneLine)
  }

  /** The names of the devices of the open menu that are in use. */
  async selectedDevices(): Promise<string[]> {
    const devices = await this.elementBy(testId('inlay-meeting-device')).map(async device =>
      (await device.attribute('aria-checked')) === 'true' ? oneLine(await device.text()) : null,
    )
    return devices.filter(device => device !== null)
  }

  /** Chooses the device `name` of the open menu. */
  async chooseDevice(name: string): Promise<void> {
    const devices = this.elementBy(testId('inlay-meeting-device'))
    const names = (await devices.texts()).map(oneLine)
    await devices.nth(names.indexOf(name)).click()
  }

  /** Opens the Background submenu of the open menu, when the choices do not show yet. */
  async #openBackgrounds(): Promise<void> {
    if ((await this.elementBy(testId('inlay-meeting-background')).count()) > 0) return
    // A call with no engine of the blur has no Background row.
    const row = this.elementBy(testId('inlay-meeting-background-menu'))
    if ((await row.count()) > 0) await row.click()
  }

  /** The background choice that the row of the open menu shows beside its name. */
  async backgroundShown(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-meeting-background-now')).text())
  }

  /** The background choices of the open menu: `Off` and the levels of the blur. */
  async backgrounds(): Promise<string[]> {
    await this.#openBackgrounds()
    return (await this.elementBy(testId('inlay-meeting-background')).texts()).map(oneLine)
  }

  /** The background choice that is in use, in the open menu, or null. */
  async background(): Promise<string | null> {
    await this.#openBackgrounds()
    for (const choice of await this.elementBy(testId('inlay-meeting-background')).all()) {
      if ((await choice.attribute('aria-checked')) === 'true') return oneLine(await choice.text())
    }
    return null
  }

  /** Chooses the background `name` of the open menu. */
  async chooseBackground(name: string): Promise<void> {
    await this.#openBackgrounds()
    const choices = this.elementBy(testId('inlay-meeting-background'))
    const names = (await choices.texts()).map(oneLine)
    await choices.nth(names.indexOf(name)).click()
  }

  /** Presses "Try again" in the note of a blur that did not start. */
  async retryBackground(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-effect-retry')).click()
  }

  /** Closes the open menu with the Escape key. */
  async closeMenu(): Promise<void> {
    await this.elementBy(role('menu')).first().press('Escape')
  }

  /** The caption on the video: the name of the speaker and the line, or null. */
  async caption(): Promise<string | null> {
    const text = await textOrNull(this.elementBy(testId('inlay-meeting-caption')))
    return text === null ? null : oneLine(text)
  }

  /** The stage of the call: `window`, `full` (full screen) or `floating` (picture-in-picture). */
  async stage(): Promise<string | null> {
    return this.self.attribute('data-stage')
  }

  /** The names of the items of the open menu that the user cannot choose now. */
  async disabledMenuItems(): Promise<string[]> {
    const names: string[] = []
    for (const item of await this.elementBy(testId('inlay-meeting-menu-item')).all()) {
      if ((await item.attribute('aria-disabled')) === 'true') names.push(oneLine(await item.text()))
    }
    return names
  }

  /** The names of the items of the open menu, in order. */
  async menuItems(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-menu-item')).texts()).map(oneLine)
  }

  /** Chooses the item `name` of the open menu. */
  async chooseMenuItem(name: string): Promise<void> {
    const items = this.elementBy(testId('inlay-meeting-menu-item'))
    const names = (await items.texts()).map(oneLine)
    await items.nth(names.indexOf(name)).click()
  }

  /** The note that says that the own tile is hidden, or null. */
  async selfHidden(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-self-hidden-text')))
  }

  /** Brings the own tile back, with the button of the note. */
  async showSelf(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-self-show')).click()
  }

  /** The name of each tile that has the pin of the user. */
  async pinned(): Promise<string[]> {
    return this.#tilesWith('data-pinned', 'true')
  }

  /** The number of controls that have an icon. */
  async controlIcons(): Promise<number> {
    return this.elementBy(testId('inlay-meeting-control-icon')).count()
  }

  /** The name of the button that has the focus, or null. */
  async focusedControl(): Promise<string | null> {
    for (const button of await this.elementBy(role('button')).all()) {
      if ((await elementOf(button)) !== document.activeElement) continue
      // A control with an icon only has its name in `aria-label`.
      return oneLine(await button.text()) || (await button.attribute('aria-label'))
    }
    return null
  }

  async microphoneMuted(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-mute')))
  }

  async cameraOff(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-camera-off')))
  }

  async sharing(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-share')))
  }

  async speakerView(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-layout')))
  }

  /** True when the view has a screen share control. */
  async canShare(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-meeting-share')).count()) > 0
  }

  async toggleMicrophone(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-mute')).click()
  }

  async toggleCamera(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-camera-off')).click()
  }

  async toggleShare(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-share')).click()
  }

  async toggleSpeakerView(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-layout')).click()
  }

  /** Presses `key` (for example `Tab`) on the control with the name `name`. */
  async pressOn(name: string, key: string): Promise<void> {
    await this.elementBy(role('button', { name })).press(key)
  }

  async leave(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-leave')).click()
  }

  /** The text that says that the words of the user go into the transcript, or null. */
  async transcribing(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-transcribing')))
  }

  /** The text of the mute request of a host, or null. */
  async muteRequest(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-mute-request-text')))
  }

  /** Mutes, as the request of the host asks. */
  async acceptMuteRequest(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-mute-request-accept')).click()
  }

  async dismissMuteRequest(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-mute-request-dismiss')).click()
  }
}

/**
 * `<Inlay::MeetingPanel>`: the side panel of a meeting: chat, hands, reactions, agenda,
 * documents and transcript. `state()` is the open tab: `chat`, `hands`, `reactions`, `agenda`,
 * `documents` or `transcript`.
 */
@Harness({ host: testId('inlay-meeting-panel') })
export class MeetingPanelHarness extends InlayHarness {
  /** The names of the tabs. */
  async tabs(): Promise<string[]> {
    return (await this.elementBy(role('tab')).texts()).map(oneLine)
  }

  /** Opens the tab with the name `name`. */
  async open(name: string): Promise<void> {
    await this.elementBy(role('tab', { name })).click()
  }

  /** Presses `key` (for example `ArrowRight`) on the tab with the name `name`. */
  async pressOnTab(name: string, key: string): Promise<void> {
    await this.elementBy(role('tab', { name })).press(key)
  }

  /**
   * True when each part of the panel is inside the width of its parent element, and each tab is
   * inside the tab list. So no part is cut off or on top of an other part on a narrow screen.
   */
  async fits(): Promise<boolean> {
    const host = await elementOf(this.self)
    const box = (host.parentElement ?? host).getBoundingClientRect()
    const inWidth = [host, ...host.querySelectorAll('*')].every(element => {
      const part = element.getBoundingClientRect()
      return part.width === 0 || (part.left >= box.left - 1 && part.right <= box.right + 1)
    })
    const list = host.querySelector('[role="tablist"]')?.getBoundingClientRect()
    const tabsInList = [...host.querySelectorAll('[role="tab"]')].every(tab => {
      const part = tab.getBoundingClientRect()
      return list !== undefined && part.top >= list.top - 1 && part.bottom <= list.bottom + 1
    })
    return inWidth && tabsInList
  }

  /**
   * True when a person can scroll to the last item of the open tab, and each other control of the
   * tab stays inside the height of the parent element. So a low panel hides nothing.
   */
  async scrollsToEnd(): Promise<boolean> {
    const host = await elementOf(this.self)
    const bottom = (host.parentElement ?? host).getBoundingClientRect().bottom + 1
    const last = [...host.querySelectorAll('[role="tabpanel"] li')].at(-1)
    if (!last) return false
    let scroller = last.parentElement
    while (
      scroller &&
      scroller !== host &&
      !/auto|scroll/u.test(getComputedStyle(scroller).overflowY)
    )
      scroller = scroller.parentElement
    if (!scroller || scroller === host || scroller.scrollHeight <= scroller.clientHeight)
      return false
    const list = scroller
    const before = list.scrollTop
    list.scrollTop = list.scrollHeight
    const end = list.getBoundingClientRect().bottom + 1
    const reached = last.getBoundingClientRect().bottom <= end && end <= bottom + 1
    list.scrollTop = before
    const controls = [...host.querySelectorAll('[role="tabpanel"] :is(button, input)')]
    return (
      reached &&
      controls.every(
        control => list.contains(control) || control.getBoundingClientRect().bottom <= bottom,
      )
    )
  }

  /** The text of the live region for the screen reader: the newest message or hand. */
  async announcement(): Promise<string> {
    return oneLine(await this.elementBy(testId('inlay-meeting-announce')).text())
  }

  /** The text that an empty list shows, or null. */
  async empty(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-empty')))
  }

  // The chat.

  /** Each message as `name: text`. */
  async messages(): Promise<string[]> {
    const names = await this.elementBy(testId('inlay-meeting-chat-name')).texts()
    const texts = await this.elementBy(testId('inlay-meeting-chat-text')).texts()
    return names.map((name, index) => `${oneLine(name)}: ${oneLine(texts[index] ?? '')}`)
  }

  /** The open button of each message about a document. */
  async cardButtons(): Promise<string[]> {
    const texts = await this.elementBy(testId('inlay-meeting-chat-document')).texts()
    return texts.map(text => text.trim())
  }

  /** Opens the document of the first message about a document. */
  async openCard(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-chat-document')).click()
  }

  /** The text of each link of the chat. */
  async links(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-chat-link')).texts()
  }

  /** The address of the first link of the chat, or null. */
  async linkAddress(): Promise<string | null> {
    const link = this.elementBy(testId('inlay-meeting-chat-link'))
    return (await link.count()) === 0 ? null : link.attribute('href')
  }

  /** The preview cards of the links, each as `site: title`. */
  async previews(): Promise<string[]> {
    const sites = await this.elementBy(testId('inlay-meeting-chat-preview-site')).texts()
    const titles = await this.elementBy(testId('inlay-meeting-chat-preview-title')).texts()
    return titles.map((title, index) => `${oneLine(sites[index] ?? '')}: ${oneLine(title)}`)
  }

  /** Types `text` in the message field. */
  async type(text: string): Promise<void> {
    await this.elementBy(testId('inlay-meeting-chat-input')).fill(text)
  }

  /** The name of the send control. It is an icon, so the name is not in its text. */
  async sendName(): Promise<string> {
    return (await this.elementBy(testId('inlay-meeting-chat-send')).attribute('aria-label')) ?? ''
  }

  /** Types `text` and sends it with the send button. */
  async send(text: string): Promise<void> {
    await this.type(text)
    await this.elementBy(testId('inlay-meeting-chat-send')).click()
  }

  /** Presses `key` on the message field (for example `Enter`). */
  async pressOnMessage(key: string): Promise<void> {
    await this.elementBy(testId('inlay-meeting-chat-input')).press(key)
  }

  /** The text in the message field. */
  async draft(): Promise<string> {
    return this.elementBy(testId('inlay-meeting-chat-input')).inputValue()
  }

  /** The problem text of the message field, or null. */
  async messageProblem(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-chat-problem')))
  }

  // The transcript (WI-B15).

  /** The text that says that the meeting writes a transcript, or null when it is off. */
  async transcriptNotice(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-transcript-notice')))
  }

  /** Each line of the transcript as `name: text`. */
  async transcript(): Promise<string[]> {
    const names = await this.elementBy(testId('inlay-meeting-transcript-name')).texts()
    const texts = await this.elementBy(testId('inlay-meeting-transcript-text')).texts()
    return names.map((name, index) => `${oneLine(name)}: ${oneLine(texts[index] ?? '')}`)
  }

  /** True when the user has the switch of the transcript: a host or a co-host. */
  async canSetTranscript(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-meeting-transcript-switch')).count()) > 0
  }

  /** Turns the transcript on or off, as a host. */
  async toggleTranscript(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-transcript-switch')).click()
  }

  /** The text of the switch of the transcript: `Record` or `Stop`. */
  async transcriptSwitch(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-transcript-switch')))
  }

  /** The text that the engine of the user hears now, before it is a line, or null. */
  async hearing(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-transcript-hearing')))
  }

  /** The text that says that the words of the user are not in the transcript, or null. */
  async transcriptProblem(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-transcript-problem')))
  }

  /** Copies the transcript as text. */
  async copyTranscript(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-transcript-copy')).click()
  }

  // Hands.

  /** The names of the people with a raised hand, in order. */
  async hands(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-hand')).texts()).map(oneLine)
  }

  /** True when the hand of the user is up. */
  async handRaised(): Promise<boolean> {
    return pressed(this.elementBy(testId('inlay-meeting-raise-hand')))
  }

  /** Raises or lowers the hand of the user. */
  async toggleHand(): Promise<void> {
    await this.elementBy(testId('inlay-meeting-raise-hand')).click()
  }

  // Reactions.

  /** The names of the reaction buttons. */
  async reactionButtons(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-react')).map(async button =>
      String(await button.attribute('aria-label')),
    )
  }

  /** Sends the reaction with the name `name`. */
  async react(name: string): Promise<void> {
    await this.elementBy(label(name)).click()
  }

  /** The reactions that show now, as `name: reaction`. */
  async reactions(): Promise<string[]> {
    return this.elementBy(testId('inlay-meeting-reaction')).map(async reaction =>
      String(await reaction.attribute('aria-label')),
    )
  }

  // The agenda.

  /** Each item as `[x] title` or `[ ] title`. */
  async agenda(): Promise<string[]> {
    const done = await this.elementBy(testId('inlay-meeting-agenda-item')).map(
      async item => (await item.attribute('data-done')) === 'true',
    )
    const titles = await this.elementBy(testId('inlay-meeting-agenda-title')).texts()
    return titles.map((title, index) => `${done[index] ? '[x]' : '[ ]'} ${oneLine(title)}`)
  }

  /** Adds the item `title` with the add form. */
  async addItem(title: string): Promise<void> {
    await this.elementBy(testId('inlay-meeting-agenda-input')).fill(title)
    await this.elementBy(testId('inlay-meeting-agenda-add')).click()
  }

  /** Checks or unchecks the item `title`. */
  async check(title: string): Promise<void> {
    await this.elementBy(role('checkbox', { name: title })).click()
  }

  /**
   * Does the action `name` of the row of `title`. A device with no pointer has no buttons in the
   * row, but one menu.
   */
  async #agendaAction(title: string, name: string): Promise<void> {
    const button = this.elementBy(role('button', { name }))
    if ((await button.count()) > 0) return button.click()
    const titles = await this.elementBy(testId('inlay-meeting-agenda-title')).texts()
    await this.elementBy(testId('inlay-meeting-agenda-menu'))
      .nth(titles.map(oneLine).indexOf(title))
      .click()
    await InlayHarness.at(this._env, role('menuitem', { name })).self.click()
  }

  async remove(title: string): Promise<void> {
    await this.#agendaAction(title, `Remove ${title}`)
  }

  async moveUp(title: string): Promise<void> {
    await this.#agendaAction(title, `Move ${title} up`)
  }

  async moveDown(title: string): Promise<void> {
    await this.#agendaAction(title, `Move ${title} down`)
  }

  // The documents (WI-B4).

  /** The titles of the documents that are open in the meeting, in order. */
  async documents(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-document-title')).texts()).map(oneLine)
  }

  /** Opens the document `title` with its open button. */
  async openDocument(title: string): Promise<void> {
    await this.elementBy(role('button', { name: `Open ${title}` })).click()
  }

  /** Presents the document `title` to the others. */
  async present(title: string): Promise<void> {
    await this.elementBy(role('button', { name: `Present ${title}` })).click()
  }

  /** The titles of the documents that a person presents now: zero or one. */
  async presenting(): Promise<string[]> {
    const rows = this.elementBy(testId('inlay-meeting-document'))
    const marks = await rows.map(row => row.attribute('data-presenting'))
    const titles = await this.documents()
    return titles.filter((_, index) => marks[index] === 'true')
  }

  /** False when the open button of the document `title` is disabled. */
  async canOpen(title: string): Promise<boolean> {
    return this.elementBy(role('button', { name: `Open ${title}` })).isEnabled()
  }

  /** False when the present button of the document `title` is disabled. */
  async canPresent(title: string): Promise<boolean> {
    return this.elementBy(role('button', { name: `Present ${title}` })).isEnabled()
  }

  /** True when the panel has a control with "Follow" in its name. The panel has none. */
  async hasFollow(): Promise<boolean> {
    const names = await this.elementBy(role('button')).texts()
    return names.some(name => /follow/iu.test(name))
  }

  /** For example `4 items · 45 min`, or null when no item has minutes. */
  async agendaSummary(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-agenda-summary')))
  }

  /** The minutes of each agenda item that has minutes, for example `10 min`. */
  async agendaMinutes(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-meeting-agenda-minutes')).texts()).map(oneLine)
  }

  /** The title of the item with the mark "Now": the first item that is not done. */
  async currentItem(): Promise<string | null> {
    const items = this.elementBy(testId('inlay-meeting-agenda-item'))
    const current = await items.map(item => item.attribute('data-current'))
    const titles = (await this.elementBy(testId('inlay-meeting-agenda-title')).texts()).map(oneLine)
    return titles[current.indexOf('true')] ?? null
  }
}

/** `<Inlay::MeetingHeader>`: the top of a room, with the brand, the title and the time. */
@Harness({ host: testId('inlay-meeting-header') })
export class MeetingHeaderHarness extends InlayHarness {
  async brand(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-brand')))
  }

  async title(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-title')))
  }

  /** For example `Thu Jan 14, 10:00 to 10:45 AM Eastern`. */
  async when(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-when')))
  }

  /** For example `32 min left`, or null before and after the meeting. */
  async left(): Promise<string | null> {
    return textOrNull(this.elementBy(testId('inlay-meeting-left')))
  }
}
