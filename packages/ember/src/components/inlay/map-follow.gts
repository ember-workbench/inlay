import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { isDestroying, registerDestructor } from '@ember/destroyable'
import { fn, hash } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button } from '@ember-joinery/ember'
import { cursors, setCursor, setSelection, setView, views } from '@inlay-ts/core'
import type { PeerUser, PresenceAwareness, Selection } from '@inlay-ts/core'
import { cameraOn, cameraWriter, isUserMove, readCamera, sameCamera } from '@inlay-ts/meridian'
import type { Camera, StoredFeature } from '@inlay-ts/meridian'
import { FollowMachine, FollowState } from '../../follow.ts'
import { initialOf, inkOn } from '../../ink.ts'

/** A camera event of `<MeridianMap>`: its `viewState`, and the DOM event of a move of the user. */
export interface MapMoveEvent {
  viewState: Camera
  originalEvent?: unknown
}

/** A place on the map. */
export interface MapPlace {
  lng: number
  lat: number
}

/** What `<Inlay::MapFollow>` yields: the arguments `@viewState` and `@onMove` of the map. */
export interface MapFollowApi {
  camera: Camera
  onMove: (event: MapMoveEvent) => void
  /**
   * The argument `@onLoad` of the map. The component then writes the place of the pointer of the
   * user, and shows the pointer of each other person on the map.
   */
  onLoad: (map: PointerSource) => void
  /** The arguments `@onSelect` and `@onDeselect` of `<Draw>`: they write which feature the user edits. */
  onSelect: (feature: { id?: string | number }) => void
  onDeselect: () => void
  /** Moves the map to a feature, for example from the list of `<Inlay::MapTools>`. */
  show: (feature: Pick<StoredFeature, 'geometry'>) => void
  /**
   * The argument `@onError` of the map. When the style or the pictures of the map do not load, the
   * component says so, with a button that tries again.
   */
  onError: (event: MapErrorEvent) => void
  /**
   * True while the message shows. Show a new map with a style that has no pictures then: the
   * features stay on the map. After "Try again" it is false: show a new map with its own style.
   */
  failed: boolean
}

/** An error event of MapLibre. An error of one picture has its `tile`. */
export interface MapErrorEvent {
  /** `error` for an event of a map that runs. A map that cannot start has no event. */
  type?: string | undefined
  error?: unknown
  tile?: unknown
}

/**
 * The number of pictures with an error that shows the message. MapLibre gives no error for a
 * picture that a server does not have (404), so an error is the network or the server.
 */
const LOST_PICTURES = 4

/** The parts of a MapLibre map that the pointers use. */
export interface PointerSource {
  on(type: 'mousemove' | 'mouseout', listener: (event: { lngLat: MapPlace }) => void): unknown
  /** The point of a place, in pixels from the top left corner of the map. */
  project(place: [number, number]): { x: number; y: number }
  /** The element of the map: `show` uses its size. */
  getContainer?(): { clientWidth: number; clientHeight: number }
}

export interface MapFollowSignature {
  Args: {
    /** The awareness of the document. The component writes the camera to its field `view`. */
    awareness: PresenceAwareness
    /** The camera at the start. */
    camera: Camera
    /** The statechart of follow. The component makes one when it is absent. */
    follow?: FollowMachine
  }
  /** Put a `<MeridianMap @viewState={{map.camera}} @onMove={{map.onMove}}>` in the block. */
  Blocks: { default: [map: MapFollowApi] }
  Element: HTMLElement
}

/**
 * Follow mode for a map (FR-11, ADR 0002). The component owns the camera: it gives it to the map
 * in its block, and writes it to the awareness at most 10 times each second. When the user
 * follows a person, the camera is the camera of the person until the user pans or zooms. A move
 * that the map makes to follow has no original event, so it does not stop follow.
 *
 * The chips, the note and the frame are on top of the map. In a map narrower than 760 px the note
 * does not show, and the chip of the followed person is the control that stops follow.
 */
