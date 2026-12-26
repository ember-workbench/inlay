// The text on the colour of a person. A colour of a person can be light or dark, and a peer gives
// it, so the page computes the ink.

/** Dark or white: the ink that a person can read on `color` (`#rrggbb`). */
export function inkOn(color: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0b1215' : '#ffffff'
}
