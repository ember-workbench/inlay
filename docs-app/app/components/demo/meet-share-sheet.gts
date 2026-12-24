// The share sheet of the meet page (canvas "Meet: fixes, share links and invites", artboard
// "Sent: share sheet after Open the room"): the short link with Copy, the calendar links, the
// .ics file, Share of the system, and Go to the room. The page keeps its state in the machine
// (ShareSheet, ShareLink); this component only shows it.
import { on } from '@ember/modifier'
import { Button, Dialog, Icon, Input } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { TOC } from '@ember/component/template-only'

export interface ShareSheetSignature {
  Args: {
    open: boolean
    title: string
    /** The time of the meeting, or empty. */
    when: string
    /** The short link, or the long link while the short one is not there. */
    link: string
    /** The relay is making the short link. */
    making: boolean
    copyLabel: string
    copied: boolean
    copyIcon: IconNode
    /** The calendar links. Undefined for a meeting with no time: the sheet shows no calendar. */
    google: string | undefined
    outlook: string | undefined
    /** True when the meeting has a time, so the sheet offers the .ics file. */
    hasIcs: boolean
    /** True when the browser has a share sheet of its own. */
    canShare: boolean
    onCopy: () => void
    onIcs: () => void
    onShare: () => void
    onClose: () => void
  }
}

const openChange = (close: () => void) => (open: boolean) => {
  if (!open) close()
}

export const ShareSheet: TOC<ShareSheetSignature> = <template>
  <Dialog @open={{@open}} @onOpenChange={{openChange @onClose}} as |d|>
    <d.Content class='meet-share' data-test-meet-share-sheet>
      <d.Header>
        <p class='meet-share-ready'>The room is ready</p>
        <d.Title>{{@title}}</d.Title>
        {{#if @when}}
          <d.Description data-test-meet-share-when>{{@when}}</d.Description>
        {{/if}}
      </d.Header>
      <div class='meet-share-link'>
        <Input
          aria-label='Meeting link'
          readonly
          @value={{@link}}
          aria-busy={{if @making 'true'}}
          data-test-meet-share-link
        />
        <Button data-test-meet-share-copy {{on 'click' @onCopy}}>
          <Icon @icon={{@copyIcon}} @size={{16}} />
          {{@copyLabel}}
        </Button>
      </div>
      {{#if @google}}
        <div class='meet-share-invite'>
          <p class='meet-share-label'>Send the invite</p>
          <div class='meet-share-grid'>
            <a
              class='meet-share-option'
              href={{@google}}
              target='_blank'
              rel='noopener noreferrer'
              data-test-meet-share-google
            >Google Calendar</a>
            <a
              class='meet-share-option'
              href={{@outlook}}
              target='_blank'
              rel='noopener noreferrer'
              data-test-meet-share-outlook
            >Outlook</a>
            {{#if @hasIcs}}
              <button
                type='button'
                class='meet-share-option'
                data-test-meet-share-ics
                {{on 'click' @onIcs}}
              >Download .ics</button>
            {{/if}}
            {{#if @canShare}}
              <button
                type='button'
                class='meet-share-option'
                data-test-meet-share-system
                {{on 'click' @onShare}}
              >Share…</button>
            {{/if}}
          </div>
        </div>
      {{else if @canShare}}
        <button
          type='button'
          class='meet-share-option'
          data-test-meet-share-system
          {{on 'click' @onShare}}
        >Share…</button>
      {{/if}}
      <d.Footer @close={{d.close}}>
        <Button @variant='outline' data-test-meet-share-go {{d.close}}>Go to the room</Button>
      </d.Footer>
    </d.Content>
  </Dialog>
</template>
