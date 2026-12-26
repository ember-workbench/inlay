// The display mode (the colour scheme). The guide is always dark, as each Workbench guide is. The meet
// page is a product, so it follows the choice of the person. Joinery is the one source: its tokens are
// dark under the `dark` class on <html>. The `light` class tells workbench-guide.css to leave the
// light colours. The order of the sources:
//
// 1. `data-scheme="light"` or `"dark"` on <html>. The landing page sets it on the root of the frame
//    of its live demo (docs/site/site.js), and the tests set it (tests/helpers).
// 2. `data-guide` on <html>, on each route but the meet page (routes/application.ts): dark.
// 3. The choice that the reader saved in the Joinery colour scheme (`joinery-color-scheme`).
// 4. The setting of the operating system.
//
// shortcut: this does what `ColorScheme` of `@ember-joinery/primitives/color-scheme` does, with the
// same class, the same `color-scheme` and the same storage key. The guide does not depend on that
// package, and its package.json is a shared file. When it depends on it, use that service here.

/** The scheme in effect. */
export type Scheme = 'light' | 'dark'

/** The attribute of <html> that sets the scheme, before the saved choice and the system. */
export const SCHEME_ATTRIBUTE = 'data-scheme'

/** The attribute of <html> on a page of the guide: the page is dark. */
export const GUIDE_ATTRIBUTE = 'data-guide'

/** The `localStorage` key of the Joinery colour scheme: `system`, `light` or `dark`. */
export const SCHEME_STORAGE_KEY = 'joinery-color-scheme'

/** The class of Joinery (and shadcn) for the dark tokens. */
const DARK_CLASS = 'dark'

/** The class that keeps the light colours of the guide (styles/workbench-guide.css). */
const LIGHT_CLASS = 'light'

const DARK_QUERY = '(prefers-color-scheme: dark)'

export interface FollowOptions {
  /** The element that gets the class and `color-scheme`. Default <html>. */
  root?: HTMLElement
  /** The media query of the dark scheme. Default `matchMedia('(prefers-color-scheme: dark)')`. */
  media?: Pick<MediaQueryList, 'matches'> & EventTarget
  /** Where the saved choice is. Default `localStorage`. */
  storage?: Pick<Storage, 'getItem'>
}

const isScheme = (value: unknown): value is Scheme => value === 'light' || value === 'dark'

function savedChoice(storage: Pick<Storage, 'getItem'> | undefined): Scheme | undefined {
  try {
    const saved = storage?.getItem(SCHEME_STORAGE_KEY)
    return isScheme(saved) ? saved : undefined
  } catch {
    return undefined // Storage can be off (a private window, a sandboxed frame).
  }
}

function defaultStorage(): Pick<Storage, 'getItem'> | undefined {
  try {
    return localStorage
  } catch {
    return undefined
  }
}

/** The scheme that the sources give now. */
export function schemeOf(
  root: HTMLElement,
  media: Pick<MediaQueryList, 'matches'>,
  storage?: Pick<Storage, 'getItem'>,
): Scheme {
  const forced = root.getAttribute(SCHEME_ATTRIBUTE)
  if (isScheme(forced)) return forced
  if (root.hasAttribute(GUIDE_ATTRIBUTE)) return 'dark'
  return savedChoice(storage) ?? (media.matches ? 'dark' : 'light')
}

/**
 * Saves the choice of the reader, as the Joinery colour scheme saves it, and tells this tab. The
 * browser tells only the other tabs about a storage change, so `followScheme` gets an event here.
 */
export function saveScheme(scheme: Scheme, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? localStorage).setItem(SCHEME_STORAGE_KEY, scheme)
  } catch {
    return // Storage can be off (a private window, a sandboxed frame).
  }
  window.dispatchEvent(new StorageEvent('storage', { key: SCHEME_STORAGE_KEY }))
}

/**
 * Applies the scheme to the root, and applies it again when a source changes: `data-scheme`, `data-guide`, the
 * saved choice (from another tab or the landing page) or the system. Returns a function that
 * stops and puts the class and `color-scheme` of the root back.
 */
export function followScheme(options: FollowOptions = {}): () => void {
  const root = options.root ?? document.documentElement
  const media = options.media ?? matchMedia(DARK_QUERY)
  const storage = options.storage ?? defaultStorage()
  const original = {
    dark: root.classList.contains(DARK_CLASS),
    light: root.classList.contains(LIGHT_CLASS),
    colorScheme: root.style.colorScheme,
  }

  const apply = () => {
    const scheme = schemeOf(root, media, storage)
    root.classList.toggle(DARK_CLASS, scheme === 'dark')
    root.classList.toggle(LIGHT_CLASS, scheme === 'light')
    root.style.colorScheme = scheme
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SCHEME_STORAGE_KEY) apply()
  }

  apply()
  media.addEventListener('change', apply)
  window.addEventListener('storage', onStorage)
  const observer = new MutationObserver(apply)
  observer.observe(root, { attributes: true, attributeFilter: [SCHEME_ATTRIBUTE, GUIDE_ATTRIBUTE] })

  return () => {
    media.removeEventListener('change', apply)
    window.removeEventListener('storage', onStorage)
    observer.disconnect()
    root.classList.toggle(DARK_CLASS, original.dark)
    root.classList.toggle(LIGHT_CLASS, original.light)
    root.style.colorScheme = original.colorScheme
  }
}
