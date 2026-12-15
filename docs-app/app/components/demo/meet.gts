// The meet page (meet.inlay.ember-workbench.dev): one person in each browser. "Start a room" puts
// a new room in the hash, and the link of the page is then the link to send. A person with the
// link checks the camera, then joins the call of the room on the relay.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { service } from '@ember/service'
import { Button, Input, Label } from '@ember-joinery/ember'
import { newRoomId, readHash, relayUrl, roomName } from '../../demos/room.ts'
import type { CallPlace } from '../../demos/call.ts'
import DemoMeetingCall from './meeting-call.gts'
import type DemoLocationService from '../../services/demo-location.ts'
import '@ember-joinery/ember/tokens.css'
import '@ember-joinery/ember/themes/zinc.css'
import '@ember-joinery/ember/joinery.css'
import './demo.css'

export default class MeetRoom extends Component {
  @service('demo-location') declare location: DemoLocationService

  @tracked room: string | null
  @tracked copied = false

  /** The id of the person in the call. Each browser has its own. */
  readonly user = crypto.randomUUID()

  constructor(owner: Owner, args: object) {
    super(owner, args)
    this.room = readHash(this.location.hash).room
    const stop = this.location.onHashChange(() => {
      this.room = readHash(this.location.hash).room
      this.copied = false
    })
    registerDestructor(this, () => stop())
  }

  /** The room as a list of zero or one item: a different room makes a new call. */
  get rooms(): string[] {
    return this.room ? [this.room] : []
  }

  linkOf = (room: string): string => `${this.location.href.replace(/#.*$/, '')}#room=${room}`

  place = (): CallPlace =>
    this.room ? { relay: relayUrl(this.location.search), room: roomName(this.room) } : null

  start = () => {
    this.location.setHash(`#room=${newRoomId()}`)
  }

  copy = async () => {
    if (!this.room) return
    try {
      await navigator.clipboard.writeText(this.linkOf(this.room))
      this.copied = true
    } catch {
      // The browser refused the clipboard. The link stays in the field, to copy by hand.
      this.copied = false
    }
  }

  <template>
    <section class='demo-room' aria-label='Meet room'>
      {{#each this.rooms as |room|}}
        <div class='demo-room-controls'>
          <div class='demo-room-link'>
            <Label for='meet-room-link'>Room link</Label>
            <Input id='meet-room-link' readonly @value={{this.linkOf room}} />
          </div>
          <Button @variant='outline' {{on 'click' this.copy}}>
            {{if this.copied 'Copied' 'Copy link'}}
          </Button>
        </div>
        <DemoMeetingCall @name='Guest' @user={{this.user}} @place={{this.place}} @solo={{true}} />
      {{else}}
        <p>Start a room, then send its link to the other people.</p>
        <div class='demo-room-controls'>
          <Button {{on 'click' this.start}}>Start a room</Button>
        </div>
      {{/each}}
    </section>
  </template>
}
