import type { IncomingMessage } from 'node:http'

const BASE = 'http://relay'

/** The path of a request, with no query. Empty for an address that is not a URL, such as `//`. */
export function pathOf(req: IncomingMessage): string {
  const url = req.url ?? '/'
  return URL.canParse(url, BASE) ? new URL(url, BASE).pathname : ''
}
