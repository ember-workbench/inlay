// The documents of a room of the meet page, on the relay. The tests register a different one,
// which keeps the documents in memory.
import Service from '@ember/service'
import type { DocHandle } from '@dovetail-ts/crdt'
import { connectPane, createHandle } from '../demos/room.ts'

/** One document of a room. `stop` closes its connection and destroys the document. */
export interface RoomDoc {
  handle: DocHandle
  stop(): void
}

export default class MeetDocsService extends Service {
  /** Opens the document `doc` of `room` on the relay `url`. Null when the relay gives no room. */
  async open(url: string, room: string, doc: string): Promise<RoomDoc | null> {
    const handle = await createHandle('yjs')
    const pane = connectPane(url, room, doc, handle)
    const stop = () => {
      pane.stop()
      handle.destroy()
    }
    if (await pane.ready) return { handle, stop }
    stop()
    return null
  }
}

declare module '@ember/service' {
  interface Registry {
    'meet-docs': MeetDocsService
  }
}
