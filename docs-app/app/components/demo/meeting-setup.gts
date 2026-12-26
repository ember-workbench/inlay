// The live setup page of the guide. The scripted agent asks the five questions; it calls no model
// and needs no network. "Open the room" writes a meeting in this page, and the room below shows
// it in the livery of the setup page. A new document is an empty document in memory.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { htmlSafe } from '@ember/template'
import { createDoc, MemoryMap, themeFile } from '@inlay-ts/core'
import type { Livery, Meeting, RecordMap } from '@inlay-ts/core'
import {
  liveryStyle,
  MeetingHeader,
  MeetingPanel,
  MeetingSetup,
  ScriptedSetupAgent,
  SetupDraft,
} from '@inlay-ts/ember'
import type { LibraryDocument } from '@inlay-ts/ember'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'

/** The Inlay documents that the demo meeting can link. */
const LIBRARY: readonly LibraryDocument[] = [
  { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
]

/** A meeting document in memory. */
function memoryMeeting(): Meeting {
  const maps = new Map<string, RecordMap>()
  return createDoc(
    {
      engine: { name: 'memory', capabilities: {} },
      map: (name: string) => {
        const map = maps.get(name) ?? new MemoryMap()
        maps.set(name, map)
        return map
      },
    },
    'meeting',
  )
}

let made = 0
/** Makes a new, empty document: here, only a new id. */
const createDocument = (kind: string) => Promise.resolve(`${kind}-${++made}`)

/** The custom properties of a livery, for the room below the setup page. */
function roomStyle(livery: Livery) {
  return htmlSafe(
    liveryStyle(livery) +
      '; display: grid; background: var(--inlay-meeting-background); ' +
      'color: var(--inlay-meeting-foreground); font-family: var(--inlay-meeting-font); ' +
      'border-radius: var(--inlay-meeting-radius); overflow: hidden',
  )
}

export class MeetingSetupDemo extends Component {
  readonly draft = new SetupDraft({ zone: 'America/New_York' })
  readonly agent = new ScriptedSetupAgent({ library: LIBRARY })
  @tracked meeting: Meeting | undefined
  @tracked livery: Livery | undefined
  next: Meeting = memoryMeeting()

  get roomStyle() {
    return this.livery ? roomStyle(this.livery) : undefined
  }

  /** The theme file of the look, for the host of a whole deployment. */
  get theme(): string {
    return themeFile(this.draft.livery).trimEnd()
  }

  opened = () => {
    this.meeting = this.next
    this.livery = this.draft.livery
    this.next = memoryMeeting()
  }

  <template>
    <div data-test-meeting-setup-demo style='display: grid; gap: 1.5rem'>
      <MeetingSetup
        @draft={{this.draft}}
        @agent={{this.agent}}
        @library={{LIBRARY}}
        @meeting={{this.next}}
        @user='host'
        @createDocument={{createDocument}}
        @onOpenRoom={{this.opened}}
        @level={{2}}
      />
      <details data-test-meeting-setup-theme>
        <summary>The theme file of this look</summary>
        <pre data-test-meeting-setup-theme-file>{{this.theme}}</pre>
      </details>
      {{#if this.meeting}}
        <section aria-label='The room' data-test-meeting-setup-room style={{this.roomStyle}}>
          <MeetingHeader @meeting={{this.meeting}} @livery={{this.livery}} @level={{2}} />
          <MeetingPanel @meeting={{this.meeting}} @user='guest' @name='A guest' @tab='agenda' />
        </section>
      {{/if}}
    </div>
  </template>
}
