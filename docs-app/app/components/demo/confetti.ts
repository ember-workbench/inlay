// The confetti of the party reaction, over the full window.
const COLOURS = ['#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#c084fc', '#f97316']
const PIECES = 90
/** The count of points of a path. The points are at equal times, so the animation is linear. */
const STEPS = 24
const between = (from: number, to: number) => from + Math.random() * (to - from)

/**
 * Throws confetti over the full window. Each piece starts at the lower edge with its own speed
 * up and to the side. A constant gravity then pulls it down, so each path is a parabola.
 */
export function throwConfetti(): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { innerWidth: width, innerHeight: height } = window
  const layer = document.body.appendChild(document.createElement('div'))
  layer.className = 'meet-confetti-layer'
  layer.setAttribute('aria-hidden', 'true')
  // The gravity is in window heights, so the throw looks the same in each window size.
  const gravity = 2 * height
  let longest = 0
  for (let index = 0; index < PIECES; index++) {
    const piece = layer.appendChild(document.createElement('i'))
    piece.className = 'meet-confetti'
    piece.dataset['testMeetConfetti'] = ''
    piece.style.background = COLOURS[index % COLOURS.length] ?? ''
    const x = between(0, width)
    const side = between(-0.2, 0.2) * width
    // The top of the path is between 35% and 100% of the height of the window.
    const up = Math.sqrt(2 * gravity * between(0.35, 1) * height)
    const spin = between(-720, 720)
    // The time until the piece is below the window again, with its own height.
    const time = (2 * up) / gravity + 0.1
    longest = Math.max(longest, time)
    const path = Array.from({ length: STEPS + 1 }, (_, step) => {
      const t = (time * step) / STEPS
      const y = height - up * t + (gravity * t * t) / 2
      return { transform: `translate(${x + side * t}px, ${y}px) rotate(${spin * t}deg)` }
    })
    piece.animate(path, { duration: time * 1000, easing: 'linear', fill: 'forwards' })
  }
  setTimeout(() => layer.remove(), longest * 1000)
}
