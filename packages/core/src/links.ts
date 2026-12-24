// The links of a chat message, and the preview of a link. No dependency: plain text in, parts out.

/** A part of a text: plain text, or a link with its address. */
export interface TextPart {
  text: string
  /** The address of the link, always http or https. Not there for plain text. */
  url?: string
}

/** What a page says about itself: the card that shows below a message with a link. */
export interface LinkPreview {
  url: string
  title: string
  description: string
  /** An https address of a picture, or null. */
  image: string | null
  site: string
}

const LINK = /(?:https?:\/\/|www\.)[^\s<>"']+/giu
const END = /[.,;:!?'"]$/u

/** The address without the punctuation of the sentence at its end. */
function trimEnd(found: string): string {
  let link = found
  for (;;) {
    if (END.test(link)) link = link.slice(0, -1)
    // A closing bracket is a part of the address only when the address opens it.
    else if (link.endsWith(')') && !link.includes('(')) link = link.slice(0, -1)
    else if (link.endsWith(']') && !link.includes('[')) link = link.slice(0, -1)
    else return link
  }
}

/** The http or https address of `link`, or undefined. */
function addressOf(link: string): string | undefined {
  let url: URL
  try {
    url = new URL(/^www\./iu.test(link) ? `https://${link}` : link)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  return url.hostname.includes('.') || url.hostname === 'localhost' ? url.href : undefined
}

/** The parts of `text`: each web address is a link, all the rest is plain text. */
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = []
  let at = 0
  const plain = (end: number) => {
    if (end <= at) return
    const last = parts.at(-1)
    // Text after a refused address joins the text before it.
    if (last && last.url === undefined) last.text += text.slice(at, end)
    else parts.push({ text: text.slice(at, end) })
  }
  for (const match of text.matchAll(LINK)) {
    const link = trimEnd(match[0])
    const url = addressOf(link)
    if (url === undefined) continue
    plain(match.index)
    parts.push({ text: link, url })
    at = match.index + link.length
  }
  plain(text.length)
  return parts
}

/** The address of the first link of `text`, or undefined. */
export function firstLink(text: string): string | undefined {
  return linkParts(text).find(part => part.url !== undefined)?.url
}

const cut = (value: unknown, most: number): string =>
  typeof value === 'string' ? value.trim().slice(0, most) : ''

const webAddress = (value: unknown, https: boolean): URL | null => {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || (!https && url.protocol === 'http:') ? url : null
  } catch {
    return null
  }
}

/**
 * The preview in `value`, or null. Use it on each preview that comes from a server: the page
 * shows only an http or https link, an https picture and plain text of a limited length.
 */
export function parseLinkPreview(value: unknown): LinkPreview | null {
  if (typeof value !== 'object' || value === null) return null
  const raw = value as Record<string, unknown>
  const url = webAddress(raw['url'], false)
  const title = cut(raw['title'], 200)
  if (!url || title === '') return null
  return {
    url: url.href,
    title,
    description: cut(raw['description'], 300),
    image: webAddress(raw['image'], true)?.href ?? null,
    site: cut(raw['site'], 80) || url.hostname,
  }
}
