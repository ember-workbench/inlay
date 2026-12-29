import Component from '@glimmer/component'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { PageNav } from 'kolay/components'
import { title } from '../titles.ts'
import { isMeetRoute } from '../services/meet-url.ts'
import type MeetUrlService from '../services/meet-url.ts'
import MeetRoom from '../components/demo/meet.gts'
import '../components/demo/meet.css'
import WorkbenchHeader from '../components/workbench-header.gts'
import WorkbenchFooter from '../components/workbench-footer.gts'

/** On phones the contents start collapsed, so the page is not pushed below the fold. */
const WIDE = typeof matchMedia === 'function' && matchMedia('(min-width: 861px)').matches

/**
 * The guide's chrome: the contents, between the shared Ember Workbench header and footer. The hero route and the
 * embed route (the live demos of the landing page, in frames) and the meet page have no chrome.
 *
 * The meet page is here and not in the template of a route: a room starts at `/meet` and then has its
 * short link (`/<code>`), and the call must stay when the route changes. The server of
 * meet.inlay.ember-workbench.dev sends `/` to `/meet` (docs-app/meet/Caddyfile).
 */
export default class Application extends Component {
  @service declare router: RouterService

  @service('meet-url') declare url: MeetUrlService

  get meet(): boolean {
    return isMeetRoute(this.router.currentRouteName)
  }

  get bare(): boolean {
    return ['hero', 'embed'].includes(this.router.currentRouteName ?? '')
  }

  <template>
    {{#if this.meet}}
      {{#each this.url.pages key='@identity'}}
        <div class='meet-page'>
          <MeetRoom />
        </div>
      {{/each}}
    {{else if this.bare}}
      {{outlet}}
    {{else}}
      <WorkbenchHeader />

      <div class='guide-layout'>
        <details class='guide-sidebar' open={{WIDE}}>
          <summary>Contents</summary>
          <PageNav aria-label='Guide'>
            <:page as |x|>
              <x.Link>{{title x.page.name}}</x.Link>
            </:page>
            <:collection as |x|>
              {{title x.collection.name}}
            </:collection>
          </PageNav>
        </details>

        <main class='guide-main'>
          {{outlet}}
        </main>
      </div>

      <WorkbenchFooter />
    {{/if}}
  </template>
}
