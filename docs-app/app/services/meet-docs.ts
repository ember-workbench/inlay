// The documents of a room of the meet page, on the relay. The tests register a different one,
// which keeps the documents in memory.
import Service from '@ember/service'
import type { Connection } from '@dovetail-ts/core'
import type { DocHandle } from '@dovetail-ts/crdt'
import { connectPane, createHandle, relayConnection } from '../demos/room.ts'

/** One document of a room. `stop` closes its connection and destroys the document. */
export interface RoomDoc {
  handle: DocHandle
  stop(): void
}

/** The time in ms that the relay has to answer on the spare connection. */
const ANSWER_MS = 2000

/**
 * Resolves false when the relay does not answer on `connection`, or refuses `room`. The connection
 * can be dead with no sign of it, for example after the computer sleeps. A relay that answers does
 * not resolve it: a large document can then use its full time.
 */
function noAnswer(connection: Connection, room: string): Promise<false> {
  return new Promise(resolve => {
    const lost = () => resolve(false)
    const timer = setTimeout(lost, ANSWER_MS)
    Promise.all([connection.ping(), connection.join(room)]).then(() => clearTimeout(timer), lost)
  })
}

/** A room with open documents. */
interface OpenRoom {
  documents: Set<RoomDoc>
  /** A connection that joins the room, and that no document uses yet. */
  spare: Connection | undefined
}

export default class MeetDocsService extends Service {
  /** Makes a connection to the relay `url`. A test gives a different one. */
  connection = relayConnection

  readonly #rooms = new Map<string, OpenRoom>()

  /**
   * Opens the document `doc` of `room` on the relay `url`. Null when the relay gives no room. Each
   * document needs its own connection, so the page keeps one more in the room: when it is open, the
   * next document waits only for its content. The spare connection closes with the last document of the room.
   */
  async open(url: string, room: string, doc: string): Promise<RoomDoc | null> {
    const key = `${url} ${room}`
    const spare = this.#takeSpare(key)
    const opened =
      (spare && (await this.#start(spare, room, doc, noAnswer(spare, room)))) ??
      (await this.#start(this.connection(url), room, doc))
    if (!opened) return null
    const open = this.#rooms.get(key) ?? { documents: new Set(), spare: undefined }
    this.#rooms.set(key, open)
    open.documents.add(opened)
    if (!open.spare) {
      open.spare = this.connection(url)
      open.spare.retain(room)
      open.spare.connect()
    }
    const stop = () => {
      opened.stop()
      if (!open.documents.delete(opened) || open.documents.size > 0) return
      open.spare?.close()
      this.#rooms.delete(key)
    }
    return { handle: opened.handle, stop }
  }

  async #start(connection: Connection, room: string, doc: string, lost?: Promise<false>) {
    const handle = await createHandle('yjs')
    const pane = connectPane(connection, room, doc, handle)
    const stop = () => {
      pane.stop()
      handle.destroy()
    }
    if (await (lost ? Promise.race([pane.ready, lost]) : pane.ready)) return { handle, stop }
    stop()
    return null
  }

  /** The spare connection of the room, or undefined when it is not there or not open. */
  #takeSpare(key: string): Connection | undefined {
    const open = this.#rooms.get(key)
    if (!open?.spare?.isOpen) return undefined
    const { spare } = open
    open.spare = undefined
    return spare
  }
}

declare module '@ember/service' {
  interface Registry {
    'meet-docs': MeetDocsService
  }
}
