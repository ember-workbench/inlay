// The map of the demos and of the meet page: a Meridian map with the draw tools in a row above it,
// the list of the features at its side, and the undo of this person.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import type Owner from '@ember/owner'
import { modifier } from 'ember-modifier'
import { MeridianMap } from '@meridian-ts/ember'
import { Draw } from '@meridian-ts/draw'
import type { DrawFeature, DrawSignature } from '@meridian-ts/draw'
import type { StyleSpecification } from 'maplibre-gl'
import type { DocHandle } from '@dovetail-ts/crdt'
import { RecordHistory, createDoc, openDoc, records } from '@inlay-ts/core'
import type { Records } from '@inlay-ts/core'
import { MapFollow, MapTools } from '@inlay-ts/ember'
import type { MapFollowApi } from '@inlay-ts/ember'
import { drawSync } from '@inlay-ts/meridian'
import type { DrawSync, StoredFeature } from '@inlay-ts/meridian'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import EmptyState from './empty-state.gts'
import { MAP } from './icons.ts'
import { MapLook } from './map-look.ts'
import type { MapService } from './map-service.ts'
import { onUndoKey } from './undo-key.ts'
import UndoMessage from './undo-message.gts'
import './map-app.css'

/**
 * A style with only a clear background, for a map with no service. The colour of the land is the
 * background of the map element (map-app.css), in the tokens of Joinery.
 */
export const LAND: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [{ id: 'land', type: 'background', paint: { 'background-color': 'rgba(0, 0, 0, 0)' } }],
}
/** The same style for a map that did not load: a different object makes a new map. */
const BLANK: StyleSpecification = { ...LAND }
const CAMERA = { lng: -123.14, lat: 49.3, zoom: 12, bearing: 0, pitch: 0 }

/** The features of the sample, near the centre of the camera. */
const SAMPLE_FEATURES = [
  {
    name: 'Venue area',
    mode: 'polygon',
    geometry: {
      type: 'Polygon' as const,
      coordinates: [
        [
          [-123.155, 49.305],
          [-123.135, 49.306],
          [-123.133, 49.296],
          [-123.15, 49.294],
          [-123.155, 49.305],
        ],
      ],
    },
  },
  {
    name: 'Walk from the station',
    mode: 'linestring',
    geometry: {
      type: 'LineString' as const,
      coordinates: [
        [-123.175, 49.285],
        [-123.165, 49.292],
        [-123.152, 49.295],
      ],
    },
  },
  {
    name: 'Lunch',
    mode: 'point',
    geometry: { type: 'Point' as const, coordinates: [-123.12, 49.29] },
  },
]

export function seedMap(handle: DocHandle): void {
  createDoc(handle, 'map')
  handle.map(DEMO_MAP).set('title', 'Offsite plan')
  const sync = drawSync(openDoc(handle, 'map'))
  for (const { name, mode, geometry } of SAMPLE_FEATURES) {
    sync.add({
      id: crypto.randomUUID(),
      type: 'Feature',
      geometry,
      properties: { mode, label: name },
    })
  }
}

interface MapPaneSignature {
  Args: {
    handle: DocHandle
    label: string
    /** True: the features show, and a person cannot change them. The pane has no tools. */
    readOnly?: boolean
    /** The style of the map, or its URL. The default has no pictures. */
    mapStyle?: string | StyleSpecification
    /** Gives the style for the scheme of the page. The default asks no map service. */
    service?: MapService
  }
}

type DrawApi = Parameters<NonNullable<DrawSignature['Args']['onReady']>>[0]

/** The name of a feature in the message after a delete: its label, or its type. */
const nameOf = ({ geometry, properties }: StoredFeature): string => {
  if (typeof properties['label'] === 'string') return properties['label']
  return { Point: 'Point', LineString: 'Line', Polygon: 'Area' }[geometry.type]
}

export default class MapPane extends Component<MapPaneSignature> {
  /** For Draw: the array that Draw gave last, or the features after a remote change. */
  @tracked features: DrawFeature[]
  /** For the list: the features of the document. */
  @tracked listed: StoredFeature[]
  @tracked mode = 'select'
  /** The name of the feature that this person deleted last, while its message shows. */
  @tracked deleted: string | undefined
  readonly history: RecordHistory
  readonly records: Records
  readonly sync: DrawSync
  readonly look: MapLook
  #draw: DrawApi | undefined

  constructor(owner: Owner, args: MapPaneSignature['Args']) {
    super(owner, args)
    // `openDoc` checks the kind and the version of the document. The records are in the same map.
    openDoc(args.handle, 'map')
    this.history = new RecordHistory(args.handle.map('records:map'))
    this.records = records(this.history.map)
    this.sync = drawSync(this.records)
    this.look = new MapLook(args.handle.awareness)
    this.features = this.listed = this.sync.features()
    registerDestructor(this, this.sync.subscribe(this.read))
    registerDestructor(this, () => this.look.stop())
  }

