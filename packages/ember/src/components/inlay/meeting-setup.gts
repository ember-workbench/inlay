import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { isDestroying } from '@ember/destroyable'
import { guidFor } from '@ember/object/internals'
import { htmlSafe } from '@ember/template'
import type { TOC } from '@ember/component/template-only'
import type { SafeString } from '@ember/template'
import type Owner from '@ember/owner'
import { Button, Combobox, Input, NativeSelect, Textarea } from '@ember-joinery/ember'
import {
  AGENT_IMAGE_TYPES,
  AGENT_LIMITS,
  browserZone,
  CONTRAST_LIMIT,
  contrast,
  DEFAULT_LIVERY,
  hasDefaultLook,
  ROOM_BRAND_LIMIT,
  timeZone,
  timeZones,
} from '@inlay-ts/core'
import type {
  AgentImage,
  AgentImageType,
  AudioPlace,
  Kind,
  Meeting,
  TimeZone,
  TranscriptionConfig,
} from '@inlay-ts/core'
import { mainColours } from '../../remote-setup-agent.ts'
import { SetupVoice } from '../../setup-voice.ts'
import { Mode, Room, SetupMachine, Step } from '../../setup-machine.ts'
import { browserSpeaker } from '../../speakers.ts'
import type { SetupSpeaker } from '../../setup-voice.ts'
import { deviceOptions, fillText, meetingTexts } from '../../meeting.ts'
import type { DeviceOption, MeetingDevices } from '../../meeting.ts'
import {
  dropRoles,
  missingText,
  LIVERY_FONTS,
  LIVERY_RADII,
  liveryFont,
  kindLabel,
  openRoom,
  SAMPLE_DROPS,
  SETUP_KINDS,
  SETUP_LENGTHS,
  SetupDraft,
  setupWhen,
  textsFromDefault,
} from '../../setup.ts'
import type {
  LibraryDocument,
  LiveryColour,
  MeetingPreset,
  SampleDrop,
  SetupAgent,
  SetupEntry,
} from '../../setup.ts'

export interface MeetingSetupSignature {
  Args: {
    /** The draft that the form and the interview write. A new, empty draft without it. */
    draft?: SetupDraft | undefined
    /**
     * The interview agent, for example `ScriptedSetupAgent`. Without it, the page has no
     * interview and no mode switch: the host fills the form by hand.
     */
    agent?: SetupAgent | undefined
    /**
     * The Inlay documents of the host that the meeting can link. The agent links from it, and
     * with it the form has a control that links an existing document.
     */
    library?: readonly LibraryDocument[] | undefined
    /** The heading level of "Set up the meeting": 1 (the default) for a page of its own. */
    level?: number | undefined
    /**
     * `light` (the default), `dark`, or `auto`: the colours follow the `color-scheme` of the host
     * page, as on the meet page.
     */
    appearance?: 'light' | 'dark' | 'auto' | undefined
    /** `agent` (the default) shows the interview; `hand` shows the form only. */
    mode?: 'agent' | 'hand' | undefined
    /** The id of the sample drop that shows as selected at the start. */
    sample?: string | undefined
    /** The address of the logo of the tenant. It is in the row of the look. */
    logo?: string | undefined
    /**
     * The most documents that the room keeps, for example 15 on a relay that keeps 16 documents
     * in a room with its meeting. At that count the form adds no document, and "Open the room"
     * waits until the meeting has no more than that. No limit without it.
     */
    maxDocuments?: number | undefined
    /** The line beside "Documents": what the room does with them. */
    documentsNote?: string | undefined
    /** The meeting that "Open the room" writes. */
    meeting?: Meeting | undefined
    /** The id of the host, for `Meeting.setup`. */
    user?: string | undefined
    /** Makes a new, empty Inlay document, and gives its id. */
    createDocument?:
      ((kind: Exclude<Kind, 'meeting'>, title: string) => Promise<string>) | undefined
    /** Makes the id of each record. `crypto.randomUUID` without it. */
    newId?: (() => string) | undefined
    /** Called after "Open the room" wrote the meeting, with the preset. */
    onOpenRoom?: ((preset: MeetingPreset) => void) | undefined
    /** Called by "Save the draft", with the preset. */
    onSaveDraft?: ((preset: MeetingPreset) => void) | undefined
    /**
     * The engines that make text from the voice of the host, in order, as for the call. With it
     * and `devices`, the interview has "Talk": the host talks to the agent (ADR 0012).
     */
    transcription?: TranscriptionConfig | readonly TranscriptionConfig[] | undefined
    /** The microphone of "Talk". With `enumerateDevices`, the host chooses the microphone. */
    devices?:
      | (Pick<MeetingDevices, 'getUserMedia'> & Partial<Pick<MeetingDevices, 'enumerateDevices'>>)
      | undefined
    /** The microphone that "Talk" opens first, for example the one of the start screen. */
    microphoneId?: string | undefined
    /** Called when the host chooses another microphone in "Talk", with its id. */
    onChooseMicrophone?: ((id: string) => void) | undefined
    /**
     * Reads the replies of the agent aloud in "Talk". Default: the speech of the browser. `null`:
     * the page reads nothing aloud.
     */
    speaker?: SetupSpeaker | null | undefined
    /**
     * The voices that the host can choose for the replies, in place of `speaker`. The first is
     * the default. With two or more, "Talk" has a voice menu.
     */
    speakers?:
      | readonly {
          label: string
          speaker: SetupSpeaker
          /** Where the text of the replies goes, for the line under the big button. */
          audio?: AudioPlace | undefined
        }[]
      | undefined
    /**
     * Called by Back. With it, the bar shows Back in place of the Inlay brand. A host page gives
     * its own brand in the `brand` block, so the page has one bar.
     */
    onBack?: (() => void) | undefined
  }
  Blocks: {
    /** The brand of the host page, at the start of the bar, so the page has one bar. */
    brand: []
    /** Controls of the host page at the end of the bar, for example its theme switch. */
    end: []
  }
  Element: HTMLElement
}

const css = (text: string): SafeString => htmlSafe(text)

// The colours of the setup page, as Joinery tokens in the scope of the page, and some of its own:
// `--raised` (the chosen mode), `--track` (behind the modes).
const LIGHT: Record<string, string> = {
  background: '#f4f7f8',
  foreground: '#172026',
  card: '#ffffff',
  'card-foreground': '#172026',
  primary: '#047857',
  'primary-foreground': '#ffffff',
  muted: '#f4f7f8',
  'muted-foreground': '#51606a',
  accent: '#e6f2ee',
  'accent-foreground': '#047857',
  border: '#dfe6ea',
  input: '#b9c6cc',
  ring: '#047857',
  raised: '#ffffff',
  track: '#e1e8ec',
  'warn-bg': '#fbf1dd',
  'warn-fg': '#8a4b0f',
  'bad-bg': '#fbeae8',
  'bad-fg': '#a11f15',
  'good-bg': '#e6f4ec',
  'good-fg': '#116139',
}
const DARK: Record<string, string> = {
  background: '#0b1215',
  foreground: '#e5eef1',
  card: '#121b1f',
  'card-foreground': '#e5eef1',
  primary: '#34d399',
  'primary-foreground': '#062018',
  muted: '#0f171a',
  'muted-foreground': '#98a8ae',
  accent: '#1b2a30',
  'accent-foreground': '#34d399',
  border: '#22323a',
  input: '#3a4b52',
  ring: '#34d399',
  raised: '#22323a',
  track: '#0f171a',
  'warn-bg': '#3a2a10',
  'warn-fg': '#f5c37a',
  'bad-bg': '#3b1512',
  'bad-fg': '#ffb4ab',
  'good-bg': '#123524',
  'good-fg': '#86efac',
}
/** The tokens of an appearance. `auto` follows the `color-scheme` of the host page. */
function pageTokens(appearance: 'light' | 'dark' | 'auto'): string {
  const value = (name: string) =>
    appearance === 'auto'
      ? `light-dark(${LIGHT[name]}, ${DARK[name]})`
      : (appearance === 'dark' ? DARK : LIGHT)[name]
  const scheme = appearance === 'auto' ? '' : `color-scheme: ${appearance}; `
  return `${Object.keys(LIGHT)
    .map(name => `--${name}: ${value(name)}; `)
    .join('')}--radius: 8px; ${scheme}`
}
const PAGE_LOOK =
  'background: var(--background); color: var(--foreground); ' +
  "font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; " +
  'font-size: 15px; line-height: 1.5'
const PAGE_BASE = `min-height: 100vh; ${PAGE_LOOK}`
// In the conversation the page is as high as the window, or as `--inlay-setup-height`: only the
// conversation scrolls, and the header and the composer stay (ADR 0012).
const PAGE_TALK =
  'height: var(--inlay-setup-height, 100dvh); display: flex; flex-direction: column; ' +
  `overflow: hidden; ${PAGE_LOOK}`
// The one bar of the page. On a narrow window the modes wrap to a second row (the style block).
const HEADER = css(
  'flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; ' +
    'min-height: 64px; box-sizing: border-box; padding: 6px 24px; ' +
    'padding-top: calc(6px + var(--jn-safe-top, env(safe-area-inset-top, 0px))); ' +
    'background: var(--card); border-bottom: 1px solid var(--border)',
)
const CARD = css(
  'display: flex; flex-direction: column; gap: 14px; padding: 20px; background: var(--card); ' +
    'border: 1px solid var(--border); border-radius: 12px',
)
const H2 = css('margin: 0; font-size: 17px; font-weight: 700')
const H3 = css('margin: 0; font-size: 13px; font-weight: 600')
const LIST_NAME = css('margin: 0; font-size: 16px; font-weight: 500')
const HINT = css('margin: 2px 0 0; font-size: 13.5px; color: var(--muted-foreground)')
const SMALL = css('font-size: 13px; color: var(--muted-foreground)')
const LABEL = css('font-size: 14px; font-weight: 500')
/** The form by hand is flush on the page: no card. */
const FORM = css('display: flex; flex-direction: column; gap: 24px')
const FIELD = css('display: flex; flex-direction: column; gap: 4px')
const CONTROL = css(
  'width: 100%; height: auto; min-height: 44px; padding: 0 10px; border: 1px solid var(--input); ' +
    'border-radius: 8px; background: var(--card); font-size: 15px; box-shadow: none',
)
const SELECT = css(`${CONTROL.toString()}; padding-right: 32px`)
const TEXT_CONTROL = css(
  'flex: 1; min-width: 0; height: auto; min-height: 44px; padding: 0 12px; ' +
    'border: 1px solid var(--input); border-radius: 8px; background: var(--card); ' +
    'font-size: 15px; box-shadow: none',
)
const COMPOSER = css(
  'flex: 1; min-width: 0; min-height: 44px; padding: 10px 8px; border: 0; background: none; ' +
    'color: var(--foreground); font-size: 15px; line-height: 22px; resize: none; ' +
    'box-shadow: none; outline-offset: 2px',
)
const PRIMARY_RULES =
  'height: auto; min-height: 44px; padding: 0 14px; border: 0; border-radius: 8px; ' +
  'background: var(--primary); color: var(--primary-foreground); font-size: 15px; ' +
  'font-weight: 600; box-shadow: none'
const SECONDARY_RULES =
  'height: auto; min-height: 44px; padding: 0 14px; border: 1px solid var(--primary); ' +
  'border-radius: 8px; background: var(--card); color: var(--primary); font-size: 15px; ' +
  'font-weight: 600; box-shadow: none'
