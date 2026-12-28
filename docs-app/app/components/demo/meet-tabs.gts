// The tabs of the documents of a meeting: the name of each one, and the control that starts one.
import type { TOC } from '@ember/component/template-only'
import { concat, fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import { Badge, Button, Icon, Popover, Tabs } from '@ember-joinery/ember'
import type { MeetingDocument } from '@inlay-ts/core'
import { CLOSE, PLUS } from './icons.ts'
import { MeetStart, kindIcon, kindTitle } from './meet-document.gts'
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

/** The time that a pointer stays on a tab before its document loads. */
const INTENT_MS = 100

/**
 * Calls `prepare` when a pointer stays on the tab `id`. A pointer that passes over the tabs, or a
 * finger that moves them, loads nothing. The focus and a press select a tab, so they open it.
 */
const onIntent = modifier((tab: HTMLElement, [prepare, id]: [(id: string) => void, string]) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const enter = () => void (timer = setTimeout(() => prepare(id), INTENT_MS))
  const leave = () => clearTimeout(timer)
  tab.addEventListener('pointerenter', enter)
  tab.addEventListener('pointerleave', leave)
  return () => {
    leave()
    tab.removeEventListener('pointerenter', enter)
    tab.removeEventListener('pointerleave', leave)
  }
})

/** Puts the focus in a field, with its text selected. */
const selectAll = modifier((field: HTMLInputElement) => {
  field.focus()
  field.select()
})

/** The documents that this person closed. A click on one opens it again. */
export const ClosedDocuments: TOC<{
  Args: { documents: MeetingDocument[]; onOpen: (document: MeetingDocument) => void }
}> = <template>
  <ul class='meet-closed' aria-label='Closed documents'>
    {{#each @documents key='id' as |document|}}
      <li>
        <button type='button' class='meet-closed-row' {{on 'click' (fn @onOpen document)}}>
          {{! First, so the name of the control is "Open <title> <kind>". The row shows it last. }}
          <span class='meet-closed-open'>Open</span>
          <Icon @icon={{kindIcon document.kind}} @size={{22}} />
          <span class='meet-closed-name'>{{document.title}}</span>
          <span class='meet-closed-kind'>{{kindTitle document.kind}}</span>
        </button>
      </li>
    {{/each}}
  </ul>
</template>

/** The tabs, the field of a new name, Close and New document. */
export const DocumentTabs: TOC<{ Args: { page: MeetRoom } }> = <template>
  <div class='meet-doc-bar'>
    <Tabs
      class='meet-doc-tabs'
      {{showOpenTab @page.tabId}}
      @value={{@page.tabId}}
      @onValueChange={{@page.chooseDocument}}
      as |t|
    >
      <t.List @variant='line' aria-label='Documents of the meeting'>
        {{#each @page.tabs key='id' as |document|}}
          <t.Trigger
            @value={{document.id}}
            data-document={{document.id}}
            title='Double-click, or press F2, to change the name'
            {{onIntent @page.prepareDocument document.id}}
            {{on 'dblclick' (fn @page.rename document)}}
            {{on 'keydown' (fn @page.rename document)}}
            {{on 'keydown' (fn @page.closeKey document)}}
            {{on 'mousedown' (fn @page.closeMiddle document)}}
            {{on 'auxclick' (fn @page.closeMiddle document)}}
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
    {{#let @page.closable as |document|}}
      {{#if document}}
        {{#let (@page.isPresented document.id) as |presented|}}
          <Button
            class='meet-doc-new meet-doc-close'
            @variant='outline'
            @size='icon'
            aria-label='Close {{document.title}}'
            aria-disabled={{if presented 'true' (if @page.openingId 'true')}}
            title={{if
              presented
              'Stop presenting to close this document'
              (concat 'Close ' document.title)
            }}
            {{on 'click' (fn @page.closeTab document)}}
          ><Icon @icon={{CLOSE}} @size={{18}} /></Button>
        {{/let}}
      {{/if}}
    {{/let}}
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
        {{#if @page.closedDocuments.length}}
          <h3 class='meet-start-title'>Closed documents</h3>
          <ClosedDocuments @documents={{@page.closedDocuments}} @onOpen={{@page.openDocument}} />
          <h3 class='meet-start-title'>New document</h3>
        {{/if}}
        <MeetStart @onStart={{@page.startDocument}} />
        <p.Arrow class='meet-menu-arrow' />
      </p.Content>
    </Popover>
  </div>
</template>
