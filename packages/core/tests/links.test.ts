import { describe, expect, it } from 'vitest'
import { firstLink, linkParts, parseLinkPreview } from '../src/links'

describe('linkParts', () => {
  it('gives one text part for a message with no link', () => {
    expect(linkParts('See you at 10.')).toEqual([{ text: 'See you at 10.' }])
  })

  it('finds a link between text', () => {
    expect(linkParts('Read https://ember-workbench.dev/jig/ before the call')).toEqual([
      { text: 'Read ' },
      { text: 'https://ember-workbench.dev/jig/', url: 'https://ember-workbench.dev/jig/' },
      { text: ' before the call' },
    ])
  })

  it('keeps the punctuation at the end of a sentence out of the link', () => {
    expect(linkParts('It is at https://a.dev/x.')).toEqual([
      { text: 'It is at ' },
      { text: 'https://a.dev/x', url: 'https://a.dev/x' },
      { text: '.' },
    ])
    expect(linkParts('(see https://a.dev/x)')[1]).toEqual({
      text: 'https://a.dev/x',
      url: 'https://a.dev/x',
    })
    expect(linkParts('https://en.wikipedia.org/wiki/Jig_(tool)')[0]?.url).toBe(
      'https://en.wikipedia.org/wiki/Jig_(tool)',
    )
  })

  it('makes an https link of an address that starts with www.', () => {
    expect(linkParts('www.example.com/a')).toEqual([
      { text: 'www.example.com/a', url: 'https://www.example.com/a' },
    ])
  })

  it('makes no link of other schemes, and keeps markup as text', () => {
    expect(linkParts('javascript:alert(1) <b>x</b>')).toEqual([
      { text: 'javascript:alert(1) <b>x</b>' },
    ])
    expect(linkParts('https://')).toEqual([{ text: 'https://' }])
  })

  it('finds each link of a message', () => {
    const parts = linkParts('https://a.dev and http://b.dev/c?d=1#e')
    expect(parts.map(part => part.url)).toEqual([
      'https://a.dev/',
      undefined,
      'http://b.dev/c?d=1#e',
    ])
  })
})

describe('firstLink', () => {
  it('gives the first link, or undefined', () => {
    expect(firstLink('a https://a.dev/1 b https://a.dev/2')).toBe('https://a.dev/1')
    expect(firstLink('no link')).toBeUndefined()
  })
})

describe('parseLinkPreview', () => {
  const PREVIEW = {
    url: 'https://ember-workbench.dev/jig/',
    title: 'Jig',
    description: 'Stories for Ember components.',
    image: 'https://ember-workbench.dev/jig/social-card.png',
    site: 'Ember Workbench',
  }

  it('accepts a preview', () => {
    expect(parseLinkPreview(PREVIEW)).toEqual(PREVIEW)
  })

  it('refuses a value with no title, or with an address that is not http or https', () => {
    expect(parseLinkPreview(null)).toBeNull()
    expect(parseLinkPreview({ ...PREVIEW, title: '  ' })).toBeNull()
    expect(parseLinkPreview({ ...PREVIEW, url: 'javascript:alert(1)' })).toBeNull()
  })

  it('drops a picture that is not https, and cuts long texts', () => {
    expect(parseLinkPreview({ ...PREVIEW, image: 'http://a.dev/x.png' })?.image).toBeNull()
    expect(parseLinkPreview({ ...PREVIEW, image: 'data:image/png;base64,AA' })?.image).toBeNull()
    expect(parseLinkPreview({ ...PREVIEW, title: 'x'.repeat(500) })?.title).toHaveLength(200)
    expect(parseLinkPreview({ ...PREVIEW, description: 7, site: undefined })).toMatchObject({
      description: '',
      site: 'ember-workbench.dev',
    })
  })
})
