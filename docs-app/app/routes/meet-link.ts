import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type RouterService from '@ember/routing/router-service'
import type Transition from '@ember/routing/transition'
import { SHARE_CODE } from '@inlay-ts/ember'
import { codeOf, documentOf, modeOf } from '../services/meet-url.ts'
import type MeetUrlService from '../services/meet-url.ts'

/**
 * A short link of the meet page: `/kqz-mwtr-pfa` shows the meet page with the room of the code.
 * A path that is not a code is a page of the guide, so the guide route gets it.
 */
export default class MeetLinkRoute extends Route {
  @service declare router: RouterService
  @service('meet-url') declare url: MeetUrlService

  beforeModel(transition: Transition) {
    const { to } = transition
    if (!to) return
    const code = codeOf(to) ?? ''
    if (SHARE_CODE.test(code)) return this.url.redirectOldLink(transition)
    const mode = modeOf(to)
    const path = [code, mode === 'grid' ? null : mode, documentOf(to)].filter(Boolean).join('/')
    this.router.replaceWith('page', path)
  }
}
