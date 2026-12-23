import { describe, expect, it } from 'vitest'
import { blurRadius, personAlpha } from '../src/blur.ts'

describe('blurRadius', () => {
  it('is larger for the strong blur, and grows with the height of the picture', () => {
    expect(blurRadius('light', 720)).toBe(7)
    expect(blurRadius('strong', 720)).toBe(22)
    expect(blurRadius('strong', 360)).toBe(11)
  })

  it('is one pixel or more for a small picture', () => {
    expect(blurRadius('light', 40)).toBe(1)
  })
})

describe('personAlpha', () => {
  it('writes the confidence of the person as the alpha of each pixel, with a soft edge', () => {
    const pixels = new Uint8ClampedArray(4 * 4)
    personAlpha(new Float32Array([0, 0.3, 0.5, 1]), pixels)
    // Low confidence is the background, high confidence is the person, between is the edge.
    expect([pixels[3], pixels[7], pixels[11], pixels[15]]).toEqual([0, 0, 128, 255])
  })

  it('throws when the pixels are not four bytes for each value of the mask', () => {
    expect(() => personAlpha(new Float32Array(2), new Uint8ClampedArray(4))).toThrow(/size/)
  })
})
