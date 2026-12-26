// The one pattern for trouble on the meet page: an icon beside a title and a line, with one action
// at the right. A full room uses it.
import { Icon } from '@ember-joinery/ember'
import type { IconNode } from '@ember-joinery/ember'
import type { TOC } from '@ember/component/template-only'

export interface TroubleSignature {
  Args: {
    icon: IconNode
    title: string
    /** What it means for the person, or what the person can do. */
    line?: string | undefined
  }
  Element: HTMLDivElement
  Blocks: {
    /** The one action, at the right. */
    default: []
  }
}

export const Trouble: TOC<TroubleSignature> = <template>
  <div class='meet-trouble' data-test-meet-trouble ...attributes>
    <Icon @icon={{@icon}} @size={{28}} />
    <p class='meet-trouble-text'>
      <strong>{{@title}}</strong>
      {{#if @line}}<span>{{@line}}</span>{{/if}}
    </p>
    {{yield}}
  </div>
</template>
