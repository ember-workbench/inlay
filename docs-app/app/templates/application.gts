import Component from '@glimmer/component'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import { PageNav } from 'kolay/components'
import { title } from '../titles.ts'
import WorkbenchFooter from '../components/workbench-footer.gts'

const LOGO = `${import.meta.env.BASE_URL}logo.svg`
const SITE = 'https://ember-workbench.dev/inlay/'

/** On phones the contents start collapsed, so the page is not pushed below the fold. */
const WIDE = typeof matchMedia === 'function' && matchMedia('(min-width: 861px)').matches

/**
 * The guide's chrome: header, contents and the shared Ember Workbench footer. The hero route and the
 * embed route (the live demos of the landing page, in frames) and the meet route have no chrome.
 */
export default class Application extends Component {
  @service declare router: RouterService

  get bare(): boolean {
    return ['hero', 'embed', 'meet', 'meet-link'].includes(this.router.currentRouteName ?? '')
  }

  <template>
    {{#if this.bare}}
      {{outlet}}
    {{else}}
      <header class='guide-header'>
        <a class='guide-brand' href={{SITE}}>
          <img src={{LOGO}} alt='' width='26' height='26' />
          <strong>Inlay</strong>
          <span class='guide-tag'>Guide</span>
        </a>
        <nav aria-label='Site'>
          <a href={{SITE}}>Home</a>
          <a href='https://github.com/ember-workbench/inlay'>GitHub</a>
        </nav>
      </header>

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