const PRIMARY = css(PRIMARY_RULES)
const SECONDARY = css(SECONDARY_RULES)
// A button of the bar that is not the main action.
const PLAIN = css(
  'height: auto; min-height: 44px; padding: 0 14px; border: 1px solid var(--border); ' +
    'border-radius: 8px; background: var(--card); color: var(--foreground); font-size: 15px; ' +
    'font-weight: 600; box-shadow: none',
)
const BACK = css(
  'flex: none; display: inline-flex; align-items: center; justify-content: center; ' +
    'width: 44px; height: 44px; padding: 0; border: 0; border-radius: 8px; background: none; ' +
    'color: var(--foreground); cursor: pointer',
)
const BAR_NAME = css('flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 10px')
const BAR_TITLE = css(
  'max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; ' +
    'font-size: 16px; font-weight: 600',
)
const MODES = css(
  'display: flex; gap: 2px; padding: 3px; background: var(--track); border-radius: 10px',
)
const BAR_ALERT = css(
  'flex: none; padding: 10px 24px; background: var(--bad-bg); color: var(--bad-fg); ' +
    'font-size: 14px; font-weight: 600',
)
const ROW = css(
  'display: flex; align-items: center; gap: 10px; min-height: 45px; box-sizing: border-box; ' +
    'border-bottom: 1px solid var(--border)',
)
/** The name of a list and its note, above the first hairline. */
const LIST_HEAD = css(
  'display: flex; align-items: baseline; gap: 10px; padding-bottom: 8px; ' +
    'border-bottom: 1px solid var(--border)',
)
const REMOVE = css(
  'width: 44px; height: 44px; border: 0; border-radius: 8px; background: none; ' +
    'color: var(--muted-foreground); box-shadow: none',
)
const PILL = 'padding: 1px 9px; border-radius: 999px; font-size: 12.5px; font-weight: 600'
const AGENT = css('margin: 0; padding-top: 5px; overflow-wrap: anywhere')
const PERSON = css(
  'margin: 0; padding: 10px 14px; background: var(--accent); color: var(--foreground); ' +
    'border-radius: 14px 14px 4px 14px; text-align: left; white-space: pre-line; ' +
    'overflow-wrap: anywhere',
)
const TALK = css(
  'flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; gap: 12px',
)
const THREAD_BOX = css('position: relative; flex: 1; min-height: 0')
const THREAD = css(
  'height: 100%; overflow-y: auto; overscroll-behavior: contain; padding: 4px 4px 12px 0; ' +
    'box-sizing: border-box; scrollbar-gutter: stable',
)
const NEW_REPLY = css(
  'position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); display: flex; ' +
    'align-items: center; gap: 8px; min-height: 40px; padding: 0 14px 0 12px; ' +
    'border: 1px solid var(--border); border-radius: 999px; background: var(--card); ' +
    'color: var(--foreground); font: inherit; font-size: 13.5px; font-weight: 600; ' +
    'white-space: nowrap; cursor: pointer; box-shadow: 0 6px 20px rgb(0 0 0 / 0.25)',
)
const STEP = css(
  'margin-left: 44px; display: flex; align-items: center; gap: 10px; align-self: flex-start; ' +
    'padding: 8px 12px; border: 1px solid var(--border); border-radius: 10px; ' +
    'background: var(--card); font-size: 14px; color: var(--muted-foreground)',
)
/** Text for a screen reader only. */
const HIDDEN_TEXT = css(
  'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); ' +
    'white-space: nowrap',
)
const HEARING = css(
  'align-self: flex-end; max-width: min(560px, 88%); margin: 18px 0 0; padding: 10px 14px; ' +
    'border: 1px dashed var(--input); border-radius: 14px 14px 4px 14px; ' +
    'color: var(--muted-foreground); overflow-wrap: anywhere',
)
const WORKING = css(
  'margin: 14px 0 0 44px; min-height: 20px; display: flex; align-items: center; gap: 10px; ' +
    'font-size: 13px; color: var(--muted-foreground)',
)
const ACTIVITY = css(
  'display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px; ' +
    'border-radius: 999px; background: var(--accent); color: var(--primary); font-size: 12.5px; ' +
    'font-weight: 600',
)
const ICON_BUTTON = css(
  'display: inline-flex; align-items: center; justify-content: center; min-width: 44px; ' +
    'min-height: 44px; padding: 0; border: 0; border-radius: 8px; background: none; ' +
    'color: var(--muted-foreground); cursor: pointer; box-shadow: none',
)
const STOP = css(
  'display: inline-flex; align-items: center; justify-content: center; gap: 8px; ' +
    'min-height: 44px; padding: 0 14px; border: 0; border-radius: 8px; ' +
    'background: var(--foreground); color: var(--background); font: inherit; font-size: 15px; ' +
    'font-weight: 600; cursor: pointer',
)
const VOICE_BAR = css(
  'display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 12px; ' +
    'padding: 14px 4px 18px; border-top: 1px solid var(--border)',
)
const VOICE_SIDE = css(
  'min-height: 44px; padding: 0 14px; border: 1px solid var(--border); border-radius: 999px; ' +
    'background: var(--card); color: var(--foreground); font: inherit; font-size: 14px; ' +
    'font-weight: 500; display: inline-flex; align-items: center; gap: 8px; cursor: pointer',
)
const VOICE_END = css(`justify-self: end; ${VOICE_SIDE.toString()}`)
const VOICE_START = css(
  'justify-self: start; display: flex; flex-direction: column; align-items: flex-start; gap: 8px',
)
const VOICE_ROW = css('display: flex; align-items: center; gap: 16px; min-height: 84px')
const VOICE_BARS = css('display: flex; align-items: center; gap: 3px; height: 60px')
const VOICE_PICK = css(
  'display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--muted-foreground)',
)
const VOICE_SELECT = css(
  'min-height: 32px; height: auto; padding: 0 28px 0 10px; border: 1px solid var(--border); ' +
    'border-radius: 999px; background: var(--card); font-size: 13px; width: auto; max-width: 260px',
)
const VOICE_STOP = css(
  'display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; ' +
    'border: 1px solid var(--border); border-radius: 999px; background: var(--card); ' +
    'color: var(--foreground); font: inherit; font-size: 13px; font-weight: 500; cursor: pointer',
)
const VOICE_PAUSED = css(
  'display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 12px; ' +
    'border: 1px solid var(--border); border-radius: 999px; font-size: 13px; ' +
    'color: var(--muted-foreground)',
)
const VOICE_MIDDLE = css(
  'display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center',
)
const VOICE_ASIDE = css(
  'display: none; flex-direction: column; gap: 14px; padding: 20px; ' +
    'border: 1px solid var(--border); border-radius: 12px; background: var(--card); ' +
    'align-self: start',
)
const LOG = css(
  'margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 18px',
)
const AGENT_ROW = css('display: flex; gap: 12px; align-items: flex-start')
const AGENT_MARK = css(
  'flex: none; width: 32px; height: 32px; display: grid; place-items: center; ' +
    'border-radius: 10px; background: var(--accent); color: var(--primary)',
)
const FOOT = css('margin: -6px 0 0; font-size: 13px; color: var(--muted-foreground)')
const ATTACHED = css(
  'display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px 10px; margin: 4px 0 0; ' +
    'font-size: 13px; color: var(--muted-foreground)',
)
const COMPOSER_FORM = css(
  'display: flex; flex-direction: column; gap: 8px; padding: 8px; background: var(--card); ' +
    'border: 1px solid var(--border); border-radius: 14px',
)
const COMPOSER_ROW = css('display: flex; gap: 8px; align-items: flex-end')
const ATTACHMENTS = css(
  'display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none',
)
const ATTACHMENT = css(
  'display: flex; align-items: center; gap: 8px; padding: 4px 4px 4px 4px; ' +
    'border: 1px solid var(--border); border-radius: 8px; max-width: 240px',
)
const THUMB = css('width: 36px; height: 36px; object-fit: cover; border-radius: 5px')
const ATTACHMENT_NAME = css(
  'font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap',
)
const REMOVE_IMAGE = css(
  'min-width: 32px; min-height: 32px; border: 0; border-radius: 6px; background: none; ' +
    'color: var(--muted-foreground); font-size: 18px; cursor: pointer',
)
const ATTACH = css(
  'display: inline-flex; align-items: center; justify-content: center; min-width: 44px; ' +
    'min-height: 44px; border-radius: 8px; color: var(--muted-foreground); cursor: pointer',
)
const CHECK_GRID = css(
  'display: grid; grid-template-columns: repeat(auto-fit, minmax(min(420px, 100%), 1fr)); ' +
    'gap: 20px; align-items: start',
)
const SUMMARY = css(
  'margin: 0; border: 1px solid var(--border); border-radius: 12px; background: var(--card); ' +
    'overflow: hidden',
)
const SUMMARY_ROW_LOOK = 'display: flex; flex-wrap: wrap; gap: 4px 12px; padding: 12px 16px'
const SUMMARY_ROW = css(`${SUMMARY_ROW_LOOK}; border-bottom: 1px solid var(--border)`)
const SUMMARY_ROW_LAST = css(SUMMARY_ROW_LOOK)
const SUMMARY_TERM = css('flex: 0 0 104px; font-size: 14px; color: var(--muted-foreground)')
const SUMMARY_VALUE = css(
  'flex: 1 1 220px; margin: 0; min-width: 0; display: flex; flex-direction: column; gap: 8px; ' +
    'align-items: flex-start; font-size: 14.5px; overflow-wrap: anywhere',
)
const SUMMARY_LIST = css(
  'margin: 0; padding: 0; list-style: none; width: 100%; display: flex; ' +
    'flex-direction: column; gap: 4px',
)
const SUMMARY_ITEM = css('display: flex; justify-content: space-between; gap: 12px')
const SUMMARY_SOFT = css('color: var(--muted-foreground); white-space: nowrap')
const LIST = css('margin: 0 0 10px; padding: 0; list-style: none')
const LINK_ROW = css('display: flex; flex-wrap: wrap; gap: 8px')
const LINK_FIELD = css('flex: 1 1 200px; min-width: 0; display: flex')
const HIDDEN = css(
  'position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%)',
)
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace'
const SMALL_END = css('margin-left: auto; font-size: 13px; color: var(--muted-foreground)')
const OVER_END = css('margin-left: auto; font-size: 13px; font-weight: 500; color: var(--warn-fg)')
const NAME_CONTROL = css(`${TEXT_CONTROL.toString()}; min-height: 48px; font-size: 17px`)
const DOC_CONTROL = css(`${TEXT_CONTROL.toString()}; flex: 1 1 140px`)
const DROP_CODE = css(`font: 13px ${MONO}`)
const PASTE = css(
  `${CONTROL.toString()}; flex: 1 1 160px; width: auto; min-width: 0; font-family: ${MONO}; font-size: 13.5px`,
)
const SWATCH = css(
  'width: 44px; height: 44px; flex: none; padding: 6px; border: 0; border-radius: 8px; ' +
    'background: none; cursor: pointer; box-shadow: none',
)
const PREVIEW_TITLE = css(
  'margin: 0; font-size: 14px; font-weight: 400; line-height: 20px; color: var(--muted-foreground)',
)
const PREVIEW_NAME = css(
  'font-size: 20px; font-weight: 600; line-height: 28px; overflow-wrap: anywhere',
)
const PREVIEW_FIELD = css(
  'flex: 1; min-width: 0; height: 40px; box-sizing: border-box; padding: 0 12px; ' +
    'border: 1px solid var(--line); border-radius: var(--inlay-meeting-radius); ' +
    'line-height: 38px; color: var(--soft)',
)
const PREVIEW_JOIN = css(
  'flex: none; height: 40px; padding: 0 16px; border-radius: var(--inlay-meeting-radius); ' +
    'background: var(--inlay-meeting-accent); color: var(--inlay-meeting-accent-foreground); ' +
    'line-height: 40px; font-weight: 500',
)
const PASTE_OPEN = css(`${PLAIN.toString()}; margin-left: auto`)
const RESET = css(`${PLAIN.toString()}; justify-self: start`)
// The look of the meeting: one line with Change, and its fields below it.
const LOOK = css(
  'border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); font-size: 14px',
)
const LOOK_ROW = css('display: flex; align-items: center; gap: 14px; min-height: 56px')
const LOOK_TITLE = css('margin: 0; font-size: 15px; font-weight: 500; line-height: 22px')
const LOOK_NAME = css(
  'margin: 0; font-size: 13px; line-height: 18px; color: var(--muted-foreground); ' +
    'overflow-wrap: anywhere',
)
const LOOK_PANEL = css(
  'display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; padding: 6px 0 20px',
)
const LOOK_FIELD = css(
  'display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 44px',
)
const LOOK_LABEL = css('flex: 0 0 104px; color: var(--muted-foreground)')
const MORE_SUMMARY = css('min-height: 44px; line-height: 44px; font-weight: 500; cursor: pointer')
const MORE_PANEL = css('display: grid; gap: 10px')
const MAIN_COLOURS: readonly LiveryColour[] = ['accent', 'background', 'foreground']

/**
 * The meeting setup page: an interview with an agent, a form, and a preview of the room of the
 * guest with the theme file. The interview and the form write the same draft. "Open the room"
 * writes the title, the time, the agenda with minutes and the documents into `@meeting` before
 * the first person joins.
 *
 * The interview is a port (`SetupAgent`). The scripted agent drives the five questions with no
 * model and no network.
 */
/** An image of the next message, with a URL for its thumbnail. */
interface Attachment {
  image: AgentImage
  url: string
}

/** The longest side of the copy of an image that the page counts colours on. */
const COUNT_SIDE = 160

/** The key code of a key that an input method takes. */
const INPUT_METHOD_KEY = 229

/**
 * True for a key that an input method uses to end a word. Safari ends the word before it sends the
 * key, so `isComposing` is false there, and only the key code tells it.
 */
const endsWord = (event: KeyboardEvent) => event.isComposing || event.keyCode === INPUT_METHOD_KEY

/** The main colours of an image, on a small copy. None when the browser cannot read it. */
async function coloursOf(file: File): Promise<string[]> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, COUNT_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return context ? mainColours(context.getImageData(0, 0, canvas.width, canvas.height).data) : []
  } catch {
    return []
  }
}

