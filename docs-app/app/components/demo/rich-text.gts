// The rich text field and its formatting toolbar, for the Docs and Slides demos.
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { Button, Icon, NativeSelect, Toolbar } from '@ember-joinery/ember'
import type { TOC } from '@ember/component/template-only'
import { registerDestructor } from '@ember/destroyable'
import type Owner from '@ember/owner'
import Modifier from 'ember-modifier'
import type { ArgsFor } from 'ember-modifier'
import type { DocHandle } from '@dovetail-ts/crdt'
import { BOLD, BULLETS, ITALIC, NUMBERS, QUOTE, REDO, STRIKE, UNDO } from './icons.ts'
import { STYLES } from './rich-text-state.ts'
import type { RichTextState } from './rich-text-state.ts'

interface MountEditorSignature {
  Element: HTMLElement
  Args: { Positional: [state: RichTextState, handle: DocHandle, field: string, label: string] }
}

/**
 * Starts the editor of `state` in the element, and a new editor for a new field. A render of the
 * block around it (for example at each change of the awareness) keeps the editor.
 */
class MountEditor extends Modifier<MountEditorSignature> {
  #key: readonly unknown[] = []
  #stop: (() => void) | null = null

  constructor(owner: Owner, args: ArgsFor<MountEditorSignature>) {
    super(owner, args)
    registerDestructor(this, () => this.#stop?.())
  }

  modify(
    element: HTMLElement,
    [state, handle, field, label]: MountEditorSignature['Args']['Positional'],
  ) {
    const key = [element, state, handle, field, label]
    if (key.every((value, index) => value === this.#key[index])) return
    this.#key = key
    this.#stop?.()
    this.#stop = state.start(element, handle, field, label)
  }
}

export interface RichTextSignature {
  Args: {
    /** The state of the editor, which the toolbar shares. */
    state: RichTextState
    /** The document of the pane. */
    handle: DocHandle
    /** The field of the document: `default` for a doc, `slide:<id>` for a slide. */
    field: string
    /** The accessible name of the text box. */
    label: string
  }
  Element: HTMLDivElement
}

/** A Tiptap editor on one field of the document, with the carets of the other people. */
export const RichText: TOC<RichTextSignature> = <template>
  <div
    class='demo-rich-text'
    data-test-demo-rich-text
    data-state={{if @state.editor 'ready' 'loading'}}
    {{MountEditor @state @handle @field @label}}
    ...attributes
  ></div>
</template>

const BUTTONS = [
  { name: 'bold', label: 'Bold', icon: BOLD },
  { name: 'italic', label: 'Italic', icon: ITALIC },
  { name: 'strike', label: 'Strikethrough', icon: STRIKE },
] as const

const BLOCKS = [
  { name: 'bulletList', label: 'Bulleted list', icon: BULLETS },
  { name: 'orderedList', label: 'Numbered list', icon: NUMBERS },
  { name: 'blockquote', label: 'Quote', icon: QUOTE },
] as const

const pressed = (on: boolean) => (on ? 'true' : 'false')

/** The formatting toolbar of a rich text field: undo, the block style, marks and lists. */
export const FormatToolbar: TOC<{
  Args: {
    state: RichTextState
    label: string
    /** What Undo and Redo do. The default is the undo of the text. */
    undo?: () => unknown
    redo?: () => unknown
  }
}> = <template>
  <Toolbar
    class='demo-format-toolbar'
    @size='sm'
    aria-label={{@label}}
    data-test-demo-format-toolbar
    as |t|
  >
    <t.Group aria-label='History'>
      <Button
        @variant='ghost'
        @size='icon-sm'
        aria-label='Undo'
        title='Undo your last change'
        {{t.item}}
        {{on 'click' (if @undo @undo @state.undo)}}
      ><Icon @icon={{UNDO}} @size={{16}} /></Button>
      <Button
        @variant='ghost'
        @size='icon-sm'
        aria-label='Redo'
        title='Redo'
        {{t.item}}
        {{on 'click' (if @redo @redo @state.redo)}}
      ><Icon @icon={{REDO}} @size={{16}} /></Button>
    </t.Group>
    <t.Separator />
    <NativeSelect
      class='demo-format-style'
      aria-label='Text style'
      @size='sm'
      @value={{@state.style}}
      @onValueChange={{@state.setStyle}}
      {{t.item}}
      as |s|
    >
      {{#each STYLES as |style|}}
        <s.Option @value={{style.value}}>{{style.label}}</s.Option>
      {{/each}}
    </NativeSelect>
    <t.Separator />
    <t.Group aria-label='Text format'>
      {{#each BUTTONS as |button|}}
        <Button
          @variant='ghost'
          @size='icon-sm'
          aria-label={{button.label}}
          aria-pressed={{pressed (@state.isActive button.name)}}
          {{t.item}}
          {{on 'click' (fn @state.toggle button.name)}}
        ><Icon @icon={{button.icon}} @size={{16}} /></Button>
      {{/each}}
    </t.Group>
    <t.Separator />
    <t.Group aria-label='Blocks'>
      {{#each BLOCKS as |button|}}
        <Button
          @variant='ghost'
          @size='icon-sm'
          aria-label={{button.label}}
          aria-pressed={{pressed (@state.isActive button.name)}}
          {{t.item}}
          {{on 'click' (fn @state.toggle button.name)}}
        ><Icon @icon={{button.icon}} @size={{16}} /></Button>
      {{/each}}
    </t.Group>
  </Toolbar>
</template>
