// The streets behind the features, from OpenFreeMap: free, with no key, and with no promise that it
// stays (https://openfreemap.org/tos/). The data is of OpenStreetMap, and MapLibre shows its credit.
// When a style does not load, <Inlay::MapFollow> says so, and the features stay on the plain land.

type Scheme = 'light' | 'dark'

const STYLES: Record<Scheme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
}

/** Gives the style of a map in one colour scheme, or `undefined` for the plain land. */
export type MapService = (scheme: Scheme) => string | undefined

let service: MapService = scheme => STYLES[scheme]

/** The map service of the demos and of the meet page. */
export const streets: MapService = scheme => service(scheme)

/** Takes the place of the service, for example in a test, which must not ask a service. */
export function setMapService(next: MapService): void {
  service = next
}
