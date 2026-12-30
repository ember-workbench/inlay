import Controller from '@ember/controller'

/** The query of the meet page (services/meet-url.ts reads and writes it). null: not in the URL. */
export default class MeetController extends Controller {
  queryParams = ['room', 'panel', 'relay', 'transcriber']
  /** The id of a room that has no short link. */
  room: string | null = null
  /** The tab of the panel, or `closed`. */
  panel: string | null = null
  /** The relay on this computer, for a test (demos/room.ts). */
  relay: string | null = null
  /** The engines of the transcript, for a test (meet-transcription.ts). */
  transcriber: string | null = null
}
