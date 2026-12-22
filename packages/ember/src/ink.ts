/** Dark or white text, the one that a person can read on `color` (a hex color). */
export function inkOn(color: string): string {
  const hex = color.length < 7 ? color.replace(/[0-9a-f]/gi, '$&$&') : color
  const [r, g, b] = [1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16))
  return 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0) > 150 ? '#0b1215' : '#ffffff'
}
