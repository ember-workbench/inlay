import Route from '@ember/routing/route'
import { registerDestructor } from '@ember/destroyable'
import { service } from '@ember/service'
import rehypeShikiFromHighlighter from '@shikijs/rehype/core'
import { setupKolay } from 'kolay/setup'
import type RouterService from '@ember/routing/router-service'
import type { Manifest } from 'kolay'
import { highlighter, LANG_ALIAS, THEMES } from '../highlight.ts'
import { routeLinks } from '../links.ts'
import { BookingDemo } from '../components/demo/booking.gts'
import { followScheme } from '../color-scheme.ts'
import { MeetingDemo } from '../components/demo/meeting.gts'
import { MeetingSetupDemo } from '../components/demo/meeting-setup.gts'
import { CodeDemo, FormDemo, OutlineDemo, PollDemo } from '../components/demo/simple.gts'
import { BoardDemo, MapDemo, WhiteboardDemo } from '../components/demo/rich.gts'
import { SlidesDemo } from '../components/demo/slides.gts'
import { SheetDemo } from '../components/demo/sheet.gts'
import { DocsDemo } from '../components/demo/docs.gts'

export default class ApplicationRoute extends Route {
  @service declare router: RouterService

  constructor(...args: ConstructorParameters<typeof Route>) {
    super(...args)
    routeLinks(this, this.router)
    // The guide and the demos follow the Joinery display mode (app/color-scheme.ts).
    registerDestructor(this, followScheme())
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

    return { manifest }
  }
}
