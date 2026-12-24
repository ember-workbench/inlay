// The preview of a link of the chat: the title, the description and the picture that a public
// page gives in its head.
//
// The guard: the address must be a plain public web address (`publicWebAddress`), each name
// resolves only to public addresses at the time of the connection (the `lookup` of the request,
// so a name cannot change between the check and the connection), each redirect has the same
// check, and a load stops at 512 KB.
import { request as httpRequest } from 'node:http'
import type { IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { isIP } from 'node:net'
import type { LookupFunction } from 'node:net'
import type { LinkPreview } from '@inlay-ts/core'
import { privateAddress, publicAddresses } from './site.ts'
import type { Resolve } from './site.ts'

/** Gets the HTML of a public page. */
export type PageFetcher = (url: URL, signal: AbortSignal) => Promise<string>

const MOST_BYTES = 512 * 1024
const MOST_REDIRECTS = 3

/** `address` as a URL. Throws when it is not http or https on the default port of a public host. */
export function publicWebAddress(address: string): URL {
  const refuse = () => new Error(`${address.slice(0, 200)} is not a public web address.`)
  let url: URL
  try {
    url = new URL(address)
  } catch {
    throw refuse()
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw refuse()
  if (url.username !== '' || url.password !== '' || url.port !== '') throw refuse()
  const host = url.hostname.replace(/^\[|\]$/gu, '')
  // The connection asks no resolver for an IP address, so the check of it is here.
  if (isIP(host) !== 0 ? privateAddress(host) : !host.includes('.') || host.endsWith('.localhost'))
    throw refuse()
  return url
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** Plain text of one line from the text of an attribute or of a title. */
function plain(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) => {
      if (name.startsWith('#')) {
        const code = Number.parseInt(
          name.slice(name[1]?.toLowerCase() === 'x' ? 2 : 1),
          name[1]?.toLowerCase() === 'x' ? 16 : 10,
        )
        return Number.isInteger(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : ''
      }
      return ENTITIES[name.toLowerCase()] ?? whole
    })
    .replace(/\s+/gu, ' ')
    .trim()
}

/**
 * The place of each tag of `html` that `start` finds: `at` is the start of the tag and `end` is
 * after its `>`. It looks for each `>` one time, so a page with no end of a tag takes no time.
 */
function* tags(html: string, start: RegExp): Iterable<{ at: number; end: number }> {
  let end = 0
  for (const { index: at } of html.matchAll(start)) {
    if (at < end) continue
    end = html.indexOf('>', at) + 1
    if (end === 0) return
    yield { at, end }
  }
}

/** The text of the first title of `head`, or an empty text with no title or no end of it. */
function titleText(head: string): string {
  for (const { end } of tags(head, /<title/giu)) {
    const rest = head.slice(end)
    const close = rest.search(/<\/title\s*>/iu)
    return close === -1 ? '' : rest.slice(0, close)
  }
  return ''
}

// A name starts only where no name is before it, so a long name is read one time.
const ATTRIBUTE = /(?<![a-z:_-])([a-z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/giu

/** The preview that the head of `html` gives for the page at `url`, or null with no title. */
export function readPreview(html: string, url: URL): LinkPreview | null {
  const head = html.slice(0, MOST_BYTES).split(/<\/head\s*>|<body[\s>]/iu)[0] ?? ''
  const meta = new Map<string, string>()
  for (const { at, end } of tags(head, /<meta\s/giu)) {
    const attributes = new Map<string, string>()
    for (const match of head.slice(at, end).matchAll(ATTRIBUTE))
      attributes.set((match[1] ?? '').toLowerCase(), match[2] ?? match[3] ?? match[4] ?? '')
    const name = (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase()
    const content = attributes.get('content')
    if (name !== '' && content !== undefined && !meta.has(name)) meta.set(name, plain(content))
  }
  const title = meta.get('og:title') || plain(titleText(head))
  if (title === '') return null
  let image: string | null = null
  try {
    const found = meta.get('og:image')
    const address = found ? new URL(found, url) : null
    if (address?.protocol === 'https:') image = address.href.slice(0, 2000)
  } catch {
    image = null
  }
  return {
    url: url.href,
    title: title.slice(0, 200),
    description: (meta.get('og:description') || meta.get('description') || '').slice(0, 300),
    image,
    site: (meta.get('og:site_name') || url.hostname).slice(0, 80),
  }
}

export interface PublicFetcherOptions {
  /** The resolver of names. The system resolver without it. */
  resolve?: Resolve
}

/** A fetcher that connects only to public addresses, and reads only HTML of a limited size. */
export function publicFetcher(options: PublicFetcherOptions = {}): PageFetcher {
  const lookup: LookupFunction = (host, lookupOptions, callback) => {
    publicAddresses(host, options.resolve).then(
      addresses => {
        const list = addresses.map(address => ({ address, family: isIP(address) }))
        const first = list[0]
        if (lookupOptions.all) callback(null, list)
        else if (first) callback(null, first.address, first.family)
      },
      (error: unknown) => callback(error as NodeJS.ErrnoException, '', 0),
    )
  }
  const get = (url: URL, signal: AbortSignal) =>
    new Promise<IncomingMessage>((resolve, reject) => {
      const send = url.protocol === 'https:' ? httpsRequest : httpRequest
      const request = send(
        url,
        {
          lookup,
          signal,
          agent: false,
          headers: { accept: 'text/html', 'user-agent': 'InlayLinkPreview/1.0' },
        },
        resolve,
      )
      request.on('error', reject)
      request.end()
    })
  return async (start, signal) => {
    let url = start
    for (let hop = 0; ; hop++) {
      const response = await get(url, signal)
      const status = response.statusCode ?? 0
      const location = response.headers.location
      if (status >= 300 && status < 400 && location) {
        response.destroy()
        if (hop >= MOST_REDIRECTS) throw new Error('The page has too many redirects.')
        url = publicWebAddress(new URL(location, url).href)
        continue
      }
      if (status < 200 || status >= 300 || !/html/iu.test(response.headers['content-type'] ?? '')) {
        response.destroy()
        throw new Error('The address gives no page.')
      }
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of response) {
        chunks.push(chunk as Buffer)
        size += (chunk as Buffer).length
        // The head of a page is at its start: the rest is not necessary.
        if (size >= MOST_BYTES) break
      }
      response.destroy()
      return Buffer.concat(chunks).toString('utf8')
    }
  }
}

/** The preview of the page at `address`, or null when the page gives none. */
export async function unfurl(
  address: string,
  fetcher: PageFetcher,
  signal: AbortSignal,
): Promise<LinkPreview | null> {
  const url = publicWebAddress(address)
  return readPreview(await fetcher(url, signal), url)
}
