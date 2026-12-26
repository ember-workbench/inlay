// The arithmetic of the background: the size of the blur, the part of an image that shows, and the
// alpha of the person from the mask.

/** The level of the blur that the user chooses. */
export type BlurLevel = 'light' | 'strong'

/** The radius of the blur in pixels, for a picture `height` pixels high. One pixel or more. */
export function blurRadius(level: BlurLevel, height: number): number {
  return Math.max(1, Math.round(height * (level === 'strong' ? 0.03 : 0.01)))
}

/**
 * The part of an image that fills a picture of `width` by `height` with no change of its shape: the
 * middle of the image, as the left, the top, the width and the height of the part.
 */
export function coverPart(
  imageWidth: number,
  imageHeight: number,
  width: number,
  height: number,
): [left: number, top: number, width: number, height: number] {
  const scale = Math.min(imageWidth / width, imageHeight / height)
  const [w, h] = [width * scale, height * scale]
  return [(imageWidth - w) / 2, (imageHeight - h) / 2, w, h]
}

// Confidence below EDGE_LOW is the background, above EDGE_HIGH is the person.
const EDGE_LOW = 0.3
const EDGE_HIGH = 0.7

/**
 * Writes the confidence that each pixel is the person (0 to 1) as the alpha of `pixels`
 * (RGBA, four bytes for each pixel). A smooth step between two limits gives a soft edge.
 */
export function personAlpha(confidence: Float32Array, pixels: Uint8ClampedArray): void {
  if (pixels.length !== confidence.length * 4) {
    throw new Error(`The size of the pixels (${pixels.length}) is not 4 × the mask.`)
  }
  for (let i = 0; i < confidence.length; i++) {
    const t = Math.min(1, Math.max(0, ((confidence[i] ?? 0) - EDGE_LOW) / (EDGE_HIGH - EDGE_LOW)))
    pixels[i * 4 + 3] = t * t * (3 - 2 * t) * 255
  }
}
