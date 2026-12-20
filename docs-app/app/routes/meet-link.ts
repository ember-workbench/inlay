import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import { SHARE_CODE } from '@inlay-ts/ember'

/**
 * A short link of the meet page: `/kqz-mwtr-pfa` shows the meet page with the room of the code.
 * A path that is not a code is a page of the guide, so the guide route gets it.
 */
export default class MeetLinkRoute extends Route {
  @service declare router: RouterService

  beforeModel(transition: Transition) {
    const code = String((transition.to?.params as { code?: string } | undefined)?.code ?? '')
    if (!SHARE_CODE.test(code)) this.router.replaceWith('page', code)
  }

  model(params: { code: string }) {
    return params.code
  }
}
