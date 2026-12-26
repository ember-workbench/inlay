// Answers for the map service: a style with a clear background and the credit of the data. So a map
// of a test has the same look on each machine, and no test asks the real service.
import type { BrowserContext } from '@playwright/test'

export const CREDIT = '© OpenStreetMap contributors'

const STYLE = {
  version: 8,
  sources: {
    streets: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution: CREDIT,
    },
  },
  layers: [{ id: 'streets', type: 'line', source: 'streets' }],
}

/** Gives the list of the styles that the pages of the context ask for. */
export async function answerForMapService(context: BrowserContext): Promise<string[]> {
  const asked: string[] = []
  await context.route('https://tiles.openfreemap.org/styles/*', route => {
    asked.push(new URL(route.request().url()).pathname)
    return route.fulfill({ json: STYLE, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}
