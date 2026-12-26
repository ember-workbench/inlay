// The tool row of a sheet: undo, the number format, bold, italic, the fill and the alignment.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { htmlSafe } from '@ember/template'
import { Button, DropdownMenu, Icon } from '@ember-joinery/ember'
import { BOLD, CHEVRON_DOWN, ITALIC, REDO, UNDO } from './icons.ts'
import { ALIGN_CENTER, ALIGN_LEFT, ALIGN_RIGHT, FILL } from './sheet-icons.ts'
import { SHEET_ALIGNS, SHEET_FILLS, SHEET_FORMATS } from './sheet-tools.ts'
import type { SheetFill, SheetTools } from './sheet-tools.ts'

const pressed = (on: boolean) => (on ? 'true' : 'false')
const not = (value: boolean) => !value

/** The values are the constants of `SHEET_FILLS`, so they are safe in a style. */
const swatch = ({ value }: SheetFill) => htmlSafe(`background: ${value ?? 'transparent'}`)

const ALIGN_ICONS = { left: ALIGN_LEFT, center: ALIGN_CENTER, right: ALIGN_RIGHT }
const alignIcon = (id: string) => ALIGN_ICONS[id as keyof typeof ALIGN_ICONS] ?? ALIGN_LEFT

/** A click on a tool leaves the focus in the cell, so the person can type at once. */
const keepFocus = (event: Event) => event.preventDefault()

export const SheetToolbar: TOC<{ Args: { tools: SheetTools; label: string } }> = <template>
  <div class='doc-tools' role='toolbar' aria-label={{@label}} data-test-sheet-tools>
    <Button
      @variant='ghost'
      @size='icon-sm'
      aria-label='Undo'
      title='Undo your last change'
      {{on 'mousedown' keepFocus}}
      {{on 'click' @tools.undo}}
    ><Icon @icon={{UNDO}} @size={{17}} /></Button>
    <Button
      @variant='ghost'
      @size='icon-sm'
      aria-label='Redo'
      title='Redo'
      {{on 'mousedown' keepFocus}}
      {{on 'click' @tools.redo}}
    ><Icon @icon={{REDO}} @size={{17}} /></Button>
    <span class='doc-tools-line' aria-hidden='true'></span>
    <DropdownMenu @placement='bottom-start' as |m|>
      <Button
        class='sheet-format'
        @variant='outline'
        @size='sm'
        aria-label='Number format: {{@tools.formatLabel}}'
        disabled={{not @tools.canFormat}}
        {{m.trigger}}
      >{{@tools.formatLabel}}<Icon @icon={{CHEVRON_DOWN}} @size={{14}} /></Button>
      <m.Content class='sheet-menu'>
        <m.RadioGroup @value={{@tools.format}} @onValueChange={{@tools.setFormat}} as |g|>
          {{#each SHEET_FORMATS as |format|}}
            <g.Item @value={{format.id}}>{{format.label}}</g.Item>
          {{/each}}
        </m.RadioGroup>
      </m.Content>
    </DropdownMenu>
    <span class='doc-tools-line' aria-hidden='true'></span>
    <Button
      @variant='ghost'
      @size='icon-sm'
      aria-label='Bold'
      aria-pressed={{pressed @tools.bold}}
      disabled={{not @tools.canFormat}}
      {{on 'mousedown' keepFocus}}
      {{on 'click' @tools.toggleBold}}
    ><Icon @icon={{BOLD}} @size={{16}} /></Button>
    <Button
      @variant='ghost'
      @size='icon-sm'
      aria-label='Italic'
      aria-pressed={{pressed @tools.italic}}
      disabled={{not @tools.canFormat}}
      {{on 'mousedown' keepFocus}}
      {{on 'click' @tools.toggleItalic}}
    ><Icon @icon={{ITALIC}} @size={{16}} /></Button>
    <DropdownMenu @placement='bottom-start' as |m|>
      <Button
        @variant='ghost'
        @size='icon-sm'
        aria-label='Fill colour'
        disabled={{not @tools.canFormat}}
        {{m.trigger}}
      ><Icon @icon={{FILL}} @size={{17}} /></Button>
      <m.Content class='sheet-menu'>
        <m.RadioGroup @value={{@tools.fill}} @onValueChange={{@tools.setFill}} as |g|>
          {{#each SHEET_FILLS as |fill|}}
            <g.Item @value={{fill.id}}>
              <span class='sheet-swatch' style={{swatch fill}} aria-hidden='true'></span>
              {{fill.label}}
            </g.Item>
          {{/each}}
        </m.RadioGroup>
      </m.Content>
    </DropdownMenu>
    <DropdownMenu @placement='bottom-start' as |m|>
      <Button
        @variant='ghost'
        @size='icon-sm'
        aria-label='Align'
        disabled={{not @tools.canFormat}}
        {{m.trigger}}
      ><Icon @icon={{alignIcon @tools.align}} @size={{17}} /></Button>
      <m.Content class='sheet-menu'>
        <m.RadioGroup @value={{@tools.align}} @onValueChange={{@tools.setAlign}} as |g|>
          {{#each SHEET_ALIGNS as |align|}}
            <g.Item @value={{align.id}}>
              <Icon @icon={{alignIcon align.id}} @size={{16}} />
              {{align.label}}
            </g.Item>
          {{/each}}
        </m.RadioGroup>
      </m.Content>
    </DropdownMenu>
  </div>
</template>

export default SheetToolbar
