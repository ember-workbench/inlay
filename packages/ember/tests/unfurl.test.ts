import { describe, expect, it } from 'vitest'
import { remoteUnfurl } from '../src/unfurl.ts'

const PREVIEW = {
  url: 'https://ember-workbench.dev/jig/',
  title: 'Jig',
  description: 'Stories for Ember components.',
  image: null,
  site: 'Ember Workbench',
}

describe('remoteUnfurl', () => {
  it('asks the server for the preview of the address', async () => {
    const asked: string[] = []
    const fetcher = ((address: string) => {
      asked.push(address)
      return Promise.resolve(Response.json(PREVIEW))
    }) as typeof fetch
    const unfurl = remoteUnfurl('https://agent.example/', fetcher)
    expect(await unfurl('https://ember-workbench.dev/jig/?a=1&b=2')).toEqual(PREVIEW)
    expect(asked).toEqual([
      'https://agent.example/unfurl?url=https%3A%2F%2Fember-workbench.dev%2Fjig%2F%3Fa%3D1%26b%3D2',
    ])
  })

  it('gives null for a page with no preview, and for a reply that is not a preview', async () => {
    const none = (() => Promise.resolve(new Response('{}', { status: 404 }))) as typeof fetch
    expect(await remoteUnfurl('https://agent.example', none)('https://a.dev/')).toBeNull()
    const bad = (() => Promise.resolve(Response.json({ title: 'No address' }))) as typeof fetch
    expect(await remoteUnfurl('https://agent.example', bad)('https://a.dev/')).toBeNull()
  })
})
