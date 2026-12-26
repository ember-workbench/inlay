// A document with nothing in it: the icon at the left of a title and one line, and the button that
// starts the document at the right.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Button, Icon } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import './documents.css'

export const EmptyState: TOC<{
  Args: {
    icon: IconNode
    title: string
    /** One line that says how to start. */
    hint: string
    /** The text of the button. With no `@onStart`, there is no button. */
    action?: string
    onStart?: (() => void) | undefined
  }
  Element: HTMLDivElement
}> = <template>
  <div class='doc-empty' data-test-doc-empty ...attributes>
    <span class='doc-empty-icon'><Icon @icon={{@icon}} @size={{32}} /></span>
    <p class='doc-empty-text'>
      <strong>{{@title}}</strong>
      <span>{{@hint}}</span>
    </p>
    {{#if @onStart}}
      <Button class='doc-empty-start' {{on 'click' @onStart}}>{{@action}}</Button>
    {{/if}}
  </div>
</template>

export default EmptyState

/** The lines of a pasted text, with no list marks and no empty lines. */
export const pastedLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)

/** The text of a paste that is not in a text field, or null. */
export function pasteOf(event: ClipboardEvent): string | null {
  const { target } = event
  if (target instanceof HTMLElement && target.matches('input, textarea, [contenteditable="true"]'))
    return null
  return event.clipboardData?.getData('text/plain') ?? null
}
