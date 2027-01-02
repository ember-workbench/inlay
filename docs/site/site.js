// The page is dark, so each live demo in its frame (the guide, on the same origin) is dark too:
// `data-scheme` on the root of the frame sets the scheme of the guide
// (docs-app/app/color-scheme.ts), before the choice that a person saved in the meet page.
function darken(demo) {
  const dark = () => {
    try {
      demo.contentDocument?.documentElement.setAttribute('data-scheme', 'dark')
    } catch {
      // The frame is of another origin: it keeps its own scheme.
    }
  }
  dark()
  demo.addEventListener('load', dark)
}
document.querySelectorAll('[data-site-demo], [data-site-demos]').forEach(darken)

// The demos: a link of the picker loads its demo in the frame, with no script. The script marks
// the link of the demo in the frame and shows the note of that demo.
const picker = document.querySelector('.demo-picker')
picker?.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('a[data-demo]') : null
  if (!link) return
  for (const other of picker.querySelectorAll('a[data-demo]')) {
    if (other === link) other.setAttribute('aria-current', 'true')
    else other.removeAttribute('aria-current')
  }
  for (const note of document.querySelectorAll('[data-demo-note]')) {
    note.hidden = note.dataset.demoNote !== link.dataset.demo
  }
})

// Each frame of a demo with `data-site-fit` (the frame of the demos, the frame of the versions
// demo, and the frame of an office app) gets the height of its demo, so the page has one scroll
// bar. The frames are of the same origin (the guide).
function fit(frame) {
  let observer
  frame.addEventListener('load', () => {
    observer?.disconnect()
    try {
      const body = frame.contentDocument?.body
      if (!body || typeof ResizeObserver !== 'function') return
      observer = new ResizeObserver(() => {
        if (body.scrollHeight > 0) frame.style.height = `${body.scrollHeight}px`
      })
      observer.observe(body)
    } catch {
      // The frame is of another origin: it keeps the height of the style sheet.
    }
  })
}
document.querySelectorAll('[data-site-demos], [data-site-fit]').forEach(fit)

// The office suite: a click on the picture of an app puts its live demo in the place of the
// picture. The five demos do not load with the page. With no script, or in a new tab, the link
// opens the demo page of the guide.
document.querySelector('.office')?.addEventListener('click', event => {
  const link = event.target instanceof Element ? event.target.closest('a[data-live]') : null
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const box = document.createElement('div')
  box.className = 'demos-frame'
  const frame = document.createElement('iframe')
  frame.title = `The live demo: ${link.dataset.live}`
  frame.src = `guide/#demo=${link.dataset.live}`
  darken(frame)
  fit(frame)
  box.append(frame)
  link.replaceWith(box)
  frame.focus()
})
