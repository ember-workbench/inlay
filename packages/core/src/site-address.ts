// The address of a public site: the guard of the site reader of the setup agent.

const PRIVATE_SUFFIX = /(?:(?:^|\.)(?:localhost|local|internal|lan|home|corp|intranet)|\.)$/i
/** The dot of the root: `example.com.` is the same name as `example.com`. */
const ROOT_DOT = /\.$/
const IP_LITERAL = /^(?:\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:.]+\])$/i

/** The address in `raw`, https when it has no scheme, or undefined. */
function siteUrl(raw: string): URL | undefined {
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`)
  } catch {
    return undefined
  }
}

const WEB_PROTOCOLS = ['http:', 'https:']
/** The port of the scheme is empty. */
const WEB_PORTS = ['', '80', '443']

/** True for a name with a dot that is not private, and that is not an IP address. */
function isPublicName(hostname: string): boolean {
  const host = hostname.replace(ROOT_DOT, '')
  return host.includes('.') && !IP_LITERAL.test(host) && !PRIVATE_SUFFIX.test(host)
}

/**
 * The address of a public site, or undefined. A host with no dot, a private suffix, an IP
 * literal, credentials or a port other than 80 and 443 is refused. The server also checks the
 * addresses that the name resolves to.
 */
export function publicSiteAddress(value: string): URL | undefined {
  const url = siteUrl(value.trim())
  if (!url || !WEB_PROTOCOLS.includes(url.protocol) || !WEB_PORTS.includes(url.port))
    return undefined
  if (url.username !== '' || url.password !== '') return undefined
  return isPublicName(url.hostname) ? url : undefined
}
