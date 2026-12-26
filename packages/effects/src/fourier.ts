// The Fourier transform of the keyboard filter: a radix-2 transform in place, with no allocation
// after its start, because it runs on the audio thread.

/** A transform of `size` complex values. `size` is a power of two. */
export class Fourier {
  readonly #cos: Float32Array
  readonly #sin: Float32Array
  readonly #order: Uint16Array

  constructor(readonly size: number) {
    const bits = Math.log2(size)
    if (!Number.isInteger(bits) || bits < 1) throw new Error(`${size} is not a power of two.`)
    this.#cos = Float32Array.from({ length: size / 2 }, (_, i) =>
      Math.cos((2 * Math.PI * i) / size),
    )
    this.#sin = Float32Array.from({ length: size / 2 }, (_, i) =>
      Math.sin((2 * Math.PI * i) / size),
    )
    this.#order = new Uint16Array(size)
    for (let i = 1; i < size; i++) {
      this.#order[i] = (this.#order[i >> 1]! >> 1) | (i & 1 ? size / 2 : 0)
    }
  }

  /** Transforms `real` and `imaginary` in place. */
  forward(real: Float32Array, imaginary: Float32Array): void {
    this.#sort(real)
    this.#sort(imaginary)
    for (let half = 1; half < this.size; half *= 2) this.#join(real, imaginary, half)
  }

  /** The inverse of `forward`. */
  inverse(real: Float32Array, imaginary: Float32Array): void {
    // The inverse is the transform with the two parts in each other's place.
    this.forward(imaginary, real)
    for (let i = 0; i < this.size; i++) {
      real[i] = real[i]! / this.size
      imaginary[i] = imaginary[i]! / this.size
    }
  }

  #sort(values: Float32Array): void {
    for (let i = 0; i < this.size; i++) {
      const j = this.#order[i]!
      if (j <= i) continue
      const value = values[i]!
      values[i] = values[j]!
      values[j] = value
    }
  }

  /** Joins each two transforms of `half` values into one of twice the size. */
  #join(real: Float32Array, imaginary: Float32Array, half: number): void {
    const step = this.size / (2 * half)
    for (let start = 0; start < this.size; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const cos = this.#cos[k * step]!
        const sin = this.#sin[k * step]!
        const a = start + k
        const b = a + half
        const re = real[b]! * cos + imaginary[b]! * sin
        const im = imaginary[b]! * cos - real[b]! * sin
        real[b] = real[a]! - re
        imaginary[b] = imaginary[a]! - im
        real[a] = real[a]! + re
        imaginary[a] = imaginary[a]! + im
      }
    }
  }
}
