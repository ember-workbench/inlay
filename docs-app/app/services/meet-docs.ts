// The documents of a room of the meet page, on the relay. The tests register a different one,
// which keeps the documents in memory.
import Service from '@ember/service'
import { ConnectionState } from '@dovetail-ts/core'
import type { Connection } from '@dovetail-ts/core'
import type { DocHandle } from '@dovetail-ts/crdt'
import { connectPane, createHandle, relayConnection } from '../demos/room.ts'

/** One document of a room. `stop` closes its connection and destroys the document. */
export interface RoomDoc {
  handle: DocHandle
  stop(): void
}

/** A connection that is in the room, and that no document uses yet. */
interface Spare {
  url: string
  room: string
  connection: Connection
}

export default class MeetDocsService extends Service {
  /** Makes a connection to the relay `url`. A test gives a different one. */
  connection = relayConnection

  #spare: Spare | undefined
  /** The documents that are open now. The spare connection closes with the last one. */
  readonly #open = new Set<RoomDoc>()

  /**
   * Opens the document `doc` of `room` on the relay `url`. Null when the relay gives no room. Each
   * document needs its own connection, so the page keeps one more in the room: the next document
   * then waits only for its content.
   */
  async open(url: string, room: string, doc: string): Promise<RoomDoc | null> {
    const handle = await createHandle('yjs')
    const connection = this.#takeSpare(url, room) ?? this.connection(url)
    const pane = connectPane(connection, room, doc, handle)
    const opened: RoomDoc = {
      handle,
      stop: () => {
        pane.stop()
        handle.destroy()
        if (this.#open.delete(opened) && this.#open.size === 0) this.#dropSpare()
      },
    }
    if (!(await pane.ready)) {
      opened.stop()
      return null
    }
    this.#open.add(opened)
    this.#keepSpare(url, room)
    return opened
  }

  override willDestroy(): void {
    super.willDestroy()
    this.#dropSpare()
  }

  /** The spare connection of the room, or undefined when it is not there or lost the relay. */
  #takeSpare(url: string, room: string): Connection | undefined {
    const spare = this.#spare
    if (!spare || spare.url !== url || spare.room !== room) return undefined
    const { connection } = spare
    if (!connection.isOpen && connection.state !== ConnectionState.Connecting) return undefined
    this.#spare = undefined
    return connection
  }

  #keepSpare(url: string, room: string): void {
    const spare = this.#spare
    if (spare?.url === url && spare.room === room) return
    this.#dropSpare()
    const connection = this.connection(url)
    connection.retain(room)
    connection.connect()
    this.#spare = { url, room, connection }
  }

  #dropSpare(): void {
    this.#spare?.connection.close()
    this.#spare = undefined
  }
}

declare module '@ember/service' {
  interface Registry {
    'meet-docs': MeetDocsService
  }
}
