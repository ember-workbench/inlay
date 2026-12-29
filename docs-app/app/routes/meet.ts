import Route from '@ember/routing/route'
import { service } from '@ember/service'
import type Transition from '@ember/routing/transition'
import type MeetUrlService from '../services/meet-url.ts'

/** The meet page. A link of before has the room and the mode in its hash, and goes to its route. */
export default class MeetRoute extends Route {
  @service('meet-url') declare url: MeetUrlService

  beforeModel(transition: Transition) {
    this.url.redirectOldLink(transition)
  }
}
