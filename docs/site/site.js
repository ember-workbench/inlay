// The light and dark toggle puts `.dark` on <html> and keeps the choice under the key of the
// Joinery colour scheme, so the guide shows the same choice. It also gives the scheme to the live
// demo in its frame (the guide, on the same origin): `data-scheme` on the root of the frame sets
// the scheme of the guide (docs-app/app/color-scheme.ts).
const SCHEME_KEY = 'joinery-color-scheme'
const root = document.documentElement
const demos = [...document.querySelectorAll('[data-site-demo], [data-site-demos]')]

function showDemoScheme(dark) {
  for (const demo of demos) {
    try {
      demo.contentDocument?.documentElement.setAttribute('data-scheme', dark ? 'dark' : 'light')
    } catch {
      // The frame is of another origin: it keeps the scheme of the system.
    }
  }
}

function showScheme(dark) {
  root.classList.toggle('dark', dark)
  for (const toggle of document.querySelectorAll('[data-site-scheme-toggle]')) {
    toggle.setAttribute('aria-pressed', String(dark))
  }
  showDemoScheme(dark)
}

showScheme(root.classList.contains('dark'))
for (const demo of demos) {
  demo.addEventListener('load', () => showDemoScheme(root.classList.contains('dark')))
}

for (const toggle of document.querySelectorAll('[data-site-scheme-toggle]')) {
  toggle.addEventListener('click', () => {
    const dark = !root.classList.contains('dark')
    try {
      localStorage.setItem(SCHEME_KEY, dark ? 'dark' : 'light')
    } catch {
      // Storage is off: the choice lasts until the page closes.
    }
    showScheme(dark)
  })
}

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

// Each frame of a demo with `data-site-fit` (the frame of the demos, and the frame of the
// versions demo) gets the height of its demo, so the page has one scroll bar. The frames are of
// the same origin (the guide).
for (const frame of document.querySelectorAll('[data-site-demos], [data-site-fit]')) {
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
