import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Icon } from '@ember-joinery/ember'
import { selections } from '@inlay-ts/core'
import type { PeerUser, PresenceAwareness } from '@inlay-ts/core'
import type { StoredFeature } from '@inlay-ts/meridian'
import { initialOf, inkOn } from '../../ink.ts'
import { AREA, CHEVRON, LINE, PIN, POINTER, TRASH } from '../../map-icons.ts'

export interface MapToolsSignature {
  Args: {
    /**
     * The awareness of the document. A person who selects a feature writes
     * `setSelection(awareness, { kind: 'feature', ids: [id] })`, and the card shows who edits it.
     */
    awareness: PresenceAwareness
    /** The features of the map, for the card. */
    features: StoredFeature[]
    /** The draw mode of Meridian Draw: `select`, `point`, `linestring` or `polygon`. */
    mode: string
    onMode: (mode: string) => void
    /**
     * A click on a row of the list. Select the feature in Draw, and move the map to it with `show`
     * of `<Inlay::MapFollow>`. Without this argument, a row is not a button.
     */
    onSelect?: ((feature: StoredFeature) => void) | undefined
    /**
     * The button "Delete" below the list, for the feature that the user edits. Without this
     * argument, there is no button.
     */
    onDelete?: ((feature: StoredFeature) => void) | undefined
    /** True: the list shows the features. The draw tools and "Delete" do not show. */
    readOnly?: boolean
  }
  Element: HTMLElement
}

const TOOLS = [
  { mode: 'select', label: 'Select', icon: POINTER },
  { mode: 'point', label: 'Point', icon: PIN },
  { mode: 'linestring', label: 'Line', icon: LINE },
  { mode: 'polygon', label: 'Area', icon: AREA },
]

/** The name and the icon of each type of geometry. A type that is not here shows as an area. */
const KINDS: Record<string, { name: string; icon: typeof PIN }> = {
  Point: { name: 'Point', icon: PIN },
  LineString: { name: 'Line', icon: LINE },
  Polygon: { name: 'Area', icon: AREA },
}