export default class MapFollow extends Component<MapFollowSignature> {
  /** Changes at each change of the awareness or follow, so the getters read again. */
  @tracked private changes = 0
  @tracked private own: Camera
  @tracked private map: PointerSource | undefined
  /** True when the map did not load. */
  @tracked failed = false
  /** False for a map that cannot start, for example with no WebGL: a new try does not help. */
  @tracked private running = true
  /** The number of pictures that did not load since the start or the last try. */
  #lost = 0
  readonly machine: FollowMachine
  readonly #write
  /** The frame that writes the pointer of the user, or 0. */
  #frame = 0

  constructor(owner: Owner, args: MapFollowSignature['Args']) {
    super(owner, args)
    this.machine = args.follow ?? new FollowMachine()
    this.own = args.camera
    this.#write = cameraWriter(args.awareness)
    // Write the camera soon, so a person can follow this user before the user moves. The write
    // waits for the end of the render: it changes the state of the other maps in the page.
    void Promise.resolve().then(() => {
      if (!isDestroying(this)) this.#write(args.camera)
    })
    // The host can remove the awareness and the map in one render, so the destructor uses the
    // awareness of the start, not the argument.
    const awareness = args.awareness
    const stop = awareness.onChange(() => this.#remote())
    registerDestructor(this, () => {
      stop()
      this.#write.cancel()
      cancelAnimationFrame(this.#frame)
      // The awareness can live longer than the map, for example when a different document opens.
      setView(awareness, null)
      setCursor(awareness, null)
      setSelection(awareness, null)
    })
  }

  get following(): boolean {
    void this.changes
    return this.machine.matches(FollowState.Following)
  }

  /** The camera that the map shows. */
  get camera(): Camera {
    void this.changes
    return (this.following && readCamera(this.machine.lastView)) || this.own
  }

  get cameraText(): string {
    return JSON.stringify(this.camera)
  }

  /** The other people with a camera in their view, one time each. */
  get people() {
    void this.changes
    const seen = new Set<string>()
    return views(this.args.awareness).filter(peer => {
      if (readCamera(peer.value) === null || seen.has(peer.user.id)) return false
      seen.add(peer.user.id)
      return true
    })
  }

  /** The person that the user follows. */
  get followed(): PeerUser | undefined {
    if (!this.following) return undefined
    return this.people.find(peer => peer.user.id === this.machine.person)?.user
  }

  get status(): string {
    return this.followed ? `You follow ${this.followed.name}` : ''
  }

  /** The pointer of each other person, and where it is on the map after the map loads. */
  get pointers() {
    void this.changes
    // A peer is not trusted: `project` throws for a latitude past a pole.
    const places = cursors(this.args.awareness).filter(({ value }) => Math.abs(value.y) <= 90)
    return places.map(({ clientId, user, value }) => {
      const at = this.map?.project([value.x, value.y])
      const style =
        at &&
        `--inlay-person: ${user.color}; --inlay-ink: ${inkOn(user.color)}; translate: ${at.x}px ${at.y}px`
      return { clientId, user, lng: value.x, lat: value.y, style: style && htmlSafe(style) }
    })
  }

  get pointersText(): string {
    return JSON.stringify(
      this.pointers.map(({ user, lng, lat }) => ({ name: user.name, lng, lat })),
    )
  }

  isFollowed = (person: string) => this.followed?.id === person

  onMove = (event: MapMoveEvent) => {
    const camera = readCamera(event.viewState)
    if (!camera) return
    // Each move of the map moves the pointers.
    this.changes++
    if (this.following) {
      // The map moves to the followed camera: only a move of the user stops follow.
      if (!isUserMove(event)) return
      this.machine.moved()
    }
    this.own = camera
    this.changes++
    this.#write(camera)
  }

  onLoad = (map: PointerSource) => {
    this.map = map
    // Each write renders the maps of all the people, so there is one write in each frame.
    map.on('mousemove', ({ lngLat }) => {
      cancelAnimationFrame(this.#frame)
      this.#frame = requestAnimationFrame(() =>
        setCursor(this.args.awareness, { x: lngLat.lng, y: lngLat.lat }),
      )
    })
    map.on('mouseout', () => {
      cancelAnimationFrame(this.#frame)
      setCursor(this.args.awareness, null)
    })
  }

  show = (feature: Pick<StoredFeature, 'geometry'>) => {
    const { clientWidth: width = 640, clientHeight: height = 480 } =
      this.map?.getContainer?.() ?? {}
    const camera = cameraOn(feature, this.camera, { width, height })
    // The user moves the map here, so it stops follow, as a pan does.
    if (this.following) this.machine.moved()
    this.own = camera
    this.changes++
    this.#write(camera)
  }

  onError = (event: MapErrorEvent) => {
    if (event.type === undefined) this.running = false
    this.#lost += event.tile === undefined ? LOST_PICTURES : 1
    if (this.#lost >= LOST_PICTURES) this.failed = true
  }

  get canRetry(): boolean {
    return this.failed && this.running
  }

  retry = () => {
    this.#lost = 0
    this.failed = false
  }

  onSelect = (feature: { id?: string | number }) =>
    this.#select({ kind: 'feature', ids: [String(feature.id)] })

  onDeselect = () => this.#select(null)

  /** Draw deselects while it renders a new mode, so the write waits for the end of the render. */
  #select(selection: Selection | null): void {
    void Promise.resolve().then(() => {
      if (!isDestroying(this)) setSelection(this.args.awareness, selection)
    })
  }

  /** The chip of a person: it follows the person, or stops follow of that person. */
  toggle = (person: string) => (this.isFollowed(person) ? this.unfollow() : this.follow(person))

  follow = (person: string) => {
    this.machine.follow(person)
    this.#remote()
  }

  unfollow = () => {
    if (this.machine.can.unfollow) this.machine.unfollow()
    this.changes++
  }

  /** Gives the camera of the followed person to the statechart, or stops when the person left. */
  #remote(): void {
    this.changes++
    if (!this.machine.matches(FollowState.Following)) return
    const person = views(this.args.awareness).find(peer => peer.user.id === this.machine.person)
    const camera = person ? readCamera(person.value) : null
    if (camera) {
      this.machine.view(camera)
      if (sameCamera(camera, this.own)) return
      // A follower shows the camera of the person, so a person who follows the follower sees it.
      this.own = camera
      this.#write(camera)
    } else {
      this.machine.left()
    }
  }

  <template>
    <section
      class='inlay-map'
      data-test-inlay-map
      data-state={{if this.following 'following' 'idle'}}
      data-camera={{this.cameraText}}
      data-pointers={{this.pointersText}}
      ...attributes
    >
      {{yield
        (hash
          camera=this.camera
          onMove=this.onMove
          onLoad=this.onLoad
          onSelect=this.onSelect
          onDeselect=this.onDeselect
          show=this.show
          onError=this.onError
          failed=this.failed
        )
      }}
      <div class='inlay-map-failed' data-failed={{if this.failed 'true' 'false'}}>
        <span role='status' data-test-inlay-map-failed>{{if
            this.failed
            'The map did not load'
          }}</span>
        {{#if this.canRetry}}
          <Button
            @variant='outline'
            @size='sm'
            data-test-inlay-map-retry
            {{on 'click' this.retry}}
          >Try again</Button>
        {{/if}}
      </div>
      {{! The names of the people are in the chips, so the pointers are not for a screen reader. }}
      <div class='inlay-map-pointers' aria-hidden='true'>
        {{#each this.pointers key='clientId' as |pointer|}}
          {{#if pointer.style}}
            <span class='inlay-map-pointer' style={{pointer.style}}>{{pointer.user.name}}</span>
          {{/if}}
        {{/each}}
      </div>
      {{#if this.followed}}
        <div
          class='inlay-map-frame'
          aria-hidden='true'
          data-test-inlay-map-frame
          data-color={{this.followed.color}}
          style='--inlay-person: {{this.followed.color}}'
        ></div>
      {{/if}}
      <div class='inlay-map-people' role='group' aria-label='Follow a person'>
        {{#each this.people key='clientId' as |peer|}}
          <Button
            class='inlay-map-chip'
            @variant={{if (this.isFollowed peer.user.id) 'default' 'outline'}}
            data-followed={{if (this.isFollowed peer.user.id) 'true' 'false'}}
            data-test-inlay-map-follow
            {{on 'click' (fn this.toggle peer.user.id)}}
          >
            <span
              class='inlay-map-face'
              aria-hidden='true'
              data-initial={{initialOf peer.user.name}}
              style='--inlay-person: {{peer.user.color}}; --inlay-ink: {{inkOn peer.user.color}}'
            ></span>
            <span class='inlay-map-chip-text'>
              {{if (this.isFollowed peer.user.id) 'Following' 'Follow'}}
              <span data-test-inlay-map-person>{{peer.user.name}}</span>
            </span>
          </Button>
        {{/each}}
      </div>
      <div class='inlay-map-note'>
        <span role='status' data-test-inlay-map-status>{{this.status}}</span>
        {{#if this.following}}
          <Button
            @variant='outline'
            @size='sm'
            data-test-inlay-map-unfollow
            {{on 'click' this.unfollow}}
          >Stop</Button>
        {{/if}}
      </div>
      <style>
        /* The tools are a row above the map, and the list is at its side. In a narrow map the list
           is below it. The map is the first element of the block. An element that is over the map
           has the area of the map as its box. */
        .inlay-map {
          position: relative;
          display: grid;
          grid-template:
            'tools tools' auto
            'map side' minmax(0, 1fr)
            'foot foot' auto
            / minmax(0, 1fr) auto;
          container-type: inline-size;
        }
        .inlay-map > :first-child,
        .inlay-map > :is(.inlay-map-pointers, .inlay-map-frame, .inlay-map-people),
        .inlay-map > :is(.inlay-map-note, .inlay-map-failed) {
          grid-area: map;
          min-width: 0;
        }
        /* A message over the map. The features stay on the map. */
        .inlay-map-failed {
          position: absolute;
          inset-block-end: 1rem;
          inset-inline: 0;
          z-index: 3;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          width: fit-content;
          max-width: calc(100% - 2rem);
          box-sizing: border-box;
          margin-inline: auto;
          padding: 0.5rem 0.5rem 0.5rem 1rem;
          border: 1px solid var(--border);
          border-radius: 0.625rem;
          background: var(--popover);
          color: var(--popover-foreground);
          font-size: 0.875rem;
        }
        .inlay-map-failed[data-failed='false'] {
          width: 1px;
          height: 1px;
          padding: 0;
          border: 0;
          overflow: hidden;
          clip-path: inset(50%);
        }
        /* The zoom buttons and the attribution of MapLibre, in the tokens of Joinery. An icon
           of MapLibre is a black image: in the dark scheme, it shows white. */
        .inlay-map .maplibregl-ctrl-group,
        .inlay-map .maplibregl-ctrl.maplibregl-ctrl-attrib {
          background: var(--popover);
          color: var(--popover-foreground);
        }
        .inlay-map .maplibregl-ctrl-attrib a {
          color: inherit;
        }
        .inlay-map .maplibregl-ctrl-group button + button {
          border-top-color: var(--border);
        }
        .dark .inlay-map .maplibregl-ctrl-icon,
        .dark .inlay-map .maplibregl-ctrl-attrib-button {
          filter: invert(1);
        }
        .inlay-map-frame {
          position: absolute;
          inset: 0;
          z-index: 2;
          pointer-events: none;
          box-shadow: inset 0 0 0 4px var(--inlay-person);
        }
        .inlay-map-people {
          position: absolute;
          inset-block-start: 0.75rem;
          inset-inline-end: 0.75rem;
          z-index: 3;
          display: flex;
          flex-wrap: wrap;
          justify-content: flex-end;
          gap: 0.5rem;
          /* The chips stay clear of the note at the centre. */
          max-width: calc(50% - 7rem);
        }
        .inlay-map-chip.inlay-map-chip {
          gap: 0.5rem;
          min-width: 2.75rem;
          height: 2.75rem;
          padding-inline: 0.4375rem 0.875rem;
          border-radius: 999px;
        }
        /* The focus ring of Joinery is also a shadow. */
        .inlay-map-chip.inlay-map-chip:not(:focus-visible) {
          box-shadow:
            0 1px 2px rgb(0 0 0 / 10%),
            0 6px 16px rgb(0 0 0 / 14%);
        }
        .inlay-map-face {
          flex: none;
          display: grid;
          place-items: center;
          width: 1.75rem;
          height: 1.75rem;
          border: 2px solid #fff;
          border-radius: 50%;
          background: var(--inlay-person);
          color: var(--inlay-ink);
          font-size: 0.75rem;
          font-weight: 700;
        }
        /* The initial is not in the text of the chip, so the name of the chip is plain. */
        .inlay-map-face::before {
          content: attr(data-initial);
        }
        /* The pointers are on the map and under its controls. The map is the first element of
           the block, so a point of the map is a point of this layer. */
        .inlay-map-pointers {
          position: absolute;
          inset: 0;
          z-index: 1;
          overflow: hidden;
          pointer-events: none;
        }
        .inlay-map-pointer {
          position: absolute;
          inset: 0 auto auto 0;
          margin: 14px 0 0 10px;
          padding: 2px 6px;
          border-radius: 6px;
          background: var(--inlay-person);
          color: var(--inlay-ink);
          font-size: 0.75rem;
          font-weight: 700;
          white-space: nowrap;
        }
        .inlay-map-pointer::before {
          content: '';
          position: absolute;
          inset: -14px auto auto -10px;
          width: 14px;
          height: 18px;
          background: var(--inlay-person);
          clip-path: polygon(0 0, 0 100%, 34% 72%, 100% 70%);
        }
        .inlay-map-note {
          position: absolute;
          inset-block-start: 0.75rem;
          inset-inline-start: 50%;
          z-index: 3;
          transform: translateX(-50%);
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.25rem 0.25rem 0.25rem 1rem;
          border: 1px solid var(--border);
          border-radius: 999px;
          background: var(--popover);
          color: var(--popover-foreground);
          font-size: 0.875rem;
          font-weight: 600;
          white-space: nowrap;
          box-shadow:
            0 1px 2px rgb(0 0 0 / 10%),
            0 6px 16px rgb(0 0 0 / 14%);
        }
        /* The status is always in the page: a screen reader reads a change of it, not a new one. */
        .inlay-map[data-state='idle'] > .inlay-map-note {
          display: block;
          width: 1px;
          height: 1px;
          padding: 0;
          border: 0;
          overflow: hidden;
          clip-path: inset(50%);
        }
        /* The chips and the tools have no room for the note: the chip of the person stops follow. */
        @container (max-width: 760px) {
          .inlay-map-people {
            max-width: calc(100% - 8.5rem);
          }
          .inlay-map > .inlay-map-note {
            display: block;
            width: 1px;
            height: 1px;
            padding: 0;
            border: 0;
            overflow: hidden;
            clip-path: inset(50%);
          }
          .inlay-map-note > button {
            display: none;
          }
        }
        @container (max-width: 640px) {
          .inlay-map-failed > button {
            height: 2.75rem;
          }
        }
        @container (max-width: 480px) {
          .inlay-map-chip.inlay-map-chip[data-followed='false'] {
            padding-inline: 0.4375rem;
          }
          .inlay-map-chip[data-followed='false'] > .inlay-map-chip-text {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
          }
        }
      </style>
    </section>
  </template>
}
