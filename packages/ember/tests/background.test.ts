import { describe, expect, it } from 'vitest'
import { backgroundOf, isImageChoice, knownChoice } from '../src/background.ts'

const OFFICE = { id: 'office', label: 'Office', url: '/office.jpg' }

describe('the background choices', () => {
  it('takes the levels of the blur, and the images that the host has', () => {
    expect(knownChoice('light', undefined)).toBe('light')
    expect(knownChoice('strong', [])).toBe('strong')
    expect(knownChoice('image:office', [OFFICE])).toBe('image:office')
  })

  it('takes nothing for off and for a value that is not a choice', () => {
    for (const value of ['off', '', 'huge', undefined, 3, { image: 'x' }])
      expect(knownChoice(value, [OFFICE])).toBeUndefined()
  })

  it('takes the strong blur for an image that is gone, so the room never shows', () => {
    expect(knownChoice('image:beach', [OFFICE])).toBe('strong')
    expect(knownChoice('image:office', undefined)).toBe('strong')
  })

  it('gives the engine the level, or the address of the image', () => {
    expect(backgroundOf('light', [OFFICE])).toBe('light')
    expect(backgroundOf('image:office', [OFFICE])).toEqual({ image: '/office.jpg' })
    expect(backgroundOf('image:beach', [OFFICE])).toBe('strong')
  })

  it('knows an image choice', () => {
    expect(isImageChoice('image:office')).toBe(true)
    expect(isImageChoice('strong')).toBe(false)
    expect(isImageChoice(undefined)).toBe(false)
  })
})