  /** A different accessible name for each map canvas. */
  get options() {
    return { locale: { 'Map.Title': `The canvas of the ${this.args.label}` } }
  }

  get status(): string {
    const count = this.listed.length
    return count === 1 ? '1 feature' : `${count} features`
  }

  /** True for a map with nothing on it, until the person takes a draw tool. */
  get blank(): boolean {
    return !this.args.readOnly && this.mode === 'select' && this.listed.length === 0
  }

  /** The style of the map, as a list of one item. With no pictures, the features stay on the land. */
  stylesOf = (failed: boolean) => {
    if (failed) return [BLANK]
    return [this.args.mapStyle ?? this.args.service?.(this.look.scheme) ?? LAND]
  }

  read = () => (this.features = this.listed = this.sync.features())

  choose = (mode: string) => (this.mode = mode)
  addPoint = () => (this.mode = 'point')

  change = (features: DrawFeature[]) => {
    const kept = new Set(features.map(feature => String(feature.id)))
    const gone = this.listed.filter(feature => !kept.has(feature.id))
    const write = () => this.sync.onChange(features)
    // A move of one feature is one step. A delete is a step of its own.
    if (gone.length > 0) this.history.step(write)
    else write()
    // With an older array, Draw brings back what the user deleted.
    this.features = features
    this.listed = this.sync.features()
    const last = gone.at(-1)
    if (last && !this.records.get(last.id)) this.deleted = nameOf(last)
  }

  ready = (draw: DrawApi) => {
    this.#draw = draw
    this.look.attach(draw)
  }

  /** A click on a row: the feature is selected in Draw, and the map moves to it. */
  select = (follow: MapFollowApi, feature: StoredFeature) => {
    this.mode = 'select'
    this.#draw?.selectFeature(feature.id)
    follow.onSelect(feature)
    follow.show(feature)
  }

  remove = (follow: MapFollowApi, feature: StoredFeature) => {
    this.history.step(() => this.records.remove(feature.id))
    follow.onDeselect()
    this.read()
    this.deleted = nameOf(feature)
  }

  undo = () => {
    this.deleted = undefined
    this.history.undo()
    this.read()
  }

  redo = () => {
    this.deleted = undefined
    this.history.redo()
    this.read()
  }

  endMessage = () => (this.deleted = undefined)

  keys = modifier((element: HTMLElement) => {
    const press = (event: KeyboardEvent) => {
      if (!this.args.readOnly) onUndoKey(event, this)
    }
    element.addEventListener('keydown', press)
    return () => element.removeEventListener('keydown', press)
  })

  <template>
    <AppWindow @app='Map' @handle={{@handle}} @status={{this.status}}>
      {{! A group, not a section: the window of the app is the landmark with this name. }}
      <div
        role='group'
        aria-label={{@label}}
        class='map-app'
        data-empty={{if this.listed.length 'false' 'true'}}
        {{this.keys}}
      >
        <MapFollow @awareness={{@handle.awareness}} @camera={{CAMERA}} as |follow|>
          {{! A map whose style did not load never starts, so a different style makes a new map. }}
          {{#each (this.stylesOf follow.failed) key='@identity' as |style|}}
            <MeridianMap
              class='demo-pane-canvas map-app-canvas'
              @mapStyle={{style}}
              @options={{this.options}}
              @viewState={{follow.camera}}
              @onMove={{follow.onMove}}
              @onLoad={{follow.onLoad}}
              @onError={{follow.onError}}
              as |map|
            >
              {{! Read-only: the static mode draws nothing, and no change goes to the document. }}
              <Draw
                @map={{map}}
                @mode={{if @readOnly 'static' this.mode}}
                @modes={{this.look.modes}}
                @features={{this.features}}
                @onChange={{unless @readOnly this.change}}
                @onSelect={{follow.onSelect}}
                @onDeselect={{follow.onDeselect}}
                @onReady={{this.ready}}
              />
              <map.NavigationControl @position='bottom-right' @showCompass={{false}} />
            </MeridianMap>
          {{/each}}
          {{#if this.blank}}
            <EmptyState
              class='map-app-blank'
              @icon={{MAP}}
              @title='Nothing on the map yet'
              @hint='Add a point, a line or an area'
              @action='Add a point'
              @onStart={{this.addPoint}}
            />
          {{/if}}
          <MapTools
            @awareness={{@handle.awareness}}
            @features={{this.listed}}
            @mode={{this.mode}}
            @onMode={{this.choose}}
            @onSelect={{unless @readOnly (fn this.select follow)}}
            @onDelete={{fn this.remove follow}}
            @readOnly={{@readOnly}}
          />
        </MapFollow>
        {{#if this.deleted}}
          <UndoMessage @what={{this.deleted}} @onUndo={{this.undo}} @onEnd={{this.endMessage}} />
        {{/if}}
      </div>
    </AppWindow>
  </template>
}
