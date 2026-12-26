// The tabs of the documents of a meeting: the name of each one, and the control that starts one.
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import { Badge, Button, Icon, Popover, Tabs } from '@ember-joinery/ember'
import { PLUS } from './icons.ts'
import { MeetStart, kindIcon } from './meet-document.gts'
import type MeetRoom from './meet.gts'

/** Scrolls a bar of tabs so its open tab is in view. `_open` makes it run again for a new tab. */
const showOpenTab = modifier((bar: HTMLElement, [_open]: [string]) => {
  // The tabs mark the open tab after this render, so wait for the next frame.
  const frame = requestAnimationFrame(() =>
    bar
      .querySelector("[role='tab'][aria-selected='true']")
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
  )
  return () => cancelAnimationFrame(frame)
})

/** Puts the focus in a field, with its text selected. */
const selectAll = modifier((field: HTMLInputElement) => {
  field.focus()
  field.select()
})

/** The tabs, the field of a new name, and New document. */
export const DocumentTabs: TOC<{ Args: { page: MeetRoom } }> = <template>
  <div class='meet-doc-bar'>
    <Tabs
      class='meet-doc-tabs'
      {{showOpenTab @page.shownId}}
      @value={{@page.shownId}}
      @onValueChange={{@page.chooseDocument}}
      as |t|
    >
      <t.List @variant='line' aria-label='Documents of the meeting'>
        {{#each @page.documents key='id' as |document|}}
          <t.Trigger
            @value={{document.id}}
            title='Double-click, or press F2, to change the name'
            {{on 'dblclick' (fn @page.rename document)}}
            {{on 'keydown' (fn @page.rename document)}}
          >
            <Icon @icon={{kindIcon document.kind}} @size={{15}} />
            {{document.title}}
            {{#let (@page.pollBadge document) as |badge|}}
              {{#if badge}}
                <Badge
                  class='meet-poll-badge'
                  data-state={{badge}}
                  data-test-meet-poll-badge
                >{{badge}}</Badge>
              {{/if}}
            {{/let}}
            {{#if (@page.isPresented document.id)}}
              <Badge class='meet-live' data-test-meet-live>LIVE</Badge>
            {{/if}}
          </t.Trigger>
        {{/each}}
      </t.List>
    </Tabs>
    {{#if @page.renaming}}
      <input
        class='meet-doc-rename'
        aria-label='File name'
        maxlength='80'
        value={{@page.renaming.title}}
        {{selectAll}}
        {{on 'keydown' @page.renameKey}}
        {{on 'blur' (fn @page.endRename true)}}
      />
    {{/if}}
    <Popover @open={{@page.startOpen}} @onOpenChange={{fn @page.setMenu 'start'}} as |p|>
      <Button
        class='meet-doc-new'
        @variant='outline'
        @size='icon'
        aria-label='New document'
        title='New document'
        {{p.trigger}}
      ><Icon @icon={{PLUS}} @size={{20}} /></Button>
      <p.Content class='meet-menu meet-start-menu' @align='end' @sideOffset={{12}}>
        <MeetStart @onStart={{@page.startDocument}} />
        <p.Arrow class='meet-menu-arrow' />
      </p.Content>
    </Popover>
  </div>
</template>
