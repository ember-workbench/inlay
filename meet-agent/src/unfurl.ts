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
  if (!isPlainWeb(url) || !publicHost(url.hostname.replace(/^\[|\]$/gu, ''))) throw refuse()
  return url
}

/** True for http or https on the default port, with no user and no password. */
const isPlainWeb = ({ protocol, username, password, port }: URL): boolean =>
  (protocol === 'http:' || protocol === 'https:') && username + password + port === ''

/** True for a public IP address, and for a name that can be public. */
function publicHost(host: string): boolean {
  // The connection asks no resolver for an IP address, so the check of it is here.
  if (isIP(host) !== 0) return !privateAddress(host)
  return host.includes('.') && !host.endsWith('.localhost')
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

/** The character of a number such as `#65` or `#x41`. Empty for a number with no character. */
function character(name: string): string {
  const hex = name[1]?.toLowerCase() === 'x'
  const code = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10)
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
}

/** Plain text of one line from the text of an attribute or of a title. */
function plain(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/giu, (whole, name: string) =>
      name.startsWith('#') ? character(name) : (ENTITIES[name.toLowerCase()] ?? whole),
    )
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

/** The attributes of a tag. The last one of a name stays. */
function attributesOf(tag: string): Map<string, string> {
  const attributes = new Map<string, string>()
  for (const [, name = '', ...values] of tag.matchAll(ATTRIBUTE))
    attributes.set(name.toLowerCase(), values.find(value => value !== undefined) ?? '')
  return attributes
}

/** The `<meta>` tags of `head`, by name. The first one of a name stays. */
function metaOf(head: string): Map<string, string> {
  const meta = new Map<string, string>()
  for (const { at, end } of tags(head, /<meta\s/giu)) {
    const attributes = attributesOf(head.slice(at, end))
    const name = (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase()
    const content = attributes.get('content')
    if (name !== '' && content !== undefined && !meta.has(name)) meta.set(name, plain(content))
  }
  return meta
}

/** The address of a picture, or null when it is not an https address. */
function pictureOf(address: string | undefined, url: URL): string | null {
  if (!address || !URL.canParse(address, url)) return null
  const picture = new URL(address, url)
  return picture.protocol === 'https:' ? picture.href.slice(0, 2000) : null
}

/** The preview that the head of `html` gives for the page at `url`, or null with no title. */
export function readPreview(html: string, url: URL): LinkPreview | null {
  const head = html.slice(0, MOST_BYTES).split(/<\/head\s*>|<body[\s>]/iu)[0] ?? ''
  const meta = metaOf(head)
  const title = meta.get('og:title') || plain(titleText(head))
  if (title === '') return null
  return {
    url: url.href,
    title: title.slice(0, 200),
    description: (meta.get('og:description') || meta.get('description') || '').slice(0, 300),
    image: pictureOf(meta.get('og:image'), url),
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
      const location = redirectOf(response)
      if (location === undefined) return pageText(response)
      response.destroy()
      if (hop >= MOST_REDIRECTS) throw new Error('The page has too many redirects.')
      url = publicWebAddress(new URL(location, url).href)
    }
  }
}

/** The address of a redirect, or undefined for an answer that is not one. */
function redirectOf({ statusCode = 0, headers }: IncomingMessage): string | undefined {
  return statusCode >= 300 && statusCode < 400 ? headers.location || undefined : undefined
}

const isPage = ({ statusCode = 0, headers }: IncomingMessage): boolean =>
  statusCode >= 200 && statusCode < 300 && /html/iu.test(headers['content-type'] ?? '')

/** The start of a page as text. Throws for an answer that is not a page. */
async function pageText(response: IncomingMessage): Promise<string> {
  if (!isPage(response)) {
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

/** The preview of the page at `address`, or null when the page gives none. */
export async function unfurl(
  address: string,
  fetcher: PageFetcher,
  signal: AbortSignal,
): Promise<LinkPreview | null> {
  const url = publicWebAddress(address)
  return readPreview(await fetcher(url, signal), url)
}
