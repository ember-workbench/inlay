import Component from '@glimmer/component'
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
import { AREA, LINE, PIN, POINTER } from '../../map-icons.ts'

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
    /** True: the card shows the features, and the draw tools do not show. */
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

/** The ids of the features of a selection. A selection of a different kind has none. */
function featureIds(selection: unknown): string[] {
  if (typeof selection !== 'object' || selection === null) return []
  const { kind, ids } = selection as { kind?: unknown; ids?: unknown }
  if (kind !== 'feature' || !Array.isArray(ids)) return []
  return ids.filter((id): id is string => typeof id === 'string')
}

/**
 * The draw tools and the features card of a map (FR-10). Put it in the block of
 * `<Inlay::MapFollow>`, after the map: the tools and the card are on top of the map. In a map
 * narrower than 480 px, the tools are a row at the bottom, and a button opens the card.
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
      const who = mine.includes(id) ? 'you edit it' : editor && `${editor.name} edits it`
      return {
        id,
        icon: kind.icon,
        name: typeof label === 'string' ? label : kind.name,
        detail: who ? `${kind.name} · ${who}` : kind.name,
        mine: mine.includes(id),
        editor,
        initial: editor && initialOf(editor.name),
      }
    })
  }

  isMode = (mode: string) => mode === this.args.mode
  toggle = () => (this.open = !this.open)

  <template>
    <div class='inlay-map-tools' data-test-inlay-map-tools data-state={{@mode}} ...attributes>
      {{#unless @readOnly}}
        <div role='toolbar' aria-label='Draw mode' class='inlay-map-toolbar'>
          {{#each TOOLS as |tool|}}
            <Button
              class='inlay-map-tool'
              @variant={{if (this.isMode tool.mode) 'default' 'ghost'}}
              aria-pressed={{if (this.isMode tool.mode) 'true' 'false'}}
              data-test-inlay-map-tool
              {{on 'click' (fn @onMode tool.mode)}}
            ><Icon @icon={{tool.icon}} @size={{20}} />{{tool.label}}</Button>
          {{/each}}
        </div>
      {{/unless}}
      <div class='inlay-map-card' data-open={{if this.open 'true' 'false'}}>
        <h2 class='inlay-map-card-head'>
          <span>Features</span>
          <span data-test-inlay-map-count>{{@features.length}}</span>
        </h2>
        <Button
          class='inlay-map-card-toggle'
          @variant='ghost'
          aria-expanded={{if this.open 'true' 'false'}}
          data-test-inlay-map-features-toggle
          {{on 'click' this.toggle}}
        >
          <span>Features</span>
          <span>{{@features.length}}</span>
        </Button>
        <ul aria-label='Features'>
          {{#each this.rows key='id' as |row|}}
            <li data-test-inlay-map-feature data-mine={{if row.mine 'true' 'false'}}>
              <Icon @icon={{row.icon}} @size={{18}} class='inlay-map-feature-icon' />
              <span class='inlay-map-feature-text'>
                <span data-test-inlay-map-feature-name>{{row.name}}</span>
                <span data-test-inlay-map-feature-detail>{{row.detail}}</span>
              </span>
              {{#if row.editor}}
                <span
                  class='inlay-map-face'
                  aria-hidden='true'
                  data-initial={{row.initial}}
                  style='--inlay-person: {{row.editor.color}}; --inlay-ink: {{inkOn
                    row.editor.color
                  }}'
                ></span>
              {{/if}}
            </li>
          {{else}}
            <li class='inlay-map-feature-none'>No features</li>
          {{/each}}
        </ul>
      </div>
      <style>
        .inlay-map-tools {
          display: contents;
        }
        .inlay-map-toolbar,
        .inlay-map-card {
          position: absolute;
          inset-inline-start: 0.75rem;
          z-index: 3;
          border: 1px solid var(--border);
          border-radius: 0.75rem;
          background: var(--popover);
          color: var(--popover-foreground);
          box-shadow:
            0 1px 2px rgb(0 0 0 / 10%),
            0 6px 16px rgb(0 0 0 / 14%);
        }
        .inlay-map-toolbar {
          inset-block-start: 0.75rem;
          display: flex;
          flex-direction: column;
          gap: 0.125rem;
          padding: 0.25rem;
        }
        .inlay-map-tool.inlay-map-tool {
          flex-direction: column;
          gap: 0.25rem;
          width: 4rem;
          height: 3.5rem;
          padding: 0;
          font-size: 0.75rem;
          font-weight: 600;
        }
        .inlay-map-card {
          inset-block-end: 0.75rem;
          width: 17rem;
          max-width: calc(100% - 1.5rem);
          padding: 0.75rem 0.5rem 0.5rem;
        }
        .inlay-map-card-head {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          margin: 0;
          padding: 0 0.5rem 0.375rem;
          font-size: 0.875rem;
          font-weight: 700;
        }
        .inlay-map-card-head > :last-child {
          color: var(--muted-foreground);
          font-size: 0.75rem;
          font-weight: 400;
        }
        .inlay-map-card-toggle.inlay-map-card-toggle {
          display: none;
        }
        .inlay-map-card > ul {
          display: grid;
          gap: 0.125rem;
          max-height: 14rem;
          margin: 0;
          padding: 0;
          overflow-y: auto;
          list-style: none;
        }
        .inlay-map-card li {
          display: flex;
          align-items: center;
          gap: 0.625rem;
          min-height: 2.75rem;
          padding: 0 0.5rem;
          border-radius: 0.5rem;
        }
        .inlay-map-card li[data-mine='true'] {
          background: color-mix(in srgb, var(--primary) 12%, transparent);
        }
        .inlay-map-feature-icon {
          flex: none;
          color: var(--primary);
        }
        .inlay-map-feature-text {
          flex: 1;
          display: grid;
          min-width: 0;
        }
        .inlay-map-feature-text > :first-child {
          overflow: hidden;
          font-size: 0.875rem;
          font-weight: 600;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .inlay-map-feature-text > :last-child,
        .inlay-map-feature-none {
          color: var(--muted-foreground);
          font-size: 0.75rem;
        }
        .inlay-map-card .inlay-map-face {
          width: 1.5rem;
          height: 1.5rem;
          border: 0;
        }
        @container (max-width: 480px) {
          .inlay-map-toolbar {
            inset-block: auto 0.75rem;
            inset-inline-start: 50%;
            transform: translateX(-50%);
            flex-direction: row;
          }
          .inlay-map-card {
            inset-block: 0.75rem auto;
            width: auto;
            padding: 0;
          }
          .inlay-map-card-head {
            display: none;
          }
          .inlay-map-card-toggle.inlay-map-card-toggle {
            display: inline-flex;
            gap: 0.5rem;
            height: 2.75rem;
            border-radius: 0.75rem;
          }
          /* The row of tools is at the bottom: the controls of MapLibre go above it. */
          .inlay-map .maplibregl-ctrl-bottom-right,
          .inlay-map .maplibregl-ctrl-bottom-left {
            bottom: 4.75rem;
          }
          .inlay-map-card[data-open='false'] > ul {
            display: none;
          }
          .inlay-map-card[data-open='true'] > ul {
            width: 16rem;
            max-width: calc(100cqw - 1.5rem);
            padding: 0 0.5rem 0.5rem;
          }
        }
      </style>
    </div>
  </template>
}
