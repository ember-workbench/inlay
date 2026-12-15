import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type DemoLocationService from '../services/demo-location.ts'
import { isEmbed } from '../components/demo/embeds.ts'

/**
 * The guide has no landing page of its own: start at the introduction. The frame of the live demo
 * on the landing page loads `guide/#hero`, a file that the server always has, and goes to the
 * hero route. A frame of one demo loads `guide/#demo=<kind>` in the same way.
 */
export default class IndexRoute extends Route {
  @service declare router: RouterService
  @service('demo-location') declare location: DemoLocationService

  beforeModel() {
    const demo = /^#demo=([a-z]+)$/.exec(this.location.hash)?.[1]
    if (this.location.hash === '#hero') this.router.replaceWith('hero')
    else if (demo && isEmbed(demo)) this.router.replaceWith('embed', demo)
    else this.router.replaceWith('/getting-started/introduction.md')
  }
}