/** The content of one row: the icon, the name, the type, and the face of the person who edits. */
const MapRow: TOC<{
  Args: {
    row: {
      icon: typeof PIN
      name: string
      kind: string
      who?: string | undefined
      editor?: PeerUser | undefined
      initial?: string | undefined
    }
  }
}> = <template>
  <Icon @icon={{@row.icon}} @size={{20}} class='inlay-map-feature-icon' />
  <span class='inlay-map-feature-text'>
    <span data-test-inlay-map-feature-name>{{@row.name}}</span>
    <span data-test-inlay-map-feature-detail>{{@row.kind}}<span
        class='inlay-map-who'
      >{{@row.who}}</span></span>
  </span>
  {{#if @row.editor}}
    <span
      class='inlay-map-face'
      aria-hidden='true'
      data-initial={{@row.initial}}
      style='--inlay-person: {{@row.editor.color}}; --inlay-ink: {{inkOn @row.editor.color}}'
    ></span>
  {{/if}}
</template>

/** The ids of the features of a selection. A selection of a different kind has none. */
function featureIds(selection: unknown): string[] {
  if (typeof selection !== 'object' || selection === null) return []
  const { kind, ids } = selection as { kind?: unknown; ids?: unknown }
  if (kind !== 'feature' || !Array.isArray(ids)) return []
  return ids.filter((id): id is string => typeof id === 'string')
}

/**
 * The draw tools and the list of the features of a map (FR-10). Put it in the block of
 * `<Inlay::MapFollow>`, after the map: the tools are a row above the map, and the list is at the
 * side of the map. In a map narrower than 640 px, the list is below the map, and a button opens it.
 */
export default class MapTools extends Component<MapToolsSignature> {
  /** Changes at each change of the awareness, so the rows read the selections again. */
  @tracked private changes = 0
  @tracked open = false

  constructor(owner: Owner, args: MapToolsSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.awareness.onChange(() => this.changes++),
    )
  }

  get rows() {
    void this.changes
    const { awareness, features } = this.args
    const mine = featureIds(awareness.getStates().get(awareness.clientId)?.['selection'])
    const editors = new Map<string, PeerUser>()
    for (const peer of selections(awareness))
      for (const id of featureIds(peer.value)) editors.set(id, peer.user)
    return features.map(feature => {
      const kind = KINDS[feature.geometry.type] ?? { name: 'Area', icon: AREA }
      const label = feature.properties['label']
      const id = String(feature.id)
      const editor = mine.includes(id) ? undefined : editors.get(id)
      const who = mine.includes(id) ? ' · you edit it' : editor && ` · ${editor.name} edits it`
      return {
        id,
        feature,
        icon: kind.icon,
        name: typeof label === 'string' ? label : kind.name,
        kind: kind.name,
        who,
        mine: mine.includes(id),
        editor,
        initial: editor && initialOf(editor.name),
      }
    })
  }

  /** The row of the feature that the user edits, when the user can delete it. */
  get deletable() {
    return this.args.readOnly || !this.args.onDelete ? undefined : this.rows.find(row => row.mine)
  }

  select = (feature: StoredFeature) => this.args.onSelect?.(feature)
  remove = (feature: StoredFeature) => this.args.onDelete?.(feature)
  isMode = (mode: string) => mode === this.args.mode
  toggle = () => (this.open = !this.open)

  <template>
    <div class='inlay-map-tools' data-test-inlay-map-tools data-state={{@mode}} ...attributes>
      {{#unless @readOnly}}
        <div role='toolbar' aria-label='Draw mode' class='inlay-map-toolbar'>
          {{#each TOOLS as |tool|}}
            <Button
              class='inlay-map-tool'
              @variant='ghost'
              aria-pressed={{if (this.isMode tool.mode) 'true' 'false'}}
              data-test-inlay-map-tool
              {{on 'click' (fn @onMode tool.mode)}}
            ><Icon @icon={{tool.icon}} @size={{16}} />{{tool.label}}</Button>
          {{/each}}
        </div>
      {{/unless}}
      <div class='inlay-map-card' data-open={{if this.open 'true' 'false'}}>
        {{! A list with no buttons takes the focus, so the keys can scroll it. }}
        <div
          class='inlay-map-list'
          role='group'
          aria-label='List of the features'
          tabindex={{unless @onSelect '0'}}
        >
          <h2 class='inlay-map-card-head'>
            On the map
            <span data-test-inlay-map-count>{{@features.length}}</span>
          </h2>
          <Button
            class='inlay-map-card-toggle'
            @variant='ghost'
            aria-expanded={{if this.open 'true' 'false'}}
            data-test-inlay-map-features-toggle
            {{on 'click' this.toggle}}
          >
            <span>On the map <span class='inlay-map-count'>{{@features.length}}</span></span>
            <Icon @icon={{CHEVRON}} @size={{16}} class='inlay-map-chevron' />
          </Button>
          <ul aria-label='On the map'>
            {{#each this.rows key='id' as |row|}}
              <li data-test-inlay-map-feature data-mine={{if row.mine 'true' 'false'}}>
                {{#if @onSelect}}
                  <button
                    type='button'
                    class='inlay-map-row'
                    aria-pressed={{if row.mine 'true' 'false'}}
                    data-test-inlay-map-row
                    {{on 'click' (fn this.select row.feature)}}
                  ><MapRow @row={{row}} /></button>
                {{else}}
                  <span class='inlay-map-row'><MapRow @row={{row}} /></span>
                {{/if}}
              </li>
            {{else}}
              <li class='inlay-map-feature-none'>Nothing yet</li>
            {{/each}}
          </ul>
          {{#if this.deletable}}
            <Button
              class='inlay-map-delete'
              @variant='ghost'
              data-test-inlay-map-delete
              {{on 'click' (fn this.remove this.deletable.feature)}}
            ><Icon @icon={{TRASH}} @size={{16}} /><span>Delete
                {{this.deletable.name}}</span></Button>
          {{/if}}
        </div>
      </div>
      <style>
        .inlay-map-tools {
          display: contents;
        }
        .inlay-map-toolbar {
          grid-area: tools;
          display: flex;
          align-items: center;
          gap: 0.125rem;
          box-sizing: border-box;
          min-height: 3rem;
          padding: 0 0.75rem;
          border-block-end: 1px solid var(--border);
          background: var(--background);
          color: var(--foreground);
        }
        .inlay-map-tool.inlay-map-tool {
          gap: 0.4375rem;
          height: 2rem;
          padding: 0 0.625rem;
          border-radius: 0.375rem;
          font-size: 0.875rem;
          font-weight: 400;
        }
        .inlay-map-tool.inlay-map-tool[aria-pressed='true'] {
          background: color-mix(in srgb, var(--foreground) 9%, var(--background));
          font-weight: 500;
        }
        .inlay-map-card {
          grid-area: map / side / foot / side;
          position: relative;
          box-sizing: border-box;
          width: 17.5rem;
          border-inline-start: 1px solid var(--border);
          background: var(--background);
          color: var(--foreground);
          font-size: 0.875rem;
          line-height: 1.25rem;
        }
        /* The list does not make the map higher: a long list scrolls. */
        .inlay-map-list {
          position: absolute;
          inset: 0;
          overflow-y: auto;
        }
        .inlay-map-card-head {
          margin: 0;
          padding: 0.875rem 1rem;
          border-block-end: 1px solid var(--border);
          font-size: inherit;
          font-weight: 500;
          line-height: inherit;
        }
        .inlay-map-card-head > span,
        .inlay-map-count {
          color: var(--muted-foreground);
          font-weight: 400;
        }
        .inlay-map-card-toggle.inlay-map-card-toggle {
          display: none;
        }
        .inlay-map-card ul {
          margin: 0;
          padding: 0;
          list-style: none;
        }
        .inlay-map-card li {
          margin: 0;
          border-block-end: 1px solid var(--border);
        }
        .inlay-map-row {
          display: flex;
          align-items: center;
          gap: 0.875rem;
          box-sizing: border-box;
          width: 100%;
          padding: 0.75rem 1rem;
          border: 0;
          background: none;
          color: inherit;
          font: inherit;
          text-align: start;
        }
        button.inlay-map-row {
          cursor: pointer;
        }
        button.inlay-map-row:hover {
          background: color-mix(in srgb, var(--foreground) 4%, var(--background));
        }
        button.inlay-map-row:focus-visible {
          outline: 2px solid var(--foreground);
          outline-offset: -2px;
        }
        .inlay-map-card li[data-mine='true'] > .inlay-map-row {
          background: color-mix(in srgb, var(--foreground) 9%, var(--background));
        }
        .inlay-map-feature-icon {
          flex: none;
          color: var(--muted-foreground);
        }
        .inlay-map-feature-text {
          flex: 1;
          min-width: 0;
        }
        .inlay-map-feature-text > span {
          display: block;
        }
        .inlay-map-feature-text > :first-child {
          overflow: hidden;
          font-weight: 500;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .inlay-map-feature-text > :last-child {
          color: var(--muted-foreground);
          font-size: 0.8125rem;
        }
        /* The colour of the row and the face show who edits. A screen reader gets the words. */
        .inlay-map-who {
          position: absolute;
          width: 1px;
          height: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
        }
        .inlay-map-card .inlay-map-feature-none {
          padding: 0.75rem 1rem;
          color: var(--muted-foreground);
        }
        .inlay-map-card .inlay-map-face {
          width: 1.375rem;
          height: 1.375rem;
          border: 0;
          font-size: 0.625rem;
          font-weight: 500;
          line-height: 1;
        }
        .inlay-map-delete.inlay-map-delete {
          gap: 0.5rem;
          max-width: calc(100% - 1rem);
          height: 2rem;
          margin: 1rem 0.5rem;
          padding: 0 0.5rem;
          color: var(--destructive);
          font-size: 0.875rem;
          font-weight: 400;
        }
        .inlay-map-delete > span {
          overflow: hidden;
          text-overflow: ellipsis;
        }
        @container (max-width: 640px) {
          .inlay-map-toolbar {
            min-height: 3.25rem;
            padding: 0 0.5rem;
            overflow-x: auto;
          }
          .inlay-map-tool.inlay-map-tool {
            flex: none;
            height: 2.75rem;
          }
          .inlay-map-card {
            grid-area: foot;
            width: auto;
            border-block-start: 1px solid var(--border);
            border-inline-start: 0;
          }
          .inlay-map-list {
            position: static;
          }
          .inlay-map-card-head {
            display: none;
          }
          .inlay-map-card-toggle.inlay-map-card-toggle {
            display: flex;
            justify-content: space-between;
            width: 100%;
            height: 3rem;
            padding: 0 1rem;
            border-radius: 0;
            font-size: 0.875rem;
            font-weight: 500;
          }
          .inlay-map-chevron {
            color: var(--muted-foreground);
          }
          .inlay-map-card[data-open='false'] .inlay-map-chevron {
            rotate: 180deg;
          }
          .inlay-map-card[data-open='false'] :is(ul, .inlay-map-delete) {
            display: none;
          }
          .inlay-map-card[data-open='true'] ul {
            max-height: 14rem;
            overflow-y: auto;
            border-block-start: 1px solid var(--border);
          }
          .inlay-map-delete.inlay-map-delete {
            height: 2.75rem;
            margin: 0.25rem 0.5rem;
          }
        }
      </style>
    </div>
  </template>
}
