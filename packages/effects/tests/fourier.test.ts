import { describe, expect, it } from 'vitest'
import { Fourier } from '../src/fourier.ts'

const near = (values: Float32Array, wanted: number[]) =>
  wanted.forEach((value, i) => expect(values[i], `value ${i}`).toBeCloseTo(value, 4))

describe('Fourier', () => {
  it('finds the frequency of a wave', () => {
    const real = Float32Array.from({ length: 8 }, (_, i) => Math.cos((2 * Math.PI * i) / 8))
    const imaginary = new Float32Array(8)
    new Fourier(8).forward(real, imaginary)
    near(real, [0, 4, 0, 0, 0, 0, 0, 4])
    near(imaginary, [0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('gives the values back after the inverse', () => {
    const values = [1, -2, 3.5, 0, 0.25, 7, -1, 2, 4, 4, -6, 1, 0, 0, 2, 9]
    const reversed = [...values].reverse()
    const real = Float32Array.from(values)
    const imaginary = Float32Array.from(reversed)
    const fourier = new Fourier(16)
    fourier.forward(real, imaginary)
    fourier.inverse(real, imaginary)
    near(real, values)
    near(imaginary, reversed)
  })

  it('refuses a size that is not a power of two', () => {
    expect(() => new Fourier(12)).toThrow('12 is not a power of two.')
    expect(() => new Fourier(1)).toThrow()
  })
})
