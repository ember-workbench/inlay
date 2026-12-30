// The URL of the meet page. The page writes its place here, and it reads the place that Back,
// Forward or a link gives.
//
//   /meet                              the start            /meet/new   the setup page
//   /<code>                            the grid             /meet?room=<id>, with no short link
//   /<code>/stage                      the stage
//   /<code>/workspace/<document>       a document of the workspace
//   ?panel=<tab> or ?panel=closed      the panel. Without it, the panel is as the mode opens it.
import Service, { service } from '@ember/service'
import { registerDestructor } from '@ember/destroyable'
import { tracked } from '@glimmer/tracking'
import type Owner from '@ember/owner'
import type RouteInfo from '@ember/routing/route-info'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import type { MeetingPanelTab } from '@inlay-ts/ember'
import type { ModeName } from '../../machines/meet-page/machine.ts'
import type { MeetInterview } from '../components/demo/meet-setup.gts'
import { isRoomId, readHash } from '../demos/room.ts'
import type DemoLocationService from './demo-location.ts'

/** The tabs of the panel of the page. The reactions are a control of the call, in each mode. */
export const PANEL_TABS = [
  'chat',
  'hands',
  'agenda',
  'documents',
  'transcript',
] as const satisfies readonly MeetingPanelTab[]

/** The panel in the URL. */
export type PanelParam = (typeof PANEL_TABS)[number] | 'closed'

/** Where a person is in a room. */
export interface MeetPlace {
  mode: ModeName
  /** The document of the workspace. */
  document: string | null
  /** null: the panel is as the mode opens it. */
  panel: PanelParam | null
}

/**
 * The start, the setup page, or a room. The path has the code of a room (its short link), or else the
 * query has its id. With a code, `room` is the id when the page knows it.
 */
export interface MeetUrl extends MeetPlace {
  screen: 'start' | 'setup' | 'room'
  code: string | null
  room: string | null
}

export const GRID: MeetPlace = { mode: 'grid', document: null, panel: null }
export const START: MeetUrl = { screen: 'start', code: null, room: null, ...GRID }

const MODE_NAMES: readonly ModeName[] = ['grid', 'stage', 'workspace']

const param = (to: RouteInfo, name: string): string | null => {
  const value = to.find(({ params }) => typeof params?.[name] === 'string')?.params?.[name]
  return typeof value === 'string' ? value : null
}
export const codeOf = (to: RouteInfo) => param(to, 'code')
export const documentOf = (to: RouteInfo) => param(to, 'document_id')
export const modeOf = (to: RouteInfo): ModeName => {
  const parts = to.name.split('.')
  return MODE_NAMES.find(name => parts.includes(name)) ?? 'grid'
}

const queryOf = (to: RouteInfo, name: string): string | null => {
  const value = to.queryParams?.[name]
  return typeof value === 'string' ? value : null
}

/** True for each route that shows the meet page. */
export const isMeetRoute = (name: string | null | undefined): boolean =>
  ['meet', 'meet-link'].includes(name?.split('.')[0] ?? '')

function read(to: RouteInfo): MeetUrl {
  const code = codeOf(to)
  const id = queryOf(to, 'room')
  const room = !code && id && isRoomId(id) ? id : null
  const panel = queryOf(to, 'panel')
  if (!code && !room) return { ...START, screen: to.name === 'meet.new' ? 'setup' : 'start' }
  return {
    screen: 'room',
    code,
    room,
    mode: modeOf(to),
    document: documentOf(to),
    panel: [...PANEL_TABS, 'closed' as const].find(name => name === panel) ?? null,
  }
}

/** True when the address of `a` and `b` is the same. With a code, the id is not in the address. */
export const same = (a: MeetUrl, b: MeetUrl) =>
  (Object.keys(a) as (keyof MeetUrl)[]).every(
    key => a[key] === b[key] || (key === 'room' && a.code !== null),
  )

/** True for two places of one room, and for the start and the setup page, which have no room. */
const sameRoom = (a: MeetUrl, b: MeetUrl) =>
  a.code === null && a.room === null
    ? b.code === null && b.room === null
    : (a.code !== null && a.code === b.code) || (a.room !== null && a.room === b.room)

/**
 * True when Back must go from `next` to `before`. The short link of the same room is no new place.
 * The first document of an empty workspace takes the place of the empty workspace.
 */
export const isMove = (before: MeetUrl, next: MeetUrl): boolean =>
  (next.code === null && next.room !== before.room) ||
  next.mode !== before.mode ||
  (before.document !== null && next.document !== before.document)

