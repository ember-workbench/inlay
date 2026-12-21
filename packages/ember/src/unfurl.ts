// The previews of the links of the chat: what `<MeetingPanel @unfurl>` calls.
import { parseLinkPreview } from '@inlay-ts/core'
import type { LinkPreview } from '@inlay-ts/core'

/**
 * Gets the preview of a link. null or undefined: the page has no preview. The panel checks each
 * reply with `parseLinkPreview`, so a reply of a server can be given as it is.
 */
export type Unfurl = (url: string) => Promise<unknown>

/**
 * An `Unfurl` that asks a server: `GET <server>/unfurl?url=<address>` gives the preview as JSON,
 * or a status that is not 200 for a page with no preview. The setup agent server of the meet page
 * (`meet-agent/`) has this path. A browser cannot read an other site itself, so a server does it.
 */
export function remoteUnfurl(server: string, fetcher: typeof fetch = fetch): Unfurl {
  const base = server.replace(/\/+$/u, '')
  return async (url: string): Promise<LinkPreview | null> => {
    const response = await fetcher(`${base}/unfurl?url=${encodeURIComponent(url)}`)
    return response.ok ? parseLinkPreview(await response.json()) : null
  }
}
