// The notices of the meet page, above the room: one row for each kind of trouble.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Input, Label } from '@ember-joinery/ember'
import { send } from '@switchyard-ts/ember'
import { ICONS } from './meet-icons.ts'
import { LookingAround } from './meet-present.gts'
import { RECONNECT, Trouble } from './meet-trouble.gts'
import type MeetRoom from './meet.gts'

const and = (a: unknown, b: unknown) => Boolean(a) && Boolean(b)

/** Each notice that the page has now. */
export const Notices: TOC<{ Args: { page: MeetRoom } }> = <template>
  {{#if @page.reconnecting}}
    <Trouble
      role='status'
      data-test-meet-reconnecting
      @icon={{RECONNECT}}
      @title='Reconnecting'
      @line='You can still read and type. It syncs when you are back.'
    />
  {{/if}}
  {{#if @page.offline}}
    <Trouble
      role='status'
      data-test-meet-offline
      @icon={{ICONS.chat}}
      @title='The chat and the documents did not open'
      @line='The call still works.'
    >
      <Button @variant='outline' {{on 'click' (send @page.m 'retryMeeting')}}>Try again</Button>
    </Trouble>
  {{/if}}
  {{#if @page.copyFailed}}
    <div class='meet-link'>
      <Label for='meet-link-by-hand'>The browser refused the clipboard. Copy the link here</Label>
      <Input id='meet-link-by-hand' readonly @value={{@page.link}} />
    </div>
  {{/if}}
  {{#if @page.muteAsked}}
    <Trouble
      role='alert'
      data-test-meet-mute-request
      @icon={{ICONS.microphone}}
      @title='A host asks you to mute'
      @line='The others hear you until you do.'
    >
      <Button {{on 'click' (send @page.m 'acceptMuteRequest')}}>Mute now</Button>
      <Button @variant='outline' {{on 'click' (send @page.m 'dismissMuteRequest')}}>Dismiss</Button>
    </Trouble>
  {{/if}}
  {{#if @page.shareRefused}}
    <Trouble
      role='alert'
      data-test-meet-share-refused
      @icon={{ICONS.share}}
      @title='Your screen was not shared'
      @line='The browser said no, or you closed its window.'
    >
      <Button @variant='outline' {{on 'click' @page.presentScreen}}>Try again</Button>
    </Trouble>
  {{/if}}

  {{#if (and @page.inCall @page.looksAround)}}
    <LookingAround
      @presenter={{@page.presenterName}}
      @title={{@page.presentedTitle}}
      @onBack={{send @page.m 'comeBack'}}
    />
  {{/if}}
</template>
