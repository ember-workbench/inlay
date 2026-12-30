import Controller from '@ember/controller'

/** The query of a short link of the meet page. Its path has the room, so it has no `room`. */
export default class MeetLinkController extends Controller {
  queryParams = ['panel', 'relay', 'transcriber']
  panel: string | null = null
  relay: string | null = null
  transcriber: string | null = null
}
