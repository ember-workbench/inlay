// The short links of the meet page (`/kqz-mwtr-pfa`), on the relay (relay/src/share.ts). The
// tests register a different one, which keeps the codes in memory.
import Service from '@ember/service'
import config from 'docs-app/config/environment'
import { createCode, drawCard, findCode } from '../components/demo/meet-share.ts'
import type { ShareCard, ShareInfo } from '../components/demo/meet-share.ts'

export default class MeetLinksService extends Service {
  /**
   * The code of the short link that the open meet page wrote into the address bar, or null. The
   * router does not know that path: the route of a short link reads this, and keeps the page.
   */
  written: string | null = null

  /** The code of the room of `card`, from the relay at `relay`. The card picture goes with it. */
  async create(relay: string, card: ShareCard, font: string): Promise<string> {
    // A page with no canvas still gets its link: the card then has no picture.
    const image = await drawCard(card, font).catch(() => undefined)
    return createCode(relay, card, image)
  }

  /** The room and the card of `code`, or undefined when the relay does not know it. */
  find(relay: string, code: string): Promise<ShareInfo | undefined> {
    return findCode(relay, code)
  }

  /**
   * True when the page is at the root of its site, as on the meet site and on a dev server. The
   * guide is under `/inlay/guide/`, with no server for a short link.
   */
  get atRoot(): boolean {
    return config.rootURL === '/'
  }

  /** The origin of the share links: this site at the root, else the meet site. */
  get origin(): string {
    return this.atRoot ? window.location.origin : 'https://meet.inlay.ember-workbench.dev'
  }

  /**
   * Shows the short link `/<code>` in the address bar, with `hash` (the mode), and no new entry
   * in the history. The room id leaves the address bar. The query stays, because the page reads
   * its relay from the query (`?relay=`) for the call and for each document after this change.
   */
  show(code: string, hash: string): void {
    if (!this.atRoot) return
    this.written = code
    if (config.locationType === 'none') return
    history.replaceState(history.state, '', `/${code}${window.location.search}${hash}`)
  }

  /** The meet page that wrote a short link closed, so the router opens that link as each other. */
  forget(): void {
    this.written = null
  }
}

declare module '@ember/service' {
  interface Registry {
    'meet-links': MeetLinksService
  }
}
