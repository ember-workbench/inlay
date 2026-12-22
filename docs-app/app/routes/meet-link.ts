import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import { SHARE_CODE } from '@inlay-ts/ember'
import type MeetLinksService from '../services/meet-links.ts'

/**
 * A short link of the meet page: `/kqz-mwtr-pfa` shows the meet page with the room of the code.
 * A path that is not a code is a page of the guide, so the guide route gets it.
 */
export default class MeetLinkRoute extends Route {
  @service declare router: RouterService
  @service('meet-links') declare links: MeetLinksService

  /**
   * The open meet page writes the short link of its room into the address bar, with no route
   * change. A later hash event (a new room, Back, a hash that a person types) makes the router
   * read the address and come here. The page of that link is open already, with its call, so
   * the route change stops, and the page reads the hash.
   */
  beforeModel(transition: Transition) {
    const code = String((transition.to?.params as { code?: string } | undefined)?.code ?? '')
    if (code !== '' && code === this.links.written) transition.abort()
    else if (!SHARE_CODE.test(code)) this.router.replaceWith('page', code)
  }

  model(params: { code: string }) {
    return params.code
  }
}
