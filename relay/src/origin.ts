// The pages that can use the demo relay (ADR 0003): the two sites of the Workbench, the meet
// page, and a local dev server on any port.
const SITES = new Set([
  'https://joegaudet.com',
  'https://ember-workbench.dev',
  'https://meet.inlay.ember-workbench.dev',
])
const LOCAL = /^http:\/\/localhost(?::\d{1,5})?$/

/** True when a request with the `Origin` header `origin` can use the relay. */
export function allowedOrigin(origin: string | undefined): origin is string {
  if (!origin) return false
  return SITES.has(origin) || LOCAL.test(origin)
}