/** The room and the mode in the hash of a link of before (`#room=<id>&mode=stage`). */
function readOldLink(hash: string): { room: string | null; mode: ModeName | null } {
  const mode = new URLSearchParams(hash.replace(/^#/, '')).get('mode')
  return { room: readHash(hash).room, mode: MODE_NAMES.find(name => name === mode) ?? null }
}

export default class MeetUrlService extends Service {
  @service declare router: RouterService
  @service('demo-location') declare location: DemoLocationService

  /**
   * One item for the open page. Back to the start, or a link of a different room, gives a new item.
   * The application template then makes a new page, and the old one leaves its call.
   */
  @tracked pages: readonly object[] = [{}]
  /** The setup of a meeting that the person started, so Back and Forward keep it. */
  interview: MeetInterview | undefined

  /** The URL that shows, or the one that the page asked for and that comes next. */
  #url: MeetUrl | undefined
  /** The room of each code that the page knows. A room starts with its id and gets its code later. */
  readonly #rooms = new Map<string, string>()
  /** The transitions that the page started. The page has that place already. */
  readonly #own = new WeakSet<Transition>()
  /** The page asked for a new history entry, and the router did not write it yet. */
  #pushes = false
  readonly #listeners = new Set<(url: MeetUrl) => void>()

  constructor(owner: Owner) {
    super(owner)
    const changed = (transition: Transition) => this.#changed(transition)
    this.router.on('routeDidChange', changed)
    registerDestructor(this, () => this.router.off('routeDidChange', changed))
  }

  get current(): MeetUrl {
    return this.#url ?? START
  }

  /** Calls `listener` when Back, Forward or a link changes the place in the open room. */
  onChange(listener: (url: MeetUrl) => void): () => void {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #changed(transition: Transition): void {
    this.#pushes = false
    const to = this.router.currentRoute
    if (!to || !isMeetRoute(to.name)) {
      this.#url = undefined
      return
    }
    if (this.#own.has(transition)) return
    const before = this.#url
    const found = read(to)
    const url = found.code ? { ...found, room: this.#rooms.get(found.code) ?? null } : found
    this.#url = url
    if (before && !sameRoom(before, url)) this.pages = [{}]
    else for (const listener of this.#listeners) listener(url)
  }

  /** Writes the place of the page. `push` makes a new entry in the history. */
  write(url: MeetUrl, push: boolean): Transition | undefined {
    if (url.code && url.room) this.#rooms.set(url.code, url.room)
    const before = this.#url
    if (!before) return undefined
    this.#url = url
    if (same(before, url)) return undefined
    // The router drops a transition when a newer one starts. The new entry must not go with it.
    this.#pushes ||= push
    const transition = this.#go(url, this.#pushes)
    this.#own.add(transition)
    return transition
  }

  #go(url: MeetUrl, push: boolean, from: RouteInfo | null = this.router.currentRoute): Transition {
    const { name, models, query } = this.#route(url, from)
    const options = { queryParams: query }
    return push
      ? this.router.transitionTo(name, ...models, options)
      : this.router.replaceWith(name, ...models, options)
  }

  #route(url: MeetUrl, from: RouteInfo | null) {
    const { screen, code, room, mode, document, panel } = url
    const parts = [code ? 'meet-link' : 'meet']
    if (screen === 'setup') parts.push('new')
    else if (mode === 'grid') parts.push('index')
    else parts.push(mode)
    if (mode === 'workspace') parts.push(document ? 'document' : 'index')
    // The page reads its relay from the query for the call and for each document.
    const kept = {
      relay: from && queryOf(from, 'relay'),
      transcriber: from && queryOf(from, 'transcriber'),
    }
    return {
      name: parts.join('.'),
      models: [code, document].filter(model => model !== null),
      query: { panel, ...kept, ...(code ? {} : { room }) },
    }
  }

  /** The full link of a room that has no short link. */
  roomLink(room: string): string {
    const url = { ...START, screen: 'room' as const, room }
    const { name, query } = this.#route(url, this.router.currentRoute)
    const given = Object.fromEntries(Object.entries(query).filter(([, value]) => value !== null))
    return new URL(this.router.urlFor(name, { queryParams: given }), this.location.href).href
  }

  /** A link of before opens: the room and the mode go from its hash into the route. */
  redirectOldLink({ to }: Transition): void {
    if (!to) return
    const url = read(to)
    const { room, mode } = readOldLink(this.location.hash)
    if (!url.code && !url.room && room)
      this.#go({ ...START, screen: 'room', room, mode: mode ?? 'grid' }, false, to)
    else if (url.screen === 'room' && url.mode === 'grid' && mode && mode !== 'grid')
      this.#go({ ...url, mode }, false, to)
  }

  /** The hash of the open page changed: a person wrote or clicked a link of before. */
  readOldHash(): void {
    const url = this.current
    const { room, mode } = readOldLink(this.location.hash)
    if (room && room !== url.room)
      this.#go({ ...START, screen: 'room', room, mode: mode ?? 'grid' }, false)
    else if (mode && url.screen === 'room' && mode !== url.mode)
      this.#go({ ...url, mode, document: null }, false)
  }

  /**
   * Goes back one entry: the person closed the thing that the last entry opened. `url` is the place
   * of the entry before it.
   */
  back(url: MeetUrl): void {
    this.#url = url
    this.location.back()
  }
}

declare module '@ember/service' {
  interface Registry {
    'meet-url': MeetUrlService
  }
}
