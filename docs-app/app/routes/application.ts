import Route from '@ember/routing/route'
import { registerDestructor } from '@ember/destroyable'
import { service } from '@ember/service'
import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import { setupKolay } from 'kolay/setup'
import type RouterService from '@ember/routing/router-service'
import type { Manifest } from 'kolay'
import { highlighter, LANG_ALIAS, THEMES } from '../highlight.ts'
import { routeLinks } from '../links.ts'
import { isMeetRoute } from '../services/meet-url.ts'
import { BookingDemo } from '../components/demo/booking.gts'
import { followScheme, GUIDE_ATTRIBUTE } from '../color-scheme.ts'
import { MeetingDemo } from '../components/demo/meeting.gts'
import { MeetingSetupDemo } from '../components/demo/meeting-setup.gts'
import { CodeDemo, FormDemo, OutlineDemo, PollDemo } from '../components/demo/simple.gts'
import { BoardDemo, MapDemo } from '../components/demo/rich.gts'
import { WhiteboardDemo } from '../components/demo/whiteboard.gts'
import { SlidesDemo } from '../components/demo/slides.gts'
import { SheetDemo } from '../components/demo/sheet.gts'
import { DocsDemo } from '../components/demo/docs.gts'
import { VersionsDemo } from '../components/demo/versions.gts'

const MERMAID_URL = 'https://esm.sh/mermaid@12.4.1'
const REPL_CACHE = Symbol.for('__repl-sdk__compiler__')

type ReplCache = { resolves?: Record<string, unknown> }

// Kolay (through repl-sdk) loads the newest Mermaid from esm.sh at run time, and its `modules`
// option cannot replace that. A diagram of Mermaid 13.0.0 has no text alternative. So this puts
// a pinned version in the module cache of repl-sdk, which repl-sdk reads first.
// shortcut: uses the cache key of repl-sdk 1.6.2, remove it when Kolay can set the version.
function pinMermaid(): void {
  const global = globalThis as unknown as Record<symbol, ReplCache | undefined>
  const resolves = ((global[REPL_CACHE] ??= {}).resolves ??= {})
  let loaded: Promise<unknown> | undefined
  Object.defineProperty(resolves, 'mermaid', {
    configurable: true,
    get: () => (loaded ??= import(/* @vite-ignore */ MERMAID_URL)),
  })
}

export default class ApplicationRoute extends Route {
  @service declare router: RouterService

  constructor(...args: ConstructorParameters<typeof Route>) {
    super(...args)
    routeLinks(this, this.router)
    // The guide is dark. The meet page follows the Joinery display mode (app/color-scheme.ts).
    registerDestructor(this, followScheme())
    const markGuide = () =>
      document.documentElement.toggleAttribute(
        GUIDE_ATTRIBUTE,
        !isMeetRoute(this.router.currentRouteName),
      )
    this.router.on('routeDidChange', markGuide)
    registerDestructor(this, () => {
      this.router.off('routeDidChange', markGuide)
      document.documentElement.removeAttribute(GUIDE_ATTRIBUTE)
    })
  }

  async model(): Promise<{ manifest: Manifest }> {
    const shiki = await highlighter()

    const manifest = await setupKolay(this, {
      // The demo pages (docs-app/app/templates/demos) render these.
      topLevelScope: {
        BookingDemo,
        BoardDemo,
        CodeDemo,
        DocsDemo,
        FormDemo,
        MapDemo,
        MeetingDemo,
        MeetingSetupDemo,
        OutlineDemo,
        PollDemo,
        SheetDemo,
        SlidesDemo,
        VersionsDemo,
        WhiteboardDemo,
      },
      rehypePlugins: [
        [
          rehypeShikiFromHighlighter,
          shiki,
          { themes: THEMES, defaultColor: 'light-dark()', langAlias: LANG_ALIAS },
        ],
      ],
    })

    // After `setupKolay`, because repl-sdk must load before its cache exists.
    pinMermaid()

    return { manifest }
  }
}