/** Reads a dropped or pasted image: its bytes in base64, and its main colours. */
async function readImage(file: File): Promise<AgentImage | string> {
  if (!AGENT_IMAGE_TYPES.includes(file.type as AgentImageType))
    return `${file.name || 'The file'} is not a PNG, JPEG, WebP or GIF image.`
  if (file.size > AGENT_LIMITS.imageBytes) return `${file.name || 'The image'} is larger than 5 MB.`
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (let at = 0; at < bytes.length; at += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
  const colours = await coloursOf(file)
  return {
    mediaType: file.type as AgentImageType,
    data: btoa(binary),
    colours: colours.slice(0, AGENT_LIMITS.imageColours),
    ...(file.name ? { name: file.name.slice(0, 200) } : {}),
  }
}

const imageFiles = (list: FileList | null | undefined): File[] =>
  Array.from(list ?? []).filter(file => file.type.startsWith('image/'))

const isZone = (value: unknown): value is TimeZone =>
  typeof value === 'object' && value !== null && 'zone' in value
const sameZone = (a: unknown, b: unknown) => isZone(a) && isZone(b) && a.zone === b.zone

/** The search of the zones: the name in the list, or the IANA name, for example `edmonton`. */
const findsZone = (item: unknown, query: string): boolean => {
  if (!isZone(item)) return false
  const words = query
    .trim()
    .toLowerCase()
    .split(/[\s,/_]+/u)
  const text = `${item.label} ${item.zone.replaceAll('_', ' ')}`.toLowerCase()
  return words.every(word => text.includes(word))
}

const or = (value: string | undefined, fallback: string) => value ?? fallback

export default class MeetingSetup extends Component<MeetingSetupSignature> {
  readonly id = guidFor(this)
  readonly draft: SetupDraft

  /** The statechart of the page: the step, the room, the mode and Talk (setup-machine.ts). */
  readonly m = new SetupMachine()
  /** Changes with each transition of the machine, so the getters re-render. */
  @tracked private machineChanges = 0
  @tracked composer = ''
  /** The images of the next message. */
  @tracked attachments: readonly Attachment[] = []
  /** Why the last image was not taken, or empty. */
  @tracked attachError = ''
  @tracked paste = ''
  @tracked itemDraft = ''
  @tracked docDraft = ''
  @tracked docKind: Exclude<Kind, 'meeting'> = 'board'
  /** With the agent: `talk` shows the interview, `check` the meeting and the preview. */
  /** New text came while the person had scrolled up in the conversation. */
  @tracked unseen = false
  /** "Talk": the voice of the host, after the first start. */
  @tracked voice: SetupVoice | undefined
  /** The microphones of "Talk". Their names show after the first permission. */
  @tracked microphones: DeviceOption[] = []
  /** The voice of the replies: its place in `speakers`. */
  @tracked voiceIndex = 0
  /** The conversation follows new text: the person is at its end. */
  #follow = true

  constructor(owner: Owner, args: MeetingSetupSignature['Args']) {
    super(owner, args)
    this.draft = args.draft ?? new SetupDraft()
    if (args.sample !== undefined) this.draft.sample = args.sample
    const m = this.m
    // The first state comes before the listener: a change of `machineChanges` in the
    // constructor is a change in the render that reads it.
    m.start()
    if (!args.agent || args.mode === 'hand') m.useHand()
    m.subscribe(() => this.machineChanges++)
    m.on(m.createRoom, () => void this.#createRoom())
  }

  /** How the person fills the setup: with the agent, or by hand. */
  get mode(): 'agent' | 'hand' {
    void this.machineChanges
    return this.m.matches(Mode.Hand) ? 'hand' : 'agent'
  }

  /** The step with the agent: talk, or check the meeting. */
  get step(): 'talk' | 'check' {
    void this.machineChanges
    return this.m.matches(Step.Check) ? 'check' : 'talk'
  }

  /** The room: a draft, opening, open, or it did not open. */
  get status(): 'draft' | 'opening' | 'open' | 'failed' {
    void this.machineChanges
    const m = this.m
    if (m.matches(Room.Opening)) return 'opening'
    if (m.matches(Room.Open)) return 'open'
    if (m.matches(Room.Failed)) return 'failed'
    return 'draft'
  }

  /** The agent, or undefined when the page works by hand only. */
  get agent(): SetupAgent | undefined {
    return this.args.agent
  }

  get hasAgent(): boolean {
    return this.args.agent !== undefined
  }

  get level(): string {
    return String(this.args.level ?? 1)
  }

  get withAgent(): boolean {
    return this.hasAgent && this.mode === 'agent'
  }

  get segments() {
    const look = (on: boolean) =>
      css(
        'min-height: 44px; padding: 0 16px; border: 0; border-radius: 8px; font: inherit; ' +
          'font-weight: 600; color: var(--foreground); cursor: pointer; ' +
          (on
            ? 'background: var(--raised); box-shadow: 0 1px 2px rgb(23 32 38 / 0.18)'
            : 'background: transparent; box-shadow: none'),
      )
    return { agent: look(this.withAgent), hand: look(!this.withAgent) }
  }

  setMode = (mode: 'agent' | 'hand') => {
    const m = this.m
    if (mode === 'hand' && m.can.useHand) m.useHand()
    if (mode === 'agent' && m.can.useAgent) m.useAgent()
    if (mode === 'agent' && m.can.back) m.back()
  }

  /** With the agent, the page is one column in the middle, as the interview is. */
  get bodyStyle(): SafeString {
    if (this.talking)
      return css(
        `flex: 1; min-height: 0; width: 100%; max-width: ${this.voiceOn ? '1180px' : '824px'}; ` +
          'margin: 0 auto; padding: 16px 24px 0; box-sizing: border-box; display: flex; ' +
          'flex-direction: column',
      )
    // By hand, the form and the preview fill the page below the bar.
    if (this.mode === 'hand') return css('box-sizing: border-box')
    return css('max-width: 1500px; margin: 0 auto; padding: 28px 32px 48px; box-sizing: border-box')
  }

  get pageStyle(): SafeString {
    return css(
      `${pageTokens(this.args.appearance ?? 'light')}${this.talking ? PAGE_TALK : PAGE_BASE}`,
    )
  }

  /** The bar shows the Inlay brand when the host gives no Back and no brand of its own. */
  get ownBrand(): boolean {
    return this.args.onBack === undefined
  }

  /** The status of the room, as the bar says it. */
  get statusLabel(): string {
    return { draft: 'Draft', opening: 'Opening', open: 'Open', failed: 'Not open' }[this.status]
  }

  get statusStyle(): SafeString {
    const look = this.status === 'failed' ? 'bad' : this.status === 'open' ? 'good' : 'warn'
    return css(`flex: none; ${PILL}; background: var(--${look}-bg); color: var(--${look}-fg)`)
  }

  /** The conversation and, in "Talk" on a wide screen, the meeting so far beside it. */
  get talkGrid(): SafeString {
    return css(
      'flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 24px',
    )
  }

  // The conversation scrolls by itself, and follows new text while the person is at its end.

  get #threadElement(): HTMLElement | null {
    return document.getElementById(this.fieldId('thread'))
  }

  /**
   * The template calls this with what the conversation shows, so it runs after each change of
   * the conversation. After the render it goes to the end, or shows "New reply" when the person
   * scrolled up.
   */
  followThread = (...watched: unknown[]) => {
    void watched
    queueMicrotask(() => {
      const thread = this.#threadElement
      if (!thread) return
      if (this.#follow) thread.scrollTop = thread.scrollHeight
      else if (!this.unseen) this.unseen = true
    })
  }

  /** The person scrolled the conversation: at its end, it follows new text again. */
  scrolled = (event: Event) => {
    const thread = event.currentTarget as HTMLElement
    const atEnd = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 32
    this.#follow = atEnd
    if (atEnd && this.unseen) this.unseen = false
  }

  /** "New reply": goes to the end of the conversation. */
  toLatest = () => {
    const thread = this.#threadElement
    this.#follow = true
    this.unseen = false
    if (!thread) return
    const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true
    thread.scrollTo({ top: thread.scrollHeight, behavior: still ? 'auto' : 'smooth' })
  }

  /** With the agent, on the interview. */
  get talking(): boolean {
    return this.withAgent && this.step === 'talk'
  }

  /** With the agent, on the check of the meeting. */
  get checking(): boolean {
    return this.withAgent && this.step === 'check'
  }

  /** Each question of the agent has an answer. */
  get ready(): boolean {
    return this.agent !== undefined && this.agent.question() === undefined
  }

  review = () => this.m.review()
  backToTalk = () => this.m.back()

  /** The interview shows the summary once: at the last place of a summary. */
  isLastSummary = (entry: SetupEntry) =>
    this.entries.findLast(item => item.from === 'summary')?.id === entry.id

  /** When the agent asks for the colours again, only the last ask shows the sample drops. */
  isLastDrops = (entry: SetupEntry) =>
    this.entries.findLast(item => item.from === 'drops')?.id === entry.id

  /** The accent, the background and the text of the livery, as swatches. */
  get swatches(): SafeString[] {
    const { accent, background, foreground } = this.livery
    return [accent, background, foreground].map(hex =>
      css(
        `width: 18px; height: 18px; border-radius: 5px; border: 1px solid var(--input); background: ${hex}`,
      ),
    )
  }

  fieldId = (field: string) => `${this.id}-${field}`

  get title(): string {
    return this.draft.name
  }

  get livery() {
    return this.draft.livery
  }

  // The interview.

  /** What the room still needs, for example `Still needed: the time and the agenda`. */
  get progress(): string {
    return this.agent ? missingText(this.draft.missing) : ''
  }

  get busy(): boolean {
    return this.agent?.busy === true
  }

  /** What the agent does now, while it works. */
  get agentStatus(): string {
    if (!this.busy) return ''
    return this.agent?.status ?? 'The agent is working'
  }

  /**
   * A step row shows the status already: the working row then shows only the dots, and the
   * status stays for a screen reader.
   */
  get stepShowsStatus(): boolean {
    const last = this.entries.at(-1)
    return last?.from === 'step' && last.done !== true && last.text === this.agentStatus
  }

  /** The agent can stop the turn in progress. */
  get canStop(): boolean {
    return this.busy && typeof this.agent?.stop === 'function'
  }

  stopAgent = () => this.agent?.stop?.()

  isDone = (entry: SetupEntry) => entry.done === true

  /** One word for what happens now, beside the heading of the interview, or empty. */
  get activity(): string {
    const voice = this.voice
    if (voice?.on) {
      if (voice.state === 'starting') return 'Starting'
      if (voice.state === 'speaking') return 'Speaking'
      if (voice.state === 'working' || this.busy) return 'Working'
      return voice.muted ? 'Muted' : 'Listening'
    }
    return this.busy ? 'Working' : ''
  }

  // "Talk" (ADR 0012).

  /** The page has "Talk": an agent, the engines of the transcript and a microphone. */
  get canTalk(): boolean {
    return (
      this.agent !== undefined &&
      this.args.transcription !== undefined &&
      this.args.devices !== undefined
    )
  }

  get voiceOn(): boolean {
    return this.voice?.on === true
  }

  get voiceError(): string {
    return this.voice?.state === 'failed' ? this.voice.error : ''
  }

  /** Sends what the host said to the agent, and gives the new text of the agent to read aloud. */
  sayToAgent = async (text: string, onReply?: (text: string) => void): Promise<string> => {
    const agent = this.agent
    if (!agent) return ''
    const before = new Set(agent.transcript.map(entry => entry.id))
    const reply = () =>
      agent.transcript
        .filter(entry => !before.has(entry.id) && entry.from === 'agent')
        .map(entry => entry.text)
        .join(' ')
    this.#follow = true
    // The agent writes its reply into the transcript: the voice gets it every 50 ms, so the
    // reading starts before the agent ends.
    const watch = onReply ? setInterval(() => onReply(reply()), 50) : undefined
    try {
      await agent.answer(text, this.draft)
    } finally {
      clearInterval(watch)
    }
    return reply()
  }

  get #speaker(): SetupSpeaker | undefined {
    const chosen = this.args.speakers?.[this.voiceIndex]?.speaker
    if (chosen) return chosen
    return this.args.speaker === null ? undefined : (this.args.speaker ?? browserSpeaker())
  }

  startVoice = async () => {
    const { transcription, devices } = this.args
    if (!transcription || !devices) return
    this.voice ??= new SetupVoice({
      transcription,
      microphone: deviceId =>
        devices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
      speaker: this.#speaker,
      send: this.sayToAgent,
      machine: this.m,
    })
    await this.voice.start(this.voice.microphoneId ?? this.args.microphoneId)
    // The names of the microphones show only after the browser gave a microphone.
    if (this.voice.on && devices.enumerateDevices) {
      try {
        this.microphones = deviceOptions(
          await devices.enumerateDevices(),
          'audioinput',
          'Microphone {number}',
        )
      } catch {
        this.microphones = []
      }
    }
  }

  get microphoneValue(): string {
    return this.voice?.microphoneId ?? this.microphones[0]?.id ?? ''
  }

  chooseMicrophone = async (id: string) => {
    this.args.onChooseMicrophone?.(id)
    await this.voice?.chooseMicrophone(id)
  }

  /** The voices of the menu: only with two or more, and while the page reads aloud. */
  get voiceChoices(): { value: string; label: string }[] {
    const speakers = this.args.speakers ?? []
    if (speakers.length < 2 || !this.readAloud) return []
    return speakers.map((choice, at) => ({ value: String(at), label: choice.label }))
  }

  get voiceValue(): string {
    return String(this.voiceIndex)
  }

  chooseVoice = (value: string) => {
    this.voiceIndex = Number(value)
    this.voice?.setSpeaker(this.#speaker)
  }

  /** The microphone is off while the agent works or speaks, so it does not hear itself. */
  get microphonePaused(): boolean {
    const state = this.voice?.state
    return state === 'working' || state === 'speaking'
  }

  /**
   * The 32 bars of the level, 16 on each side of the big button: red for the host, the colour
   * of the page for the agent, flat while nobody talks. The bars near the button are higher.
   */
  get voiceBars(): { left: SafeString[]; right: SafeString[] } {
    const voice = this.voice
    const speaking = voice?.state === 'speaking'
    const level = voice?.level ?? 0
    const colour = speaking ? 'var(--primary)' : this.listening ? '#e5484d' : 'var(--border)'
    // While the agent works, a slow wave goes out from the big button.
    const working = this.voiceWorking
    const bar = (away: number) => {
      const shape = Math.exp((-away * away) / 60) * (0.55 + 0.45 * Math.abs(Math.sin(away * 1.7)))
      const height = working ? 6 : 4 + 52 * Math.min(1, level * 1.4) * shape
      return css(
        `width: 4px; height: ${height.toFixed(1)}px; border-radius: 2px; ` +
          `background: ${working ? 'var(--muted-foreground)' : colour}; ` +
          (working
            ? `animation: inlay-setup-wave 1.4s ease-in-out ${(away * 0.09).toFixed(2)}s infinite`
            : 'transition: height 50ms linear'),
      )
    }
    const away = Array.from({ length: 16 }, (_, at) => at)
    return { left: away.map(at => bar(15 - at)), right: away.map(at => bar(at)) }
  }

  /** The agent works on the words of the host, and the page waits. */
  get voiceWorking(): boolean {
    const state = this.voice?.state
    return state === 'working' || (state === 'listening' && this.busy)
  }

  get voiceLevel(): string {
    return (this.voice?.level ?? 0).toFixed(2)
  }

  /** The ring of the big button grows with the voice. */
  get ringLook(): SafeString {
    const scale = 1 + 0.25 * Math.min(1, (this.voice?.level ?? 0) * 1.4)
    const colour = this.voice?.state === 'speaking' ? 'var(--primary)' : '#e5484d'
    return css(
      // The ring is over the button: clicks go through it to the button.
      'position: absolute; inset: 0; border-radius: 50%; pointer-events: none; ' +
        `border: 2px solid ${colour}; transform: scale(${scale.toFixed(2)}); ` +
        'transition: transform 50ms linear',
    )
  }

  get ringOn(): boolean {
    return this.listening || this.voice?.state === 'speaking'
  }

  /** "Read replies aloud": filled when on, plain when off. */
  get readLook(): SafeString {
    return this.readAloud
      ? css(
          `${VOICE_SIDE.toString()}; border-color: var(--primary); ` +
            'background: color-mix(in srgb, var(--primary) 14%, var(--card))',
        )
      : css(`${VOICE_SIDE.toString()}; color: var(--muted-foreground)`)
  }

  get readSwitch(): SafeString {
    return css(
      'position: relative; display: inline-block; width: 30px; height: 18px; ' +
        `border-radius: 9px; margin-left: 2px; background: ${this.readAloud ? 'var(--primary)' : 'var(--border)'}`,
    )
  }

  get readKnob(): SafeString {
    return css(
      `position: absolute; top: 2px; left: ${this.readAloud ? 14 : 2}px; width: 14px; ` +
        'height: 14px; border-radius: 50%; background: var(--card); transition: left 120ms ease',
    )
  }

  endVoice = () => this.voice?.stop()

  toggleReadAloud = () => this.voice?.setReadAloud(!this.voice.readAloud)

  /** The big button of "Talk": what it says and does in each state. */
  get orb(): { label: string; look: SafeString; disabled: boolean } {
    const voice = this.voice
    const state = voice?.state ?? 'off'
    const ring = (background: string, colour: string) =>
      css(
        'width: 72px; height: 72px; border-radius: 50%; border: 0; display: grid; ' +
          `place-items: center; cursor: pointer; background: ${background}; color: ${colour}; ` +
          `box-shadow: 0 0 0 6px color-mix(in srgb, ${background} 22%, transparent)`,
      )
    if (state === 'starting')
      return {
        label: 'Starting the microphone',
        look: ring('var(--muted)', 'var(--muted-foreground)'),
        disabled: true,
      }
    if (voice?.muted)
      return { label: 'Unmute', look: ring('var(--input)', 'var(--foreground)'), disabled: false }
    // While the agent answers, the microphone is paused: the button can still mute it.
    if (this.microphonePaused || this.busy)
      return {
        label: 'Mute',
        look: ring('var(--foreground)', 'var(--background)'),
        disabled: false,
      }
    return { label: 'Mute', look: ring('#e5484d', '#ffffff'), disabled: false }
  }

  /** The big button mutes and unmutes in each state. */
  pressOrb = () => {
    const voice = this.voice
    if (voice) voice.setMuted(!voice.muted)
  }

  /** Stop: skips the rest of the reply, or stops the agent while it works. Empty without it. */
  get stopLabel(): string {
    const state = this.voice?.state
    if (state === 'speaking') return 'Skip the rest'
    if ((state === 'working' || (state === 'listening' && this.busy)) && this.canStop)
      return 'Stop the agent'
    return ''
  }

  pressStop = () => {
    const voice = this.voice
    if (voice?.state === 'speaking') voice.skip()
    else this.stopAgent()
  }

  /** The line under the big button. */
  get voiceLine(): string {
    const voice = this.voice
    switch (voice?.state) {
      case 'starting':
        return 'Starting the microphone.'
      case 'speaking':
        return 'The agent is speaking.'
      case 'working':
        return this.agentStatus || 'The agent is working.'
      case 'listening':
        if (this.busy) return this.agentStatus || 'The agent is working.'
        if (voice.notice) return voice.notice
        return voice.muted
          ? 'Muted. The agent does not hear you.'
          : 'Talk naturally. Pause, and the agent answers.'
      default:
        return ''
    }
  }

  /** Where the voice goes, as the call says it. */
  get voiceAudio(): string {
    switch (this.voice?.audio) {
      case 'device':
        return 'Your voice stays on this device.'
      case 'host':
        return this.readAloud && this.args.speakers?.[this.voiceIndex]?.audio === 'host'
          ? 'Your voice and the replies go to the transcript server of this site.'
          : 'Your voice goes to the transcript server of this site.'
      case 'third-party':
        return 'A speech service hears your voice.'
      default:
        return ''
    }
  }

  /** The microphone takes speech now. */
  get listening(): boolean {
    const voice = this.voice
    return voice?.state === 'listening' && !voice.muted && !this.busy
  }

  get hearing(): string {
    return this.voiceOn ? (this.voice?.hearing ?? '') : ''
  }

  get readAloud(): boolean {
    return this.voice?.readAloud === true
  }

  get canReadAloud(): boolean {
    return this.voice?.canSpeak === true
  }

  override willDestroy(): void {
    super.willDestroy()
    this.voice?.stop()
    for (const attachment of this.attachments) URL.revokeObjectURL(attachment.url)
  }

  addImages = async (files: readonly File[]) => {
    this.attachError = ''
    for (const file of files) {
      if (this.#hasEachImage()) return
      const read = await readImage(file)
      if (isDestroying(this)) return
      if (typeof read === 'string') {
        this.attachError = read
        continue
      }
      // A different drop can add images while the page reads this one.
      if (this.#hasEachImage()) return
      this.attachments = [...this.attachments, { image: read, url: URL.createObjectURL(file) }]
    }
  }

  /** True when the message has the most images. The page then says so. */
  #hasEachImage(): boolean {
    if (this.attachments.length < AGENT_LIMITS.images) return false
    this.attachError = `A message has ${AGENT_LIMITS.images} images or fewer.`
    return true
  }

  removeAttachment = (attachment: Attachment) => {
    URL.revokeObjectURL(attachment.url)
    this.attachments = this.attachments.filter(entry => entry !== attachment)
  }

  attachName = (attachment: Attachment) => attachment.image.name ?? 'Image'

  pickImages = (event: Event) => {
    const input = event.target as HTMLInputElement
    const files = imageFiles(input.files)
    input.value = ''
    void this.addImages(files)
  }

  pasteImages = (event: ClipboardEvent) => {
    const files = imageFiles(event.clipboardData?.files)
    if (files.length === 0) return
    event.preventDefault()
    void this.addImages(files)
  }

  dragOver = (event: DragEvent) => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
  }

  dropImages = (event: DragEvent) => {
    const files = imageFiles(event.dataTransfer?.files)
    if (files.length === 0) return
    event.preventDefault()
    void this.addImages(files)
  }

  get entries(): readonly SetupEntry[] {
    return this.agent?.transcript ?? []
  }

  isFrom = (entry: SetupEntry, from: SetupEntry['from']) => entry.from === from

  get samples() {
    return SAMPLE_DROPS.map(sample => {
      const on = sample.id === this.draft.sample
      return {
        sample,
        on,
        chips: sample.colours.length ? sample.colours : ['#ffffff'],
        style: css(
          'display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 6px 12px; ' +
            'border-radius: 8px; background: var(--card); text-align: left; cursor: pointer; ' +
            `font: inherit; color: inherit; border: 2px solid ${on ? 'var(--primary)' : 'var(--border)'}`,
        ),
      }
    })
  }

  chip = (hex: string) =>
    css(
      'width: 20px; height: 20px; margin-right: -4px; border-radius: 50%; border: 2px solid var(--card); ' +
        `box-shadow: 0 0 0 1px var(--input); background: ${hex}`,
    )

  pickSample = async (sample: SampleDrop) => {
    if (this.agent) await this.agent.drop(sample.colours, this.draft, sample.livery)
    else this.draft.dropColours(sample.colours, sample.livery)
    this.draft.sample = sample.id
  }

  setComposer = (value: string) => (this.composer = value)

  /** Enter sends the answer; Shift and Enter makes a new line, for a list. */
  sendOnEnter = (event: KeyboardEvent) => {
    // An Enter of an input method ends a word, for example in Japanese: it does not send.
    if (event.key !== 'Enter' || event.shiftKey || endsWord(event)) return
    void this.send(event)
  }

  send = async (event: Event) => {
    event.preventDefault()
    const agent = this.agent
    if (!agent || this.busy) return
    const text = this.composer
    const attachments = this.attachments
    if (text.trim() === '' && attachments.length === 0) return
    // The person sees the own message and the reply.
    this.#follow = true
    this.composer = ''
    this.attachments = []
    this.attachError = ''
    const images = attachments.map(attachment => attachment.image)
    for (const attachment of attachments) URL.revokeObjectURL(attachment.url)
    if (agent.takesImages) {
      await agent.answer(text, this.draft, images)
      return
    }
    // An agent that does not read images takes their colours.
    if (text.trim() !== '') await agent.answer(text, this.draft)
    const colours = images.flatMap(image => image.colours)
    if (colours.length > 0) await agent.drop(colours, this.draft)
  }

  // The form.

  setName = (value: string) => this.draft.setName(value)
  setDate = (value: string) => this.draft.setDate(value)
  setStart = (value: string) => this.draft.setStart(value)
  setLength = (value: string) => this.draft.setMinutes(Number(value))
  setZone = (value: unknown) => {
    if (isZone(value)) this.draft.setZone(value.zone)
  }

  get lengths() {
    const list = SETUP_LENGTHS.includes(this.draft.minutes)
      ? SETUP_LENGTHS
      : [...SETUP_LENGTHS, this.draft.minutes].sort((a, b) => a - b)
    return list.map(minutes => ({ value: String(minutes), label: `${minutes} minutes` }))
  }

  get zones(): readonly TimeZone[] {
    return timeZones(this.draft.zone)
  }

  /** The zone of the draft, as an item of the list. */
  get zone(): TimeZone {
    return timeZone(this.draft.zone)
  }

  /** True while the draft has the zone of this computer: the form says where it comes from. */
  get zoneIsOwn(): boolean {
    return this.draft.zone === browserZone()
  }

  get lengthValue(): string {
    return String(this.draft.minutes)
  }

  /** The texts of the livery: the names of the remove buttons. */
  get texts() {
    return meetingTexts(this.livery.texts)
  }

  get agenda() {
    const { removeAgendaItem } = this.texts
    return this.draft.agenda.map((item, index) => ({
      ...item,
      n: index + 1,
      removeLabel: fillText(removeAgendaItem, { title: item.title }),
    }))
  }

  /** How the agenda fits: `15 of 30 min planned`, or `35 of 30 min, 5 over` as a warning. */
  get fit() {
    const { total, minutes, fit } = this.draft
    const over = fit.state === 'over'
    return {
      state: fit.state,
      text: over
        ? `${total} of ${minutes} min, ${fit.minutes} over`
        : `${total} of ${minutes} min planned`,
      style: over ? OVER_END : SMALL_END,
    }
  }

  setItemDraft = (value: string) => (this.itemDraft = value)

  addItem = (event: Event) => {
    event.preventDefault()
    if (this.itemDraft.trim() === '') return
    this.draft.addAgendaItem(this.itemDraft)
    this.itemDraft = ''
  }

  removeItem = (id: string) => this.draft.removeAgendaItem(id)

  get documents() {
    return this.draft.documents.map(document => ({
      ...document,
      label: kindLabel(document.kind),
      from: document.source === 'linked' ? 'Linked' : 'New',
      fromLabel: document.source === 'linked' ? 'linked' : 'new',
      removeLabel: fillText(this.texts.removeDocument, { title: document.title }),
    }))
  }

  readonly kinds = SETUP_KINDS

  setDocKind = (value: string) => {
    const kind = SETUP_KINDS.find(entry => entry.kind === value)?.kind
    if (kind) this.docKind = kind
  }

  setDocDraft = (value: string) => (this.docDraft = value)

  /** The most documents of the room, or undefined. */
  get maxDocuments(): number | undefined {
    return this.args.maxDocuments
  }

  /** The meeting has as many documents as the room keeps: the form adds no more. */
  get atDocumentLimit(): boolean {
    const max = this.maxDocuments
    return max !== undefined && this.draft.documents.length >= max
  }

  /** The meeting has more documents than the room keeps, for example from an agent. */
  get overDocumentLimit(): boolean {
    const max = this.maxDocuments
    return max !== undefined && this.draft.documents.length > max
  }

  addDocument = (event: Event) => {
    event.preventDefault()
    if (this.docDraft.trim() === '' || this.atDocumentLimit) return
    this.draft.newDocument(this.docKind, this.docDraft)
    this.docDraft = ''
  }

  removeDocument = (id: string) => this.draft.removeDocument(id)

  /** The documents of `@library` that the meeting does not have yet. */
  get linkable(): (LibraryDocument & { label: string })[] {
    const linked = new Set(this.draft.documents.map(document => document.doc))
    return (this.args.library ?? [])
      .filter(document => !linked.has(document.doc))
      .map(document => ({ ...document, label: `${kindLabel(document.kind)}: ${document.title}` }))
  }

  @tracked linkChoice: string | undefined

  /** The chosen document, or the first one that the meeting can link. */
  get linkValue(): string | undefined {
    const linkable = this.linkable
    return linkable.find(document => document.doc === this.linkChoice)?.doc ?? linkable[0]?.doc
  }

  setLink = (value: string) => (this.linkChoice = value)

  /** Links the chosen document of the library, as the agent's `linkDocument` does. */
  linkDocument = (event: Event) => {
    event.preventDefault()
    if (this.atDocumentLimit) return
    const document = this.linkable.find(entry => entry.doc === this.linkValue)
    if (document)
      this.draft.linkDocument({ doc: document.doc, kind: document.kind, title: document.title })
  }

  // The livery card.

  get tokens() {
    const tokens: { key: LiveryColour; label: string }[] = [
      { key: 'accent', label: 'Accent' },
      { key: 'accentForeground', label: 'Text on accent' },
      { key: 'background', label: 'Background' },
      { key: 'foreground', label: 'Text' },
      { key: 'tile', label: 'Video tile' },
    ]
    return tokens.map(token => ({
      ...token,
      id: this.fieldId(`colour-${token.key}`),
      value: this.livery[token.key],
    }))
  }

  /** The host named a brand, so the room shows it in place of Inlay. */
  get hasBrand(): boolean {
    return this.livery.brand.trim() !== '' && this.livery.brand !== DEFAULT_LIVERY.brand
  }

  /** The agenda, as the join screen has it: `3 items, 15 min`, and the titles. */
  get agendaSummary(): string {
    const count = this.draft.agenda.length
    return `${count === 1 ? '1 item' : `${count} items`}, ${this.draft.total} min`
  }

  get agendaTitles(): string {
    return this.draft.agenda.map(({ title }) => title).join(', ')
  }

  /** The three colours that a host chooses first. The page makes the others from them. */
  get mainTokens() {
    return this.tokens.filter(({ key }) => MAIN_COLOURS.includes(key))
  }

  get otherTokens() {
    return this.tokens.filter(({ key }) => !MAIN_COLOURS.includes(key))
  }

  /** The look is one line. Change shows its fields. */
  @tracked lookOpen = false
  toggleLook = () => (this.lookOpen = !this.lookOpen)

  /** The field for hex codes shows. */
  @tracked pasting = false
  togglePaste = () => (this.pasting = !this.pasting)

  /** `Inlay default`, or the brand that the host named. */
  get lookName(): string {
    const { livery } = this
    return hasDefaultLook(livery) && livery.brand === DEFAULT_LIVERY.brand
      ? 'Inlay default'
      : livery.brand
  }

  setColour = (key: LiveryColour, value: string) => this.draft.setColour(key, value)
  setBrand = (value: string) => this.draft.setBrand(value)
  setRadius = (value: string) => this.draft.setRadius(value)
  setFont = (value: string) => this.draft.setFont(value)
  resetLivery = () => this.draft.resetLivery()
  setPaste = (value: string) => (this.paste = value)

  usePaste = (event: Event) => {
    event.preventDefault()
    if (this.draft.pasteColours(this.paste)) this.paste = ''
  }

  readonly fonts = LIVERY_FONTS

  get radiusOptions(): readonly { value: string; label: string }[] {
    return LIVERY_RADII.some(radius => radius.value === this.livery.radius)
      ? LIVERY_RADII
      : [...LIVERY_RADII, { value: this.livery.radius, label: this.livery.radius }]
  }

  get fontKey(): string {
    return liveryFont(this.livery).key
  }

  get textsLine(): string {
    const { fromDefault, total } = textsFromDefault(this.livery.texts)
    return `English, ${fromDefault} of ${total} from the default catalog`
  }

  get checks() {
    const { accent, accentForeground, background, foreground } = this.livery
    const read = (what: string, a: string, b: string) => {
      const ratio = contrast(a, b)
      const passes = ratio >= CONTRAST_LIMIT
      return {
        passes,
        text: `${what} is ${passes ? 'easy' : 'hard'} to read, ${ratio.toFixed(1)} to 1.`,
        style: css(
          `margin: 0; font-size: 14px; color: var(--${passes ? 'muted-foreground' : 'warn-fg'}); ` +
            `font-weight: ${passes ? 400 : 500}`,
        ),
      }
    }
    const white = accentForeground.toLowerCase() === '#ffffff'
    const text = read('The text on the background', foreground, background)
    // The text on the background is a line only when it has a problem.
    return [
      read(`${white ? 'White' : 'The text'} on the main colour`, accentForeground, accent),
      ...(text.passes ? [] : [text]),
    ]
  }

  get drops() {
    return dropRoles(this.draft.roles).map(drop => ({
      ...drop,
      style: css(
        `width: 18px; height: 18px; border-radius: 50%; border: 1px solid var(--input); background: ${drop.hex}`,
      ),
    }))
  }

  // The preview of the guest.

  get previewStyle(): SafeString {
    const l = this.livery
    return css(
      `--inlay-meeting-accent: ${l.accent}; --inlay-meeting-accent-foreground: ${l.accentForeground}; ` +
        `--inlay-meeting-background: ${l.background}; --inlay-meeting-foreground: ${l.foreground}; ` +
        `--inlay-meeting-tile: ${l.tile}; --inlay-meeting-radius: ${l.radius}; ` +
        `--inlay-meeting-font: ${liveryFont(l).css}; ` +
        '--line: color-mix(in srgb, var(--inlay-meeting-foreground) 22%, var(--inlay-meeting-background)); ' +
        '--soft: color-mix(in srgb, var(--inlay-meeting-foreground) 72%, var(--inlay-meeting-background)); ' +
        'overflow: hidden; border: 1px solid var(--line); ' +
        'background: var(--inlay-meeting-background); ' +
        'color: var(--inlay-meeting-foreground); font-family: var(--inlay-meeting-font); ' +
        'border-radius: var(--inlay-meeting-radius)',
    )
  }

  get when(): string {
    const d = this.draft
    return setupWhen(d.date, d.start, d.minutes, d.zone)
  }

  // The header.

  get opened(): boolean {
    return this.status === 'open'
  }

  get opening(): boolean {
    return this.status === 'opening'
  }

  /** "Open the room" waits while the room opens, and while the meeting has too many documents. */
  get cannotOpen(): boolean {
    return this.opening || this.overDocumentLimit
  }

  readonly brandLimit = ROOM_BRAND_LIMIT

  /** Back of the bar: the check step goes back to the interview, the rest leaves the page. */
  leave = () => {
    if (this.m.can.back) this.m.back()
    else this.args.onBack?.()
  }

  saveDraft = () => this.args.onSaveDraft?.(this.draft.preset())

  openTheRoom = () => {
    if (this.cannotOpen || !this.m.can.openRoom) return
    this.m.openRoom()
  }

  /** The work of `createRoom`: writes the setup into the meeting, then opens the room. */
  async #createRoom(): Promise<void> {
    const preset = this.draft.preset()
    const { meeting, createDocument, newId } = this.args
    try {
      if (meeting)
        await openRoom(meeting, preset, {
          host: this.args.user ?? 'host',
          createDocument: createDocument ?? (() => Promise.reject(new Error('No document store.'))),
          newId,
        })
    } catch {
      this.m.roomFailed()
      return
    }
    this.m.roomOpened()
    this.args.onOpenRoom?.(preset)
  }

  get openFailed(): boolean {
    return this.status === 'failed'
  }

  <template>
    <div
      data-test-inlay-meeting-setup
      data-state={{this.status}}
      data-mode={{this.mode}}
      data-step={{if this.withAgent this.step}}
      data-voice={{if this.voice this.voice.state}}
      data-inlay-meeting-setup-talking={{this.talking}}
      style={{this.pageStyle}}
      ...attributes
    >
      {{! The wrapper of a Joinery select is as wide as its select; in a field it takes the width. }}
      <style>
        [data-inlay-setup-wide] > .jn-native-select-wrapper {
          width: 100%;
        }
        /* By hand: the form at the left, and what the guest sees at the right. */
        [data-inlay-setup-hand] {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(320px, 480px);
          min-height: calc(100vh - 65px);
        }
        [data-inlay-setup-hand-form] {
          padding: 32px 48px 48px;
          background: var(--card);
        }
        [data-inlay-setup-hand-form] > section {
          max-width: 680px;
        }
        [data-inlay-setup-hand-side] {
          display: flex;
          flex-direction: column;
          gap: 28px;
          padding: 32px 36px 48px;
          border-inline-start: 1px solid var(--border);
          background: var(--muted);
        }
        [data-inlay-setup-times] {
          display: grid;
          grid-template-columns: 1.2fr 0.9fr 0.9fr 1.5fr;
          gap: 12px;
        }
        @media (max-width: 1023px) {
          [data-inlay-setup-hand] {
            grid-template-columns: minmax(0, 1fr);
          }
          [data-inlay-setup-hand-side] {
            border-inline-start: 0;
            border-block-start: 1px solid var(--border);
          }
        }
        @media (max-width: 767px) {
          [data-inlay-setup-hand-form],
          [data-inlay-setup-hand-side] {
            padding: 20px 16px 32px;
          }
          [data-inlay-setup-times] {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        .inlay-setup-zone {
          width: 100%;
          height: auto;
          min-height: 44px;
          border: 1px solid var(--input);
          border-radius: 8px;
          background: var(--card);
          box-shadow: none;
        }
        .inlay-setup-zone input {
          font-size: 15px;
          text-overflow: ellipsis;
        }
        @keyframes inlay-setup-pulse {
          from {
            opacity: 0.25;
          }
          to {
            opacity: 1;
          }
        }
        @keyframes inlay-setup-wave {
          0%,
          100% {
            transform: scaleY(1);
            opacity: 0.5;
          }
          50% {
            transform: scaleY(3);
            opacity: 1;
          }
        }
        @keyframes inlay-setup-fade {
          from {
            opacity: 0.35;
          }
          to {
            opacity: 1;
          }
        }
        @keyframes inlay-setup-spin {
          to {
            transform: rotate(360deg);
          }
        }
        [data-inlay-setup-dot] {
          animation: inlay-setup-pulse 0.9s ease-in-out infinite alternate;
        }
        [data-inlay-setup-dot='2'] {
          animation-delay: 0.3s;
        }
        [data-inlay-setup-dot='3'] {
          animation-delay: 0.6s;
        }
        [data-inlay-setup-spin] {
          animation: inlay-setup-spin 1s linear infinite;
        }
        /* Reduce motion: no movement, but the dots and the bars still fade, so the page shows
           that it works. */
        @media (prefers-reduced-motion: reduce) {
          [data-inlay-setup-spin] {
            animation: none;
          }
          [data-test-inlay-setup-voice-bar] {
            animation-name: inlay-setup-fade !important;
          }
        }
        @media (min-width: 1100px) {
          [data-inlay-setup-talk-grid][data-voice-on] {
            grid-template-columns: minmax(0, 1fr) 300px !important;
          }
          [data-inlay-setup-talk-grid][data-voice-on] > [data-inlay-setup-voice-aside] {
            display: flex !important;
          }
          [data-inlay-setup-talk-grid][data-voice-on] [data-inlay-setup-thread-summary] {
            display: none !important;
          }
        }
        /* Less than a desktop: the mark of the brand shows without its words, so the name of the
           meeting has room. */
        @media (max-width: 1023px) {
          [data-inlay-setup-brand-words] {
            display: none !important;
          }
        }
        /* A narrow window: the modes are a second row of the bar, as wide as the bar. */
        @media (max-width: 767px) {
          [data-inlay-setup-bar] {
            gap: 6px !important;
            padding-inline: 12px !important;
          }
          /* The name of the meeting needs the room: the main action is narrower. */
          [data-test-inlay-setup-main] {
            padding-inline: 12px !important;
          }
          [data-inlay-setup-host-brand] {
            display: none !important;
          }
          [data-test-inlay-setup-crumb] {
            font-size: 15px !important;
          }
          [data-inlay-setup-name] {
            flex-direction: column;
            align-items: flex-start !important;
            gap: 1px !important;
          }
          [data-inlay-setup-modes] {
            order: 10;
            flex: 1 0 100%;
          }
          [data-inlay-setup-modes] > button {
            flex: 1;
          }
          [data-inlay-setup-save-rest] {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
          }
        }
        @media (max-width: 640px) {
          [data-inlay-meeting-setup-talking] [data-inlay-setup-foot] {
            display: none !important;
          }
          [data-inlay-meeting-setup-talking] [data-test-inlay-setup-body] {
            padding: 10px 12px 0 !important;
          }
          [data-test-inlay-setup-voice] {
            grid-template-columns: auto minmax(0, 1fr) auto !important;
            gap: 8px !important;
            padding: 12px 0 14px !important;
          }
          [data-test-inlay-setup-voice] [data-inlay-setup-voice-label],
          [data-inlay-setup-voice-switch],
          [data-inlay-setup-voice-pick] {
            display: none !important;
          }
          /* Six bars on each side of the big button: the ones near it. */
          [data-inlay-setup-voice-bars='left'] > :nth-child(-n + 10),
          [data-inlay-setup-voice-bars='right'] > :nth-child(n + 7) {
            display: none;
          }
          [data-test-inlay-setup-voice-microphone] {
            max-width: 100% !important;
          }
          [data-test-inlay-setup-voice-read],
          [data-test-inlay-setup-voice-end] {
            width: 44px;
            padding: 0 !important;
            justify-content: center;
          }
        }
      </style>
      <header data-inlay-setup-bar style={{HEADER}}>
        {{#if (has-block 'brand')}}
          <div data-inlay-setup-host-brand style='display: flex; align-items: center; gap: 12px'>
            {{yield to='brand'}}
          </div>
        {{else if this.ownBrand}}
          <div
            data-test-inlay-setup-brand-mark
            style='flex: none; display: flex; align-items: center; gap: 10px'
          >
            <svg width='30' height='30' viewBox='0 0 64 64' role='img' aria-label='Inlay'>
              <defs><linearGradient id='{{this.id}}-lg' x1='0' y1='0' x2='1' y2='1'><stop
                    offset='0'
                    stop-color='#10b981'
                  /><stop offset='1' stop-color='#065f46' /></linearGradient></defs>
              <rect width='64' height='64' rx='14' fill='url(#{{this.id}}-lg)' />
              <path
                d='M14 14H50a4 4 0 0 1 4 4V46a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4ZM32 17.6 17.6 32 32 46.4 46.4 32Z'
                fill='#ffffff'
                fill-rule='evenodd'
              />
              <rect
                x='-8.5'
                y='-8.5'
                width='17'
                height='17'
                rx='2.4'
                fill='#f59e0b'
                transform='translate(32 32) rotate(45)'
              />
            </svg>
            <span
              data-inlay-setup-brand-words
              style='font-weight: 700; font-size: 18px; letter-spacing: -0.01em'
            >Inlay</span>
            <span
              data-inlay-setup-brand-words
              style='padding: 1px 9px; border-radius: 999px; background: var(--accent); color: var(--primary); font-size: 12px; font-weight: 700'
            >Meets</span>
          </div>
        {{/if}}
        {{#if @onBack}}
          <button
            type='button'
            aria-label='Back'
            data-test-inlay-setup-leave
            disabled={{this.opening}}
            style={{BACK}}
            {{on 'click' this.leave}}
          ><svg
              aria-hidden='true'
              width='22'
              height='22'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              stroke-width='2'
              stroke-linecap='round'
              stroke-linejoin='round'
            ><path d='M15 18l-6-6 6-6' /></svg></button>
        {{/if}}
        <div data-inlay-setup-name style={{BAR_NAME}}>
          <span data-test-inlay-setup-crumb style={{BAR_TITLE}}>
            {{if this.title this.title 'New meeting'}}
          </span>
          <span data-test-inlay-setup-status style={{this.statusStyle}}>{{this.statusLabel}}</span>
        </div>
        {{#if this.hasAgent}}
          <div
            role='group'
            aria-label='How to set up the meeting'
            data-inlay-setup-modes
            data-test-inlay-setup-mode={{this.mode}}
            style={{MODES}}
          >
            <button
              type='button'
              aria-pressed={{if this.withAgent 'true' 'false'}}
              style={{this.segments.agent}}
              {{on 'click' (fn this.setMode 'agent')}}
            >With the agent</button>
            <button
              type='button'
              aria-pressed={{if this.withAgent 'false' 'true'}}
              style={{this.segments.hand}}
              {{on 'click' (fn this.setMode 'hand')}}
            >By hand</button>
          </div>
        {{/if}}
        {{#if @onSaveDraft}}
          <Button
            @variant='outline'
            data-test-inlay-setup-save
            style={{PLAIN}}
            {{on 'click' this.saveDraft}}
          >Save<span data-inlay-setup-save-rest>&nbsp;the draft</span></Button>
        {{/if}}
        {{! One main action. It follows the machine: the check comes before the room. }}
        {{#if this.talking}}
          <Button
            data-test-inlay-setup-review
            data-test-inlay-setup-main
            data-ready={{if this.ready 'true' 'false'}}
            style={{if this.ready PRIMARY SECONDARY}}
            {{on 'click' this.review}}
          >Check the meeting</Button>
        {{else}}
          <Button
            data-test-inlay-setup-open
            data-test-inlay-setup-main
            disabled={{this.cannotOpen}}
            style={{PRIMARY}}
            {{on 'click' this.openTheRoom}}
          >{{if this.opening 'Opening…' 'Open the room'}}</Button>
        {{/if}}
        {{yield to='end'}}
      </header>
      {{#if this.openFailed}}
        <div role='alert' data-test-inlay-setup-open-error style={{BAR_ALERT}}>
          The room did not open. Try again.
        </div>
      {{/if}}

      <div data-test-inlay-setup-body style={{this.bodyStyle}}>
        <div
          role='heading'
          aria-level={{this.level}}
          data-test-inlay-setup-heading
          style={{HIDDEN_TEXT}}
        >
          Set up the meeting
        </div>

        {{#if this.talking}}
          <section
            data-test-inlay-setup-interview
            data-busy={{if this.busy 'true' 'false'}}
            aria-labelledby='{{this.id}}-int'
            style={{TALK}}
          >
            <div style='display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px'>
              <h2
                id='{{this.id}}-int'
                data-inlay-setup-int-title
                style={{HIDDEN_TEXT}}
              >Interview</h2>
              {{#if this.activity}}
                <span data-test-inlay-setup-activity style={{ACTIVITY}}>
                  <span
                    aria-hidden='true'
                    style='width: 6px; height: 6px; border-radius: 50%; background: currentColor'
                  ></span>{{this.activity}}</span>
              {{/if}}
              <span data-test-inlay-setup-progress style={{SMALL}}>
                {{this.progress}}
              </span>
            </div>

            <div data-inlay-setup-talk-grid data-voice-on={{this.voiceOn}} style={{this.talkGrid}}>
              <div style={{THREAD_BOX}}>
                <div
                  data-test-inlay-setup-thread
                  role='region'
                  tabindex='0'
                  aria-label='Conversation'
                  id={{this.fieldId 'thread'}}
                  style={{THREAD}}
                  {{on 'scroll' this.scrolled}}
                >
                  {{this.followThread this.entries this.hearing this.agentStatus this.busy}}
                  <ol style={{LOG}} aria-live='polite'>
                    {{#each this.entries key='id' as |entry|}}
                      {{#if (this.isFrom entry 'agent')}}
                        <li style={{AGENT_ROW}}>
                          <span aria-hidden='true' style={{AGENT_MARK}}><svg
                              width='16'
                              height='16'
                              viewBox='0 0 24 24'
                              fill='none'
                              stroke='currentColor'
                              stroke-width='2'
                              stroke-linecap='round'
                              stroke-linejoin='round'
                            ><path
                                d='M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z'
                              /></svg></span>
                          <p data-test-inlay-setup-agent style={{AGENT}}>{{entry.text}}</p>
                        </li>
                      {{else if (this.isFrom entry 'person')}}
                        <li style='align-self: flex-end; max-width: min(560px, 88%)'>
                          <p data-test-inlay-setup-answer style={{PERSON}}>{{entry.text}}</p>
                          {{#if entry.attached}}
                            <p data-test-inlay-setup-attached style={{ATTACHED}}>
                              {{#each entry.attached as |name|}}<span>{{name}}</span>{{/each}}
                            </p>
                          {{/if}}
                        </li>
                      {{else if (this.isFrom entry 'summary')}}
                        {{#if (this.isLastSummary entry)}}
                          <li
                            data-inlay-setup-thread-summary
                            style='margin-left: 44px; display: flex; flex-direction: column; gap: 8px'
                          >
                            <span style={{SMALL}}>The meeting so far</span>
                            <SetupSummary @setup={{this}} />
                          </li>
                        {{/if}}
                      {{else if (this.isFrom entry 'step')}}
                        <li
                          data-test-inlay-setup-step
                          data-done={{if (this.isDone entry) 'true' 'false'}}
                          style={{STEP}}
                        >
                          {{#if (this.isDone entry)}}
                            <svg
                              aria-hidden='true'
                              width='16'
                              height='16'
                              viewBox='0 0 24 24'
                              fill='none'
                              stroke='var(--primary)'
                              stroke-width='2.4'
                              stroke-linecap='round'
                              stroke-linejoin='round'
                            ><path d='M5 12l5 5 9-10' /></svg>
                          {{else}}
                            <svg
                              aria-hidden='true'
                              data-inlay-setup-spin
                              width='16'
                              height='16'
                              viewBox='0 0 24 24'
                              fill='none'
                              stroke='var(--primary)'
                              stroke-width='2.4'
                              stroke-linecap='round'
                            ><path d='M12 3a9 9 0 1 1-9 9' /></svg>
                          {{/if}}
                          <span data-test-inlay-setup-step-text>{{entry.text}}</span>
                        </li>
                      {{else if (this.isLastDrops entry)}}
                        <li
                          style='margin-left: 44px; display: flex; flex-direction: column; gap: 8px'
                        >
                          <span style={{SMALL}}>Sample drops. Select one to see what the agent does
                            with it.</span>
                          <div style='display: flex; flex-wrap: wrap; gap: 8px'>
                            {{#each this.samples key='sample.id' as |item|}}
                              <button
                                type='button'
                                data-test-inlay-setup-sample={{item.sample.id}}
                                aria-pressed={{if item.on 'true' 'false'}}
                                style={{item.style}}
                                {{on 'click' (fn this.pickSample item.sample)}}
                              >
                                <span aria-hidden='true' style='display: flex'>
                                  {{#each item.chips as |hex|}}
                                    <span style={{this.chip hex}}></span>
                                  {{/each}}
                                </span>
                                <span
                                  style='margin-left: 6px; font-weight: 600'
                                >{{item.sample.label}}</span>
                                <span style={{SMALL}}>{{item.sample.kind}}</span>
                              </button>
                            {{/each}}
                          </div>
                        </li>
                      {{/if}}
                    {{/each}}
                  </ol>

                  {{#if this.hearing}}
                    <p data-test-inlay-setup-hearing style={{HEARING}}>{{this.hearing}}</p>
                  {{/if}}
                  <div style={{WORKING}}>
                    {{#if this.busy}}
                      <span aria-hidden='true' style='display: flex; gap: 4px'>
                        <span
                          data-inlay-setup-dot='1'
                          style='width: 6px; height: 6px; border-radius: 50%; background: var(--primary)'
                        ></span>
                        <span
                          data-inlay-setup-dot='2'
                          style='width: 6px; height: 6px; border-radius: 50%; background: var(--primary)'
                        ></span>
                        <span
                          data-inlay-setup-dot='3'
                          style='width: 6px; height: 6px; border-radius: 50%; background: var(--primary)'
                        ></span>
                      </span>
                    {{/if}}
                    <span
                      data-test-inlay-setup-agent-status
                      role='status'
                      style={{if this.stepShowsStatus HIDDEN_TEXT}}
                    >{{this.agentStatus}}</span>
                  </div>
                </div>
                {{#if this.unseen}}
                  <button
                    type='button'
                    data-test-inlay-setup-new-reply
                    style={{NEW_REPLY}}
                    {{on 'click' this.toLatest}}
                  >
                    <svg
                      aria-hidden='true'
                      width='14'
                      height='14'
                      viewBox='0 0 24 24'
                      fill='none'
                      stroke='currentColor'
                      stroke-width='2.2'
                      stroke-linecap='round'
                      stroke-linejoin='round'
                    ><path d='M12 5v14M6 13l6 6 6-6' /></svg>
                    New reply
                  </button>
                {{/if}}
              </div>
              {{#if this.voiceOn}}
                <SetupVoiceDraft @setup={{this}} />
              {{/if}}
            </div>

            {{#if this.voiceOn}}
              <div data-test-inlay-setup-voice style={{VOICE_BAR}}>
                <div style={{VOICE_START}}>
                  {{#if this.canReadAloud}}
                    <button
                      type='button'
                      data-test-inlay-setup-voice-read
                      aria-label='Read replies aloud'
                      aria-pressed={{if this.readAloud 'true' 'false'}}
                      style={{this.readLook}}
                      {{on 'click' this.toggleReadAloud}}
                    >
                      <svg
                        aria-hidden='true'
                        width='16'
                        height='16'
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        stroke-width='2'
                        stroke-linecap='round'
                        stroke-linejoin='round'
                      >{{#if this.readAloud}}<path
                            d='M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14'
                          />{{else}}<path
                            d='M11 5 6 9H3v6h3l5 4zM22 9l-6 6M16 9l6 6'
                          />{{/if}}</svg>
                      <span data-inlay-setup-voice-label>Read replies aloud</span>
                      <span
                        aria-hidden='true'
                        data-inlay-setup-voice-switch
                        style={{this.readSwitch}}
                      ><span style={{this.readKnob}}></span></span>
                    </button>
                    {{#if this.voiceChoices.length}}
                      <label data-inlay-setup-voice-pick style={{VOICE_PICK}}>
                        Voice
                        <NativeSelect
                          data-test-inlay-setup-voice-voice
                          style={{VOICE_SELECT}}
                          @value={{this.voiceValue}}
                          @onValueChange={{this.chooseVoice}}
                          as |s|
                        >
                          {{#each this.voiceChoices key='value' as |choice|}}
                            <s.Option
                              @value={{choice.value}}
                              data-test-inlay-setup-voice-voice-option
                            >{{choice.label}}</s.Option>
                          {{/each}}
                        </NativeSelect>
                      </label>
                    {{/if}}
                  {{/if}}
                </div>
                <div style={{VOICE_MIDDLE}}>
                  <div style={{VOICE_ROW}}>
                    <span
                      aria-hidden='true'
                      data-test-inlay-setup-voice-bars
                      data-inlay-setup-voice-bars='left'
                      data-working={{if this.voiceWorking 'true'}}
                      data-level={{this.voiceLevel}}
                      style={{VOICE_BARS}}
                    >
                      {{#each this.voiceBars.left as |look|}}
                        <span data-test-inlay-setup-voice-bar style={{look}}></span>
                      {{/each}}
                    </span>
                    <span style='position: relative; display: grid; place-items: center'>
                      {{#if this.ringOn}}
                        <span
                          aria-hidden='true'
                          data-inlay-setup-ring
                          style={{this.ringLook}}
                        ></span>
                      {{/if}}
                      <button
                        type='button'
                        data-test-inlay-setup-voice-orb
                        aria-label={{this.orb.label}}
                        disabled={{this.orb.disabled}}
                        style={{this.orb.look}}
                        {{on 'click' this.pressOrb}}
                      >
                        <svg
                          aria-hidden='true'
                          width='28'
                          height='28'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          stroke-width='2'
                          stroke-linecap='round'
                          stroke-linejoin='round'
                        >{{#if this.voice.muted}}<rect
                              x='9'
                              y='3'
                              width='6'
                              height='12'
                              rx='3'
                            /><path d='M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18' />{{else}}<rect
                              x='9'
                              y='3'
                              width='6'
                              height='12'
                              rx='3'
                            /><path d='M5 11a7 7 0 0 0 14 0M12 18v3' />{{/if}}</svg>
                      </button>
                    </span>
                    <span
                      aria-hidden='true'
                      data-inlay-setup-voice-bars='right'
                      style={{VOICE_BARS}}
                    >
                      {{#each this.voiceBars.right as |look|}}
                        <span data-test-inlay-setup-voice-bar style={{look}}></span>
                      {{/each}}
                    </span>
                  </div>
                  <span
                    data-test-inlay-setup-voice-line
                    role='status'
                    style={{SMALL}}
                  >{{this.voiceLine}}</span>
                  {{#if this.stopLabel}}
                    <button
                      type='button'
                      data-test-inlay-setup-voice-stop
                      style={{VOICE_STOP}}
                      {{on 'click' this.pressStop}}
                    >
                      <svg aria-hidden='true' width='12' height='12' viewBox='0 0 24 24'><rect
                          x='5'
                          y='5'
                          width='14'
                          height='14'
                          rx='2'
                          fill='currentColor'
                        /></svg>
                      {{this.stopLabel}}
                    </button>
                  {{/if}}
                  {{#if this.microphonePaused}}
                    <span data-test-inlay-setup-voice-paused style={{VOICE_PAUSED}}>
                      <svg
                        aria-hidden='true'
                        width='14'
                        height='14'
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        stroke-width='2'
                        stroke-linecap='round'
                        stroke-linejoin='round'
                      ><rect x='9' y='3' width='6' height='12' rx='3' /><path
                          d='M5 11a7 7 0 0 0 14 0M12 18v3M3 3l18 18'
                        /></svg>
                      Microphone paused while the agent answers
                    </span>
                  {{else if this.microphones.length}}
                    <NativeSelect
                      data-test-inlay-setup-voice-microphone
                      aria-label='Microphone'
                      style={{VOICE_SELECT}}
                      @value={{this.microphoneValue}}
                      @onValueChange={{this.chooseMicrophone}}
                      as |s|
                    >
                      {{#each this.microphones key='id' as |microphone|}}
                        <s.Option
                          @value={{microphone.id}}
                          data-test-inlay-setup-voice-microphone-option
                        >{{microphone.label}}</s.Option>
                      {{/each}}
                    </NativeSelect>
                  {{/if}}
                  {{#if this.voiceAudio}}
                    <span
                      data-test-inlay-setup-voice-audio
                      style='font-size: 12px; color: var(--muted-foreground)'
                    >{{this.voiceAudio}}</span>
                  {{/if}}
                </div>
                <button
                  type='button'
                  data-test-inlay-setup-voice-end
                  aria-label='Type instead'
                  style={{VOICE_END}}
                  {{on 'click' this.endVoice}}
                >
                  <svg
                    aria-hidden='true'
                    width='16'
                    height='16'
                    viewBox='0 0 24 24'
                    fill='none'
                    stroke='currentColor'
                    stroke-width='2'
                    stroke-linecap='round'
                  ><path d='M6 6l12 12M18 6 6 18' /></svg>
                  <span data-inlay-setup-voice-label>Type instead</span>
                </button>
              </div>
            {{else}}

              <form
                data-test-inlay-setup-composer-form
                style={{COMPOSER_FORM}}
                {{on 'submit' this.send}}
                {{on 'dragover' this.dragOver}}
                {{on 'drop' this.dropImages}}
              >
                {{#if this.attachments.length}}
                  <ul aria-label='Images of the next message' style={{ATTACHMENTS}}>
                    {{#each this.attachments as |attachment|}}
                      <li data-test-inlay-setup-attachment style={{ATTACHMENT}}>
                        <img src={{attachment.url}} alt='' style={{THUMB}} />
                        <span
                          data-test-inlay-setup-attachment-name
                          style={{ATTACHMENT_NAME}}
                        >{{this.attachName attachment}}</span>
                        <button
                          type='button'
                          aria-label='Remove {{this.attachName attachment}}'
                          style={{REMOVE_IMAGE}}
                          {{on 'click' (fn this.removeAttachment attachment)}}
                        >×</button>
                      </li>
                    {{/each}}
                  </ul>
                {{/if}}
                <div style={{COMPOSER_ROW}}>
                  <label for={{this.fieldId 'composer'}} style={{HIDDEN}}>Message to the agent</label>
                  <Textarea
                    id={{this.fieldId 'composer'}}
                    data-test-inlay-setup-composer
                    rows='2'
                    autocomplete='off'
                    placeholder='Tell the agent, give the address of your site, or paste a screenshot'
                    style={{COMPOSER}}
                    @value={{this.composer}}
                    @onValueChange={{this.setComposer}}
                    {{on 'keydown' this.sendOnEnter}}
                    {{on 'paste' this.pasteImages}}
                  />
                  <label style={{ATTACH}} title='Add an image'>
                    <span style={{HIDDEN}}>Add an image</span>
                    <input
                      type='file'
                      data-test-inlay-setup-image
                      accept='image/png,image/jpeg,image/webp,image/gif'
                      multiple
                      style={{HIDDEN}}
                      {{on 'change' this.pickImages}}
                    />
                    <svg
                      aria-hidden='true'
                      width='20'
                      height='20'
                      viewBox='0 0 24 24'
                      fill='none'
                      stroke='currentColor'
                      stroke-width='2'
                      stroke-linecap='round'
                      stroke-linejoin='round'
                    ><rect x='3' y='3' width='18' height='18' rx='2' /><circle
                        cx='9'
                        cy='9'
                        r='2'
                      /><path d='m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21' /></svg>
                  </label>
                  {{#if this.canTalk}}
                    <button
                      type='button'
                      data-test-inlay-setup-talk
                      aria-label='Talk to the agent'
                      title='Talk to the agent'
                      style={{ICON_BUTTON}}
                      {{on 'click' this.startVoice}}
                    >
                      <svg
                        aria-hidden='true'
                        width='20'
                        height='20'
                        viewBox='0 0 24 24'
                        fill='none'
                        stroke='currentColor'
                        stroke-width='2'
                        stroke-linecap='round'
                        stroke-linejoin='round'
                      ><rect x='9' y='3' width='6' height='12' rx='3' /><path
                          d='M5 11a7 7 0 0 0 14 0M12 18v3'
                        /></svg>
                    </button>
                  {{/if}}
                  {{#if this.canStop}}
                    <button
                      type='button'
                      data-test-inlay-setup-stop
                      style={{STOP}}
                      {{on 'click' this.stopAgent}}
                    >
                      <span
                        aria-hidden='true'
                        style='width: 11px; height: 11px; border-radius: 3px; background: currentColor'
                      ></span>
                      Stop
                    </button>
                  {{else}}
                    <Button
                      type='submit'
                      data-test-inlay-setup-send
                      disabled={{this.busy}}
                      style={{PRIMARY}}
                    >Send</Button>
                  {{/if}}
                </div>
              </form>
              {{#if this.attachError}}
                <p
                  data-test-inlay-setup-image-error
                  role='alert'
                  style={{FOOT}}
                >{{this.attachError}}</p>
              {{/if}}
              {{#if this.voiceError}}
                <p
                  data-test-inlay-setup-voice-error
                  role='alert'
                  style={{FOOT}}
                >{{this.voiceError}}</p>
              {{/if}}
              <p data-inlay-setup-foot style={{FOOT}}>Enter sends. Shift and Enter start a new line.
                Drop or paste an image for the colours. You check everything before the room opens.</p>
            {{/if}}
          </section>
        {{else if this.checking}}
          <div data-test-inlay-setup-check-step style={{CHECK_GRID}}>
            <section
              data-test-inlay-setup-check-meeting
              aria-labelledby='{{this.id}}-check'
              style={{CARD}}
            >
              <div>
                <h2 id='{{this.id}}-check' style={{H2}}>Check the meeting</h2>
                <p style={{HINT}}>This goes into the meeting document before the first person joins.</p>
              </div>
              <SetupSummary @setup={{this}} />
              <div style='display: flex; flex-wrap: wrap; gap: 8px'>
                <Button
                  @variant='outline'
                  data-test-inlay-setup-back
                  style={{SECONDARY}}
                  {{on 'click' this.backToTalk}}
                >Back to the conversation</Button>
                <Button
                  @variant='outline'
                  data-test-inlay-setup-edit
                  style={{SECONDARY}}
                  {{on 'click' (fn this.setMode 'hand')}}
                >Change it by hand</Button>
              </div>
            </section>
            <div style='min-width: 0; display: flex; flex-direction: column; gap: 20px'>
              <SetupPreview @setup={{this}} />
            </div>
          </div>
        {{else}}
          <div data-inlay-setup-hand>
            <div data-inlay-setup-hand-form>
              <section data-test-inlay-setup-form aria-labelledby='{{this.id}}-meet' style={{FORM}}>
                <h2 id='{{this.id}}-meet' style={{HIDDEN}}>This meeting</h2>
                <div style={{FIELD}}>
                  <label for={{this.fieldId 'name'}} style={{LABEL}}>Name</label>
                  <Input
                    id={{this.fieldId 'name'}}
                    data-test-inlay-setup-name
                    type='text'
                    style={{NAME_CONTROL}}
                    @value={{this.draft.name}}
                    @onValueChange={{this.setName}}
                  />
                </div>
                <div data-inlay-setup-times>
                  <div style={{FIELD}}>
                    <label for={{this.fieldId 'date'}} style={{LABEL}}>Date</label>
                    <Input
                      id={{this.fieldId 'date'}}
                      data-test-inlay-setup-date
                      type='date'
                      style={{CONTROL}}
                      @value={{this.draft.date}}
                      @onValueChange={{this.setDate}}
                    />
                  </div>
                  <div style={{FIELD}}>
                    <label for={{this.fieldId 'start'}} style={{LABEL}}>Start</label>
                    <Input
                      id={{this.fieldId 'start'}}
                      data-test-inlay-setup-start
                      type='time'
                      style={{CONTROL}}
                      @value={{this.draft.start}}
                      @onValueChange={{this.setStart}}
                    />
                  </div>
                  <div data-inlay-setup-wide style={{FIELD}}>
                    <label for={{this.fieldId 'length'}} style={{LABEL}}>Length</label>
                    <NativeSelect
                      id={{this.fieldId 'length'}}
                      data-test-inlay-setup-length
                      style={{SELECT}}
                      @value={{this.lengthValue}}
                      @onValueChange={{this.setLength}}
                      as |s|
                    >
                      {{#each this.lengths key='value' as |length|}}
                        <s.Option
                          @value={{length.value}}
                          data-test-inlay-setup-length-option
                        >{{length.label}}</s.Option>
                      {{/each}}
                    </NativeSelect>
                  </div>
                  <div data-inlay-setup-wide style={{FIELD}}>
                    <label for={{this.fieldId 'zone'}} style={{LABEL}}>Time zone</label>
                    <Combobox
                      @items={{this.zones}}
                      @value={{this.zone}}
                      @onValueChange={{this.setZone}}
                      @isItemEqualToValue={{sameZone}}
                      @filter={{findsZone}}
                      @autoHighlight={{true}}
                      as |c|
                    >
                      <c.Input
                        id={{this.fieldId 'zone'}}
                        data-test-inlay-setup-zone
                        data-inlay-setup-zone
                        autocomplete='off'
                        aria-describedby={{if this.zoneIsOwn (this.fieldId 'zone-hint')}}
                        @triggerLabel='Show the time zones'
                        @groupClass='inlay-setup-zone'
                      />
                      <c.Content>
                        <c.Empty>No time zone has this name.</c.Empty>
                        <c.List as |zone|>
                          <c.Item @value={{zone}} data-test-inlay-setup-zone-option>
                            {{zone.label}}
                          </c.Item>
                        </c.List>
                      </c.Content>
                    </Combobox>
                  </div>
                  {{#if this.zoneIsOwn}}
                    <p
                      id={{this.fieldId 'zone-hint'}}
                      data-test-inlay-setup-zone-hint
                      style='grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--muted-foreground)'
                    >Time zone comes from this computer.</p>
                  {{/if}}
                </div>

                <div>
                  <div style={{LIST_HEAD}}>
                    <h3 style={{LIST_NAME}}>Agenda</h3>
                    <span
                      data-test-inlay-setup-total
                      data-fit={{this.fit.state}}
                      style={{this.fit.style}}
                    >{{this.fit.text}}</span>
                  </div>
                  <ol style={{LIST}}>
                    {{#each this.agenda key='id' as |item|}}
                      <li data-test-inlay-setup-item style={{ROW}}>
                        <span
                          style='width: 18px; color: var(--muted-foreground); font-size: 13px; font-variant-numeric: tabular-nums'
                        >{{item.n}}</span>
                        <span data-test-inlay-setup-item-title style='flex: 1; min-width: 0'>
                          {{item.title}}
                        </span>
                        <span
                          data-test-inlay-setup-item-minutes
                          style='color: var(--muted-foreground); font-size: 13.5px; white-space: nowrap'
                        >{{item.minutes}} min</span>
                        <Button
                          @variant='ghost'
                          aria-label={{item.removeLabel}}
                          data-test-inlay-setup-item-remove
                          style={{REMOVE}}
                          {{on 'click' (fn this.removeItem item.id)}}
                        ><svg
                            width='16'
                            height='16'
                            viewBox='0 0 16 16'
                            fill='none'
                            stroke='currentColor'
                            stroke-width='1.75'
                            stroke-linecap='round'
                            aria-hidden='true'
                          ><path d='M4 4l8 8M12 4l-8 8' /></svg></Button>
                      </li>
                    {{/each}}
                  </ol>
                  <form style='display: flex; gap: 8px' {{on 'submit' this.addItem}}>
                    <label for={{this.fieldId 'item'}} style={{HIDDEN}}>New agenda item</label>
                    <Input
                      id={{this.fieldId 'item'}}
                      data-test-inlay-setup-item-input
                      type='text'
                      autocomplete='off'
                      placeholder='Add an item'
                      style={{TEXT_CONTROL}}
                      @value={{this.itemDraft}}
                      @onValueChange={{this.setItemDraft}}
                    />
                    <Button
                      type='submit'
                      aria-label='Add the agenda item'
                      data-test-inlay-setup-item-add
                      style={{PLAIN}}
                    >
                      Add
                    </Button>
                  </form>
                </div>

                <div>
                  <div style={{LIST_HEAD}}>
                    <h3 style={{LIST_NAME}}>Documents</h3>
                    <span data-test-inlay-setup-documents-note style={{SMALL_END}}>{{or
                        @documentsNote
                        'Open beside the call, for each person'
                      }}</span>
                  </div>
                  <ul style={{LIST}}>
                    {{#each this.documents key='id' as |document|}}
                      <li data-test-inlay-setup-document style={{ROW}}>
                        <svg
                          width='22'
                          height='22'
                          viewBox='0 0 24 24'
                          fill='none'
                          stroke='currentColor'
                          stroke-width='1.75'
                          stroke-linejoin='round'
                          aria-hidden='true'
                          style='flex: none; color: var(--muted-foreground)'
                        ><path d='M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6' /></svg>
                        <span style='flex: 1; min-width: 0; padding: 8px 0'>
                          <span
                            data-test-inlay-setup-document-title
                            style='display: block; font-weight: 500; line-height: 22px; overflow-wrap: anywhere'
                          >{{document.title}}</span>
                          <span
                            style='display: block; font-size: 13px; line-height: 18px; color: var(--muted-foreground)'
                          ><span data-test-inlay-setup-document-kind>{{document.label}}</span>,
                            <span
                              data-test-inlay-setup-document-from
                            >{{document.fromLabel}}</span></span>
                        </span>
                        <Button
                          @variant='ghost'
                          aria-label={{document.removeLabel}}
                          data-test-inlay-setup-document-remove
                          style={{REMOVE}}
                          {{on 'click' (fn this.removeDocument document.id)}}
                        ><svg
                            width='16'
                            height='16'
                            viewBox='0 0 16 16'
                            fill='none'
                            stroke='currentColor'
                            stroke-width='1.75'
                            stroke-linecap='round'
                            aria-hidden='true'
                          ><path d='M4 4l8 8M12 4l-8 8' /></svg></Button>
                      </li>
                    {{/each}}
                  </ul>
                  <form
                    style='display: flex; flex-wrap: wrap; gap: 8px'
                    {{on 'submit' this.addDocument}}
                  >
                    <label for={{this.fieldId 'kind'}} style={{HIDDEN}}>Kind of the new document</label>
                    <NativeSelect
                      id={{this.fieldId 'kind'}}
                      data-test-inlay-setup-document-kind-input
                      style={{SELECT}}
                      @value={{this.docKind}}
                      @onValueChange={{this.setDocKind}}
                      as |s|
                    >
                      {{#each this.kinds key='kind' as |kind|}}
                        <s.Option @value={{kind.kind}}>{{kind.label}}</s.Option>
                      {{/each}}
                    </NativeSelect>
                    <label for={{this.fieldId 'doc'}} style={{HIDDEN}}>Title of the new document</label>
                    <Input
                      id={{this.fieldId 'doc'}}
                      data-test-inlay-setup-document-input
                      type='text'
                      autocomplete='off'
                      placeholder='Title of a new document'
                      style={{DOC_CONTROL}}
                      @value={{this.docDraft}}
                      @onValueChange={{this.setDocDraft}}
                    />
                    <Button
                      type='submit'
                      data-test-inlay-setup-document-add
                      disabled={{this.atDocumentLimit}}
                      style={{PLAIN}}
                    >
                      Add
                    </Button>
                  </form>
                  {{#if this.atDocumentLimit}}
                    <p data-test-inlay-setup-document-limit role='status' style={{HINT}}>
                      A room keeps up to
                      {{this.maxDocuments}}
                      documents.
                    </p>
                  {{/if}}
                  {{#if this.linkable.length}}
                    <form style={{LINK_ROW}} {{on 'submit' this.linkDocument}}>
                      <label for={{this.fieldId 'link'}} style={{HIDDEN}}>Existing document to link</label>
                      <div data-inlay-setup-wide style={{LINK_FIELD}}>
                        <NativeSelect
                          id={{this.fieldId 'link'}}
                          data-test-inlay-setup-link-input
                          style={{SELECT}}
                          @value={{this.linkValue}}
                          @onValueChange={{this.setLink}}
                          as |s|
                        >
                          {{#each this.linkable key='doc' as |document|}}
                            <s.Option
                              @value={{document.doc}}
                              data-test-inlay-setup-link-option
                            >{{document.label}}</s.Option>
                          {{/each}}
                        </NativeSelect>
                      </div>
                      <Button
                        type='submit'
                        data-test-inlay-setup-link-add
                        disabled={{this.atDocumentLimit}}
                        style={{PLAIN}}
                      >
                        Link
                      </Button>
                    </form>
                  {{/if}}
                </div>
              </section>
            </div>

            <div data-inlay-setup-hand-side>
              <SetupPreview @setup={{this}} />

              <section
                data-test-inlay-setup-livery
                aria-labelledby='{{this.id}}-liv'
                style={{LOOK}}
              >
                <div style={{LOOK_ROW}}>
                  {{#if @logo}}
                    <img
                      src={{@logo}}
                      alt='The logo of {{this.livery.brand}}'
                      style='width: 32px; height: 32px; flex: none; object-fit: contain'
                    />
                  {{else}}
                    <svg
                      width='22'
                      height='22'
                      viewBox='0 0 24 24'
                      fill='none'
                      stroke='currentColor'
                      stroke-width='1.75'
                      aria-hidden='true'
                      style='flex: none; color: var(--muted-foreground)'
                    ><path d='M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z' /><circle
                        cx='12'
                        cy='12'
                        r='3'
                      /></svg>
                  {{/if}}
                  <div style='flex: 1; min-width: 0'>
                    <h2 id='{{this.id}}-liv' style={{LOOK_TITLE}}>Look</h2>
                    <p data-test-inlay-setup-look style={{LOOK_NAME}}>{{this.lookName}}</p>
                  </div>
                  <Button
                    @variant='outline'
                    data-test-inlay-setup-look-change
                    aria-expanded={{if this.lookOpen 'true' 'false'}}
                    aria-label={{if this.lookOpen 'Close the look' 'Change the look'}}
                    style={{PLAIN}}
                    {{on 'click' this.toggleLook}}
                  >{{if this.lookOpen 'Close' 'Change'}}</Button>
                </div>
                {{#if this.lookOpen}}
                  <div data-test-inlay-setup-look-panel style={{LOOK_PANEL}}>
                    <div style={{LOOK_FIELD}}>
                      <label for={{this.fieldId 'brand'}} style={{LOOK_LABEL}}>Brand name</label>
                      <Input
                        id={{this.fieldId 'brand'}}
                        data-test-inlay-setup-brand-input
                        type='text'
                        autocomplete='off'
                        maxlength={{this.brandLimit}}
                        style={{TEXT_CONTROL}}
                        @value={{this.livery.brand}}
                        @onValueChange={{this.setBrand}}
                      />
                    </div>
                    <div style={{LOOK_FIELD}}>
                      <span style={{LOOK_LABEL}}>Colours</span>
                      {{#each this.mainTokens key='key' as |token|}}
                        <label for={{token.id}} style={{HIDDEN}}>{{token.label}}</label>
                        <Input
                          id={{token.id}}
                          data-test-inlay-setup-colour={{token.key}}
                          title={{token.label}}
                          type='color'
                          style={{SWATCH}}
                          @value={{token.value}}
                          @onValueChange={{fn this.setColour token.key}}
                        />
                      {{/each}}
                      <Button
                        @variant='outline'
                        data-test-inlay-setup-paste-open
                        aria-expanded={{if this.pasting 'true' 'false'}}
                        style={{PASTE_OPEN}}
                        {{on 'click' this.togglePaste}}
                      >Paste hex codes</Button>
                    </div>
                    {{#if this.pasting}}
                      <form style={{FIELD}} {{on 'submit' this.usePaste}}>
                        <label for={{this.fieldId 'paste'}} style={{LABEL}}>Hex codes</label>
                        <div style='display: flex; flex-wrap: wrap; gap: 8px'>
                          <Input
                            id={{this.fieldId 'paste'}}
                            data-test-inlay-setup-paste
                            type='text'
                            autocomplete='off'
                            placeholder='#1e3a5f, #b7791f, #fbf8f3'
                            aria-describedby='{{this.id}}-paste-hint'
                            style={{PASTE}}
                            @value={{this.paste}}
                            @onValueChange={{this.setPaste}}
                          />
                          <Button type='submit' data-test-inlay-setup-paste-use style={{PLAIN}}>
                            Use these
                          </Button>
                        </div>
                        <span id='{{this.id}}-paste-hint' style={{SMALL}}>The page gives each colour
                          a role.</span>
                      </form>
                    {{/if}}
                    {{#each this.checks as |check|}}
                      <p
                        data-test-inlay-setup-check
                        data-passes={{if check.passes 'true' 'false'}}
                        style={{check.style}}
                      >{{check.text}}</p>
                    {{/each}}
                    {{#if this.drops.length}}
                      <div style='display: flex; flex-direction: column; gap: 6px'>
                        <h3 style={{H3}}>The colours you gave, and where each went</h3>
                        {{#each this.drops as |drop|}}
                          <div
                            data-test-inlay-setup-drop
                            style='display: flex; align-items: center; gap: 10px; font-size: 14px'
                          >
                            <span style={{drop.style}}></span>
                            <code style={{DROP_CODE}}>{{drop.hex}}</code>
                            <span style='color: var(--muted-foreground)'>{{drop.role}}</span>
                          </div>
                        {{/each}}
                      </div>
                    {{/if}}
                    <details data-test-inlay-setup-look-more>
                      <summary data-test-inlay-setup-look-more-title style={{MORE_SUMMARY}}>More
                        choices</summary>
                      <div style={{MORE_PANEL}}>
                        {{#each this.otherTokens key='key' as |token|}}
                          <div style={{LOOK_FIELD}}>
                            <label for={{token.id}} style={{LOOK_LABEL}}>{{token.label}}</label>
                            <Input
                              id={{token.id}}
                              data-test-inlay-setup-colour={{token.key}}
                              type='color'
                              style={{SWATCH}}
                              @value={{token.value}}
                              @onValueChange={{fn this.setColour token.key}}
                            />
                          </div>
                        {{/each}}
                        <div data-inlay-setup-wide style={{LOOK_FIELD}}>
                          <label for={{this.fieldId 'radius'}} style={{LOOK_LABEL}}>Corners</label>
                          <NativeSelect
                            id={{this.fieldId 'radius'}}
                            data-test-inlay-setup-corners
                            style={{SELECT}}
                            @value={{this.livery.radius}}
                            @onValueChange={{this.setRadius}}
                            as |s|
                          >
                            {{#each this.radiusOptions key='value' as |radius|}}
                              <s.Option
                                @value={{radius.value}}
                                data-test-inlay-setup-corners-option
                              >{{radius.label}}</s.Option>
                            {{/each}}
                          </NativeSelect>
                        </div>
                        <div data-inlay-setup-wide style={{LOOK_FIELD}}>
                          <label for={{this.fieldId 'font'}} style={{LOOK_LABEL}}>Font</label>
                          <NativeSelect
                            id={{this.fieldId 'font'}}
                            data-test-inlay-setup-font
                            style={{SELECT}}
                            @value={{this.fontKey}}
                            @onValueChange={{this.setFont}}
                            as |s|
                          >
                            {{#each this.fonts key='key' as |font|}}
                              <s.Option
                                @value={{font.key}}
                                data-test-inlay-setup-font-option
                              >{{font.name}}</s.Option>
                            {{/each}}
                          </NativeSelect>
                        </div>
                        <div style={{LOOK_FIELD}}>
                          <span style={{LOOK_LABEL}}>Texts</span>
                          <span
                            data-test-inlay-setup-texts
                            style='font-size: 14px'
                          >{{this.textsLine}}</span>
                        </div>
                        <Button
                          @variant='outline'
                          data-test-inlay-setup-reset
                          style={{RESET}}
                          {{on 'click' this.resetLivery}}
                        >Reset to the default</Button>
                      </div>
                    </details>
                  </div>
                {{/if}}
              </section>
            </div>
          </div>
        {{/if}}
      </div>
    </div>
  </template>
}

/** What the guest sees at the link: the check step and the form by hand show it. */
const SetupPreview = <template>
  <section
    data-test-inlay-setup-preview
    aria-labelledby='{{@setup.id}}-prev'
    style='display: flex; flex-direction: column; gap: 10px'
  >
    <h2 id='{{@setup.id}}-prev' style={{PREVIEW_TITLE}}>What people see when they open the link</h2>
    <div data-test-inlay-setup-room style={{@setup.previewStyle}}>
      <div
        aria-hidden='true'
        style='display: grid; place-items: center; height: 210px; background: var(--inlay-meeting-tile)'
      >
        <span
          style='display: grid; place-items: center; width: 72px; height: 72px; border-radius: 50%; background: var(--inlay-meeting-background)'
        ><svg
            width='28'
            height='28'
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            stroke-width='1.75'
            stroke-linejoin='round'
          ><rect x='3' y='7' width='12' height='10' rx='1.5' /><path
              d='M15 11l6-3v8l-6-3'
            /></svg></span>
      </div>
      <div style='display: grid; gap: 4px; padding: 20px'>
        {{#if @setup.hasBrand}}
          <div
            data-test-inlay-setup-brand
            style='font-size: 14px; font-weight: 600'
          >{{@setup.livery.brand}}</div>
        {{/if}}
        <div data-test-inlay-setup-room-title style={{PREVIEW_NAME}}>{{@setup.title}}</div>
        <div
          data-test-inlay-setup-when
          style='font-size: 14px; line-height: 20px; color: var(--soft)'
        >{{@setup.when}}</div>
        <div aria-hidden='true' style='display: flex; gap: 8px; margin-top: 12px'>
          <span style={{PREVIEW_FIELD}}>Your name</span>
          <span style={{PREVIEW_JOIN}}>Join</span>
        </div>
        {{#if @setup.agenda.length}}
          <div style='margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line)'>
            <div
              data-test-inlay-setup-room-agenda
              style='font-weight: 500; line-height: 22px'
            >{{@setup.agendaSummary}}</div>
            <div
              data-test-inlay-setup-room-items
              style='font-size: 14px; line-height: 20px; color: var(--soft); overflow-wrap: anywhere'
            >{{@setup.agendaTitles}}</div>
          </div>
        {{/if}}
      </div>
    </div>
  </section>
</template> satisfies TOC<{ Args: { setup: MeetingSetup } }>

/** The meeting as the draft has it now, in short: the interview and the check step show it. */
/** In "Talk", beside the conversation on a wide screen: the meeting so far, short. */
const SetupVoiceDraft = <template>
  <aside
    data-inlay-setup-voice-aside
    data-test-inlay-setup-voice-draft
    aria-label='The meeting so far'
    style={{VOICE_ASIDE}}
  >
    <h3 style='margin: 0; font-size: 13px; font-weight: 600; color: var(--muted-foreground)'>The
      meeting so far</h3>
    <div style='display: flex; flex-direction: column; gap: 2px'>
      <span style={{SMALL}}>Name</span>
      <span style='font-weight: 600'>{{if @setup.title @setup.title 'Not yet'}}</span>
    </div>
    <div style='display: flex; flex-direction: column; gap: 2px'>
      <span style={{SMALL}}>When</span>
      <span>{{@setup.when}}</span>
    </div>
    <div style='display: flex; flex-direction: column; gap: 6px'>
      <span style={{SMALL}}>Agenda</span>
      {{#each @setup.agenda key='id' as |item|}}
        <span style={{SUMMARY_ITEM}}><span>{{item.title}}</span><span
            style={{SUMMARY_SOFT}}
          >{{item.minutes}} min</span></span>
      {{else}}
        <span style={{SMALL}}>Not yet</span>
      {{/each}}
    </div>
    <div style='display: flex; flex-direction: column; gap: 6px'>
      <span style={{SMALL}}>Colours</span>
      <span style='display: flex; gap: 6px'>
        {{#each @setup.swatches as |swatch|}}
          <span style={{swatch}}></span>
        {{/each}}
      </span>
    </div>
  </aside>
</template> satisfies TOC<{ Args: { setup: MeetingSetup } }>

const SetupSummary = <template>
  <dl data-test-inlay-setup-summary style={{SUMMARY}}>
    <div data-test-inlay-setup-summary-row='name' style={{SUMMARY_ROW}}>
      <dt style={{SUMMARY_TERM}}>Name</dt>
      <dd style={{SUMMARY_VALUE}}>{{if @setup.title @setup.title 'Not yet'}}</dd>
    </div>
    <div data-test-inlay-setup-summary-row='when' style={{SUMMARY_ROW}}>
      <dt style={{SUMMARY_TERM}}>When</dt>
      <dd style={{SUMMARY_VALUE}}>{{@setup.when}}</dd>
    </div>
    <div data-test-inlay-setup-summary-row='agenda' style={{SUMMARY_ROW}}>
      <dt style={{SUMMARY_TERM}}>Agenda</dt>
      <dd style={{SUMMARY_VALUE}}>
        {{#if @setup.agenda.length}}
          <ol style={{SUMMARY_LIST}}>
            {{#each @setup.agenda key='id' as |item|}}
              <li data-test-inlay-setup-summary-item style={{SUMMARY_ITEM}}>
                <span style='min-width: 0; overflow-wrap: anywhere'>{{item.title}}</span>
                <span style={{SUMMARY_SOFT}}>{{item.minutes}} min</span>
              </li>
            {{/each}}
          </ol>
          <span
            data-test-inlay-setup-summary-fit
            data-fit={{@setup.fit.state}}
            style={{@setup.fit.style}}
          >{{@setup.fit.text}}</span>
        {{else}}
          <span style={{SUMMARY_SOFT}}>None</span>
        {{/if}}
      </dd>
    </div>
    <div data-test-inlay-setup-summary-row='documents' style={{SUMMARY_ROW}}>
      <dt style={{SUMMARY_TERM}}>Documents</dt>
      <dd style={{SUMMARY_VALUE}}>
        {{#if @setup.documents.length}}
          <ul style={{SUMMARY_LIST}}>
            {{#each @setup.documents key='id' as |document|}}
              <li data-test-inlay-setup-summary-document style={{SUMMARY_ITEM}}>
                <span style='min-width: 0; overflow-wrap: anywhere'>{{document.label}}:
                  {{document.title}}</span>
                <span style={{SUMMARY_SOFT}}>{{document.from}}</span>
              </li>
            {{/each}}
          </ul>
        {{else}}
          <span style={{SUMMARY_SOFT}}>None</span>
        {{/if}}
      </dd>
    </div>
    <div data-test-inlay-setup-summary-row='colours' style={{SUMMARY_ROW_LAST}}>
      <dt style={{SUMMARY_TERM}}>Colours</dt>
      <dd style={{SUMMARY_VALUE}}>
        <span style='display: inline-flex; align-items: center; gap: 8px'>
          <span aria-hidden='true' style='display: inline-flex; gap: 4px'>
            {{#each @setup.swatches as |swatch|}}
              <span style={{swatch}}></span>
            {{/each}}
          </span>
          {{@setup.livery.brand}}
        </span>
      </dd>
    </div>
  </dl>
</template> satisfies TOC<{ Args: { setup: MeetingSetup } }>
