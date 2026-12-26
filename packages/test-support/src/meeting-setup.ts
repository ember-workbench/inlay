import { Harness, label, role, testId } from '@harnessed-ts/core'
import type { Query } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** Text on one line: each run of white space is one space. */
const oneLine = (text: string) => text.replace(/\s+/gu, ' ').trim()

/** The texts of each match of `query`, each on one line. */
async function lines(query: Query): Promise<string[]> {
  return (await query.texts()).map(oneLine)
}

/**
 * `<Inlay::MeetingSetup>`: the meeting setup page. `state()` is `draft`, `opening`, `open` or
 * `failed`.
 * The interview, the form, the livery card, the preview of the guest and the theme file.
 */
@Harness({ host: testId('inlay-meeting-setup') })
export class MeetingSetupHarness extends InlayHarness {
  #text(id: string): Promise<string> {
    return this.elementBy(testId(id)).first().text().then(oneLine)
  }

  /** Waits until `done` gives true. The page does some work after an event, for example a read. */
  async #until(done: () => Promise<boolean>, what: string, ms = 5000): Promise<void> {
    const end = Date.now() + ms
    while (!(await done())) {
      if (Date.now() > end) throw new Error(`The setup page did not ${what} in ${ms} ms.`)
      await new Promise(resolve => setTimeout(resolve, 20))
    }
  }

  // The mode.

  /** `agent` or `hand`. */
  async mode(): Promise<string | null> {
    return this.self.attribute('data-mode')
  }

  /** True when the page has the switch between the agent and the form by hand. */
  async hasModeSwitch(): Promise<boolean> {
    return (await this.elementBy(role('group', { name: 'How to set up the meeting' })).count()) > 0
  }

  /** Chooses `With the agent` or `By hand`. */
  async chooseMode(name: 'With the agent' | 'By hand'): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** True when the interview shows. */
  async hasInterview(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-interview')).count()) > 0
  }

  /** True when the form shows. With the agent, the page does not show the form. */
  /** True when the header shows the Inlay brand. With `@onBack`, it shows Back in its place. */
  async hasBrand(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-brand-mark')).count()) > 0
  }

  /** True when Back of the bar can be clicked. It is off while the room opens. */
  async canLeave(): Promise<boolean> {
    return this.elementBy(testId('inlay-setup-leave')).isEnabled()
  }

  /** Clicks Back of the header: it leaves the setup page. */
  async leave(): Promise<void> {
    await this.elementBy(testId('inlay-setup-leave')).click()
  }

  async hasForm(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-form')).count()) > 0
  }

  /** With the agent: `talk` (the interview) or `check` (the meeting and the preview). */
  async step(): Promise<string | null> {
    return this.self.attribute('data-step')
  }

  /** "Check the meeting": the meeting and the preview of the guest, in place of the interview. */
  async checkMeeting(): Promise<void> {
    await this.elementBy(testId('inlay-setup-review')).click()
  }

  /** True when "Check the meeting" is the main action: the meeting has what the room needs. */
  async reviewIsMain(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-review')).attribute('data-ready')) === 'true'
  }

  /** "Back to the conversation", from the check step. */
  async backToConversation(): Promise<void> {
    await this.elementBy(testId('inlay-setup-back')).click()
  }

  // The interview.

  /** What the room still needs: `Still needed: the time and the agenda`, or `Ready to check`. */
  async progress(): Promise<string> {
    return this.#text('inlay-setup-progress')
  }

  /** What the agent does now, for example `Reading example.com`, or empty. */
  async agentStatus(): Promise<string> {
    return this.#text('inlay-setup-agent-status')
  }

  /** Waits until the agent shows what it does, and gives it. */
  async shownAgentStatus(): Promise<string> {
    await this.#until(async () => (await this.agentStatus()) !== '', 'show a status')
    return this.agentStatus()
  }

  /** Waits until the agent has finished its message. */
  async agentDone(): Promise<void> {
    await this.#until(async () => !(await this.busy()), 'finish the message')
  }

  /** True when the agent works on a message: the page does not take another one. */
  async busy(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-interview')).attribute('data-busy')) === 'true'
  }

  /** One word for what happens now beside the heading (`Working`, `Listening`), or empty. */
  async activity(): Promise<string> {
    const activity = this.elementBy(testId('inlay-setup-activity'))
    return (await activity.count()) > 0 ? oneLine(await activity.first().text()) : ''
  }

  /** The steps of the agent, as `text` and `done`, in order. */
  async steps(): Promise<{ text: string; done: boolean }[]> {
    const steps = this.elementBy(testId('inlay-setup-step'))
    const texts = await lines(this.elementBy(testId('inlay-setup-step-text')))
    const done = await steps.map(step => step.attribute('data-done'))
    return texts.map((text, index) => ({ text, done: done[index] === 'true' }))
  }

  /** Waits until the page shows the step `text`. */
  async shownStep(text: string): Promise<void> {
    await this.#until(
      async () => (await this.steps()).some(step => step.text === text),
      `show the step "${text}"`,
    )
  }

  /** True when "Stop" shows: the agent works and can stop. */
  async canStop(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-stop')).count()) > 0
  }

  /** "Stop": stops the turn of the agent. */
  async stop(): Promise<void> {
    await this.elementBy(testId('inlay-setup-stop')).click()
  }

  /** True when "New reply" shows: new text came while the person had scrolled up. */
  async hasNewReply(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-new-reply')).count()) > 0
  }

  /** "New reply": goes to the end of the conversation. */
  async toLatest(): Promise<void> {
    await this.elementBy(testId('inlay-setup-new-reply')).click()
  }

  // Talk (ADR 0012).

  /** True when the composer has "Talk to the agent". */
  async canTalk(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-talk')).count()) > 0
  }

  /** "Talk to the agent": starts the microphone, and waits until it listens or fails. */
  async talk(): Promise<void> {
    await this.elementBy(testId('inlay-setup-talk')).click()
    await this.#until(
      async () => !['starting', null].includes(await this.voiceState()),
      'start the microphone',
    )
  }

  /** `listening`, `working`, `speaking`, `failed`, `off`, or null before the first "Talk". */
  async voiceState(): Promise<string | null> {
    return this.self.attribute('data-voice')
  }

  /** Waits until the voice is in `state`. */
  async voiceIn(state: string): Promise<void> {
    await this.#until(async () => (await this.voiceState()) === state, `be ${state}`)
  }

  /** The line under the big button of "Talk". */
  async voiceLine(): Promise<string> {
    return this.#text('inlay-setup-voice-line')
  }

  /** Where the voice goes, for example `Your voice goes to the transcript server of this site.` */
  async voiceAudio(): Promise<string> {
    return this.#text('inlay-setup-voice-audio')
  }

  /** What the big button does now: `Mute` or `Unmute`. */
  async orbLabel(): Promise<string | null> {
    return this.elementBy(testId('inlay-setup-voice-orb')).attribute('aria-label')
  }

  /** What the Stop button does now: `Stop the agent`, `Skip the rest`, or empty without it. */
  async stopLabel(): Promise<string> {
    const stop = this.elementBy(testId('inlay-setup-voice-stop'))
    return (await stop.count()) > 0 ? oneLine(await stop.first().text()) : ''
  }

  /** Selects the Stop button of "Talk". */
  async pressStop(): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-stop')).click()
  }

  /** Selects the big button of "Talk". */
  async pressOrb(): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-orb')).click()
  }

  /** The words of the person since the last message, while the page listens, or empty. */
  async hearing(): Promise<string> {
    const hearing = this.elementBy(testId('inlay-setup-hearing'))
    return (await hearing.count()) > 0 ? oneLine(await hearing.first().text()) : ''
  }

  /** True when "Read replies aloud" is on. */
  async readsAloud(): Promise<boolean> {
    return (
      (await this.elementBy(testId('inlay-setup-voice-read')).attribute('aria-pressed')) === 'true'
    )
  }

  /** Turns "Read replies aloud" on or off. */
  async toggleReadAloud(): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-read')).click()
  }

  /** The number of bars of the level around the big button. */
  async voiceBarCount(): Promise<number> {
    return this.elementBy(testId('inlay-setup-voice-bar')).count()
  }

  /** True while the bars make the slow wave of an agent that works. */
  async barsWave(): Promise<boolean> {
    return (
      (await this.elementBy(testId('inlay-setup-voice-bars')).attribute('data-working')) === 'true'
    )
  }

  /** The level that the bars show now, from 0 to 1. */
  async voiceLevel(): Promise<number> {
    return Number(await this.elementBy(testId('inlay-setup-voice-bars')).attribute('data-level'))
  }

  /** The names of the microphones in the menu of "Talk", or empty while the menu is not there. */
  async microphones(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-setup-voice-microphone-option')).texts()).map(
      oneLine,
    )
  }

  /** Chooses the microphone with this name in the menu of "Talk". */
  async chooseMicrophone(name: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-microphone')).selectOption(name)
  }

  /** The text under the big button about the microphone, for example while it is paused. */
  async microphoneNote(): Promise<string> {
    const note = this.elementBy(testId('inlay-setup-voice-paused'))
    return (await note.count()) > 0 ? oneLine(await note.first().text()) : ''
  }

  /** The names of the voices that can read the replies, or empty with one voice. */
  async voices(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-setup-voice-voice-option')).texts()).map(oneLine)
  }

  /** Chooses the voice with this name. */
  async chooseVoice(name: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-voice')).selectOption(name)
  }

  /** "Type instead": ends "Talk", and shows the composer again. */
  async endVoice(): Promise<void> {
    await this.elementBy(testId('inlay-setup-voice-end')).click()
  }

  /** True when the bar of "Talk" shows in place of the composer. */
  async hasVoiceBar(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-voice')).count()) > 0
  }

  /** Why "Talk" failed, or empty. */
  async voiceError(): Promise<string> {
    const error = this.elementBy(testId('inlay-setup-voice-error'))
    return (await error.count()) > 0 ? oneLine(await error.first().text()) : ''
  }

  /** Adds images to the next message, as "Add an image" does, and waits until the page read them. */
  async attachImages(files: File | File[]): Promise<void> {
    const shown = async () =>
      (await this.elementBy(testId('inlay-setup-attachment')).count()) +
      (await this.elementBy(testId('inlay-setup-image-error')).count())
    const before = await shown()
    await this.elementBy(testId('inlay-setup-image')).upload(files)
    await this.#until(async () => (await shown()) !== before, 'read the image')
  }

  /** The names of the images of the next message. */
  async attachments(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-attachment-name')))
  }

  /** Removes the image `name` from the next message. */
  async removeAttachment(name: string): Promise<void> {
    await this.elementBy(role('button', { name: `Remove ${name}` })).click()
  }

  /** Why the last image was not taken, or empty. */
  async imageError(): Promise<string> {
    const error = this.elementBy(testId('inlay-setup-image-error'))
    return (await error.count()) > 0 ? oneLine(await error.first().text()) : ''
  }

  /** The names of the images of each message of the person that had images, one line each. */
  async attachedTo(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-attached')))
  }

  /** Each text of the agent, in order: the questions and the notes. */
  async agentTexts(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-agent')))
  }

  /** The last text of the agent. */
  async lastAgentText(): Promise<string> {
    return (await this.agentTexts()).at(-1) ?? ''
  }

  /** Each answer of the person, in order. */
  async answers(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-answer')))
  }

  /**
   * The summary of the meeting, a line for each row: `Name Q1 planning`, `When Thursday, ...`,
   * `Agenda ...`, `Documents ...`, `Colours ...`. The interview shows it after an answer that
   * filled a field, and the check step shows it.
   */
  async summary(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-summary-row')))
  }

  /** The agenda items of the summary, as `title N min`. */
  async summaryItems(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-summary-item')))
  }

  /** The documents of the summary, as `Kind: title New` or `Kind: title Linked`. */
  async summaryDocuments(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-summary-document')))
  }

  /** Types `text` in the composer and sends it, with the images of the next message. */
  async send(text: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-composer')).fill(text)
    await this.elementBy(testId('inlay-setup-send')).click()
  }

  /** Sends `text`, and waits until the agent has finished its reply. */
  async answer(text: string): Promise<void> {
    await this.send(text)
    await this.agentDone()
  }

  /** Selects the sample drop `name`, for example `Acme Legal`. */
  async pickSample(name: string): Promise<void> {
    await this.elementBy(role('button', { name: new RegExp(name) })).click()
  }

  /** The name of the sample drop that is selected, or null. */
  async sample(): Promise<string | null> {
    const samples = this.elementBy(testId('inlay-setup-sample'))
    const pressed = await samples.map(sample => sample.attribute('aria-pressed'))
    const names = await samples.map(sample => sample.attribute('data-test-inlay-setup-sample'))
    return names[pressed.indexOf('true')] ?? null
  }

  // The form.

  async name(): Promise<string> {
    return this.elementBy(testId('inlay-setup-name')).inputValue()
  }

  async fillName(name: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-name')).fill(name)
  }

  async date(): Promise<string> {
    return this.elementBy(testId('inlay-setup-date')).inputValue()
  }

  async fillDate(date: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-date')).fill(date)
  }

  async start(): Promise<string> {
    return this.elementBy(testId('inlay-setup-start')).inputValue()
  }

  async fillStart(start: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-start')).fill(start)
  }

  /** The length, as the picker shows it: `45 minutes`. */
  async length(): Promise<string> {
    return this.#chosen('inlay-setup-length')
  }

  /** Chooses the length `label`, for example `60 minutes`. */
  async chooseLength(label: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-length')).selectOption(label)
  }

  /** The time zone, as the field shows it: `Eastern, New York`. */
  async zone(): Promise<string> {
    return this.elementBy(testId('inlay-setup-zone')).inputValue()
  }

  /** Searches for a time zone, for example `Edmonton`, and chooses the first one. */
  async chooseZone(search: string): Promise<void> {
    const field = this.elementBy(testId('inlay-setup-zone'))
    // The list is in the top layer, so it is not in the host of this harness.
    const options = InlayHarness.at(this._env, testId('inlay-setup-zone-option')).self
    await field.click()
    await field.fill(search)
    await this.#until(async () => (await options.count()) > 0, 'show the time zones')
    const names = await options.texts()
    await options.nth(names.findIndex(name => name.includes(search))).click()
  }

  /** True when the form says that the time zone comes from this computer. */
  async zoneComesFromComputer(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-zone-hint')).count()) > 0
  }

  async #chosen(id: string): Promise<string> {
    const select = this.elementBy(testId(id))
    const [value] = await select.selectedOptions()
    const options = this.elementBy(testId(`${id}-option`))
    const values = await options.map(option => option.attribute('value'))
    const labels = await options.texts()
    return oneLine(labels[values.indexOf(value ?? null)] ?? '')
  }

  /** Each agenda item as `title, N min`. */
  async agenda(): Promise<string[]> {
    const titles = await lines(this.elementBy(testId('inlay-setup-item-title')))
    const minutes = await lines(this.elementBy(testId('inlay-setup-item-minutes')))
    return titles.map((title, index) => `${title}, ${minutes[index] ?? ''}`)
  }

  /** For example `45 of 45 min planned`, or `50 of 45 min, 5 over`. */
  async total(): Promise<string> {
    return this.#text('inlay-setup-total')
  }

  /** The fit of the agenda: `fits`, `over` or `free`. */
  async fit(): Promise<string | null> {
    return this.elementBy(testId('inlay-setup-total')).attribute('data-fit')
  }

  /** Adds the agenda item `title`, with 5 minutes. */
  async addAgendaItem(title: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-item-input')).fill(title)
    await this.elementBy(testId('inlay-setup-item-add')).click()
  }

  /** Clicks the button `Remove the agenda item <title>`. */
  async removeAgendaItem(title: string): Promise<void> {
    await this.#remove('inlay-setup-item-remove', `Remove the agenda item ${title}`)
  }

  /** Clicks the remove button of the list `id` that has the name `name`. */
  async #remove(id: string, name: string): Promise<void> {
    const [button] = await this.elementBy(testId(id)).filter(
      async query => (await query.attribute('aria-label')) === name,
    )
    if (!button) throw new Error(`There is no "${name}" button.`)
    await button.click()
  }

  /** Each document as `Kind title, linked` or `Kind title, new`. */
  async documents(): Promise<string[]> {
    const kinds = await lines(this.elementBy(testId('inlay-setup-document-kind')))
    const titles = await lines(this.elementBy(testId('inlay-setup-document-title')))
    const froms = await lines(this.elementBy(testId('inlay-setup-document-from')))
    return titles.map((title, index) => `${kinds[index] ?? ''} ${title}, ${froms[index] ?? ''}`)
  }

  /** Adds a new, empty document of the kind `kind` (for example `Sheet`). */
  async addDocument(kind: string, title: string): Promise<void> {
    await this.elementBy(label('Kind of the new document')).selectOption(kind)
    await this.elementBy(testId('inlay-setup-document-input')).fill(title)
    await this.elementBy(testId('inlay-setup-document-add')).click()
  }

  /** True when the form can take one more document (`@maxDocuments`). */
  async canAddDocument(): Promise<boolean> {
    return this.elementBy(testId('inlay-setup-document-add')).isEnabled()
  }

  /** The note on the most documents of a room, or null when the form can take more. */
  async documentLimit(): Promise<string | null> {
    const note = this.elementBy(testId('inlay-setup-document-limit'))
    return (await note.count()) > 0 ? oneLine(await note.text()) : null
  }

  /** True when the form can link an existing document: the page has a library. */
  async hasLinkControl(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-link-input')).count()) > 0
  }

  /** The documents that the form can link, as `Kind: title`. */
  async linkOptions(): Promise<string[]> {
    return lines(this.elementBy(testId('inlay-setup-link-option')))
  }

  /** Links the existing document `label` (`Kind: title`), as "Linked". */
  async linkDocument(label: string): Promise<void> {
    await this.elementBy(testId('inlay-setup-link-input')).selectOption(label)
    await this.elementBy(testId('inlay-setup-link-add')).click()
  }

  /** Clicks the button `Remove the document <title>`. */
  async removeDocument(title: string): Promise<void> {
    await this.#remove('inlay-setup-document-remove', `Remove the document ${title}`)
  }

  // The look: one line, and its fields after Change.

  /** The look, as its line says it: `Inlay default`, or the brand. */
  async look(): Promise<string> {
    return this.#text('inlay-setup-look')
  }

  /** True when the fields of the look show. */
  async lookIsOpen(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-look-panel')).count()) > 0
  }

  /** Clicks Change, or Close when the fields show. */
  async toggleLook(): Promise<void> {
    await this.elementBy(testId('inlay-setup-look-change')).click()
  }

  async #openLook(): Promise<void> {
    if (!(await this.lookIsOpen())) await this.toggleLook()
  }

  /** Opens the look with its other choices: the two other colours, the corners, the font. */
  async #openMore(): Promise<void> {
    await this.#openLook()
    const more = this.elementBy(testId('inlay-setup-look-more'))
    if ((await more.attribute('open')) !== null) return
    await this.elementBy(testId('inlay-setup-look-more-title')).click()
  }

  /** The five colour tokens, in order: accent, text on accent, background, text, tile. */
  async tokens(): Promise<string[]> {
    await this.#openLook()
    const inputs = this.elementBy(testId('inlay-setup-colour'))
    const keys = await inputs.map(input => input.attribute('data-test-inlay-setup-colour'))
    const values = await inputs.map(input => input.inputValue())
    return ['accent', 'accentForeground', 'background', 'foreground', 'tile'].map(
      key => values[keys.indexOf(key)] ?? '',
    )
  }

  /** The corners, as the picker shows them: `Slight, 3 px`. */
  async corners(): Promise<string> {
    await this.#openMore()
    return this.#chosen('inlay-setup-corners')
  }

  async chooseCorners(label: string): Promise<void> {
    await this.#openMore()
    await this.elementBy(testId('inlay-setup-corners')).selectOption(label)
  }

  /** The font, as the picker shows it: `Georgia, serif`. */
  async font(): Promise<string> {
    await this.#openMore()
    return this.#chosen('inlay-setup-font')
  }

  async chooseFont(label: string): Promise<void> {
    await this.#openMore()
    await this.elementBy(testId('inlay-setup-font')).selectOption(label)
  }

  /** The brand name of the livery. */
  async brandName(): Promise<string> {
    await this.#openLook()
    return this.elementBy(testId('inlay-setup-brand-input')).inputValue()
  }

  async fillBrand(brand: string): Promise<void> {
    await this.#openLook()
    await this.elementBy(testId('inlay-setup-brand-input')).fill(brand)
  }

  /** Pastes `text` in the hex code field, and uses the codes. */
  async pasteColours(text: string): Promise<void> {
    await this.#openLook()
    const field = this.elementBy(testId('inlay-setup-paste'))
    if ((await field.count()) === 0) await this.elementBy(testId('inlay-setup-paste-open')).click()
    await field.fill(text)
    await this.elementBy(testId('inlay-setup-paste-use')).click()
  }

  /** Sets the colour of the label `name` (`Accent`, `Text on accent`, `Background`, ...). */
  async setColour(name: string, hex: string): Promise<void> {
    await this.#openMore()
    await this.elementBy(label(name)).fill(hex)
  }

  async resetLivery(): Promise<void> {
    await this.#openMore()
    await this.elementBy(testId('inlay-setup-reset')).click()
  }

  /** For example `English, 73 of 73 from the default catalog`. */
  async texts(): Promise<string> {
    await this.#openMore()
    return this.#text('inlay-setup-texts')
  }

  /** The contrast in words, for example `White on the main colour is easy to read, 11.5 to 1.` */
  async checks(): Promise<string[]> {
    await this.#openLook()
    return lines(this.elementBy(testId('inlay-setup-check')))
  }

  /** Each dropped colour and its role, as `#1e3a5f Accent: buttons and marks`. */
  async drops(): Promise<string[]> {
    await this.#openLook()
    return lines(this.elementBy(testId('inlay-setup-drop')))
  }

  // The preview of the guest.

  /** The brand that the guest sees, or null while the host named none. */
  async brand(): Promise<string | null> {
    const brand = this.elementBy(testId('inlay-setup-brand'))
    return (await brand.count()) === 0 ? null : oneLine(await brand.text())
  }

  async previewTitle(): Promise<string> {
    return this.#text('inlay-setup-room-title')
  }

  async when(): Promise<string> {
    return this.#text('inlay-setup-when')
  }

  /** For example `4 items, 45 min`. */
  async previewAgenda(): Promise<string> {
    return this.#text('inlay-setup-room-agenda')
  }

  /** The titles of the agenda of the preview, on one line. */
  async previewItems(): Promise<string> {
    return this.#text('inlay-setup-room-items')
  }

  /** The value of the custom property `name` on the preview, for example `--inlay-meeting-accent`. */
  async previewToken(name: string): Promise<string> {
    const style = (await this.elementBy(testId('inlay-setup-room')).attribute('style')) ?? ''
    const match = new RegExp(`${name}:\\s*([^;]+)`).exec(style)
    return match?.[1]?.trim() ?? ''
  }

  // The header.

  /** The one main action of the bar: `Check the meeting` or `Open the room`. */
  async mainAction(): Promise<string> {
    return this.#text('inlay-setup-main')
  }

  /** The name of the meeting in the bar, or `New meeting`. */
  async barName(): Promise<string> {
    return this.#text('inlay-setup-crumb')
  }

  /** The status of the room in the bar: `Draft`, `Opening`, `Open` or `Not open`. */
  async roomStatus(): Promise<string> {
    return this.#text('inlay-setup-status')
  }

  /** True when the bar has "Save the draft": the host gave `@onSaveDraft`. */
  async hasSaveDraft(): Promise<boolean> {
    return (await this.elementBy(testId('inlay-setup-save')).count()) > 0
  }

  /** True when "Open the room" can be clicked. */
  async canOpenRoom(): Promise<boolean> {
    return this.elementBy(testId('inlay-setup-open')).isEnabled()
  }

  async openRoom(): Promise<void> {
    await this.elementBy(testId('inlay-setup-open')).click()
  }

  /** The error after the room did not open, or empty. */
  async openError(): Promise<string> {
    const error = this.elementBy(testId('inlay-setup-open-error'))
    return (await error.count()) === 0 ? '' : this.#text('inlay-setup-open-error')
  }

  async saveDraft(): Promise<void> {
    await this.elementBy(testId('inlay-setup-save')).click()
  }
}
