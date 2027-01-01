import Component from '@glimmer/component'
import type { TOC } from '@ember/component/template-only'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button, Icon } from '@ember-joinery/ember'
import { selections } from '@inlay-ts/core'
import type { PeerUser, PresenceAwareness } from '@inlay-ts/core'
import type { StoredFeature } from '@inlay-ts/meridian'
import { initialOf, inkOn } from '../../ink.ts'
import { AREA, CHEVRON, LINE, PIN, POINTER, TRASH } from '../../map-icons.ts'
import '../../map-tools.css'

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

/** The colour is a hex colour (`selections` checks it), so it is safe in a style. */
const personStyle = ({ color }: PeerUser) =>
  htmlSafe(`--inlay-person: ${color}; --inlay-ink: ${inkOn(color)}`)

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
      style={{personStyle @row.editor}}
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
      <MapToolbar @tools={{this}} />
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
          <MapFeatures @tools={{this}} />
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
    </div>
  </template>
}

/** The draw tools. */
const MapToolbar: TOC<{ Args: { tools: MapTools } }> = <template>
  {{#unless @tools.args.readOnly}}
    <div role='toolbar' aria-label='Draw mode' class='inlay-map-toolbar'>
      {{#each TOOLS as |tool|}}
        <Button
          class='inlay-map-tool'
          @variant='ghost'
          aria-pressed={{if (@tools.isMode tool.mode) 'true' 'false'}}
          data-test-inlay-map-tool
          {{on 'click' (fn @tools.args.onMode tool.mode)}}
        ><Icon @icon={{tool.icon}} @size={{16}} />{{tool.label}}</Button>
      {{/each}}
    </div>
  {{/unless}}
</template>

/** The features of the map. */
const MapFeatures: TOC<{ Args: { tools: MapTools } }> = <template>
  <ul aria-label='On the map'>
    {{#each @tools.rows key='id' as |row|}}
      <li data-test-inlay-map-feature data-mine={{if row.mine 'true' 'false'}}>
        {{#if @tools.args.onSelect}}
          <button
            type='button'
            class='inlay-map-row'
            aria-pressed={{if row.mine 'true' 'false'}}
            data-test-inlay-map-row
            {{on 'click' (fn @tools.select row.feature)}}
          ><MapRow @row={{row}} /></button>
        {{else}}
          <span class='inlay-map-row'><MapRow @row={{row}} /></span>
        {{/if}}
      </li>
    {{else}}
      <li class='inlay-map-feature-none'>Nothing yet</li>
    {{/each}}
  </ul>
</template>
