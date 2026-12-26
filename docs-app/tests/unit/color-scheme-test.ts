import { module, test } from 'qunit'
import {
  followScheme,
  GUIDE_ATTRIBUTE,
  saveScheme,
  SCHEME_ATTRIBUTE,
  SCHEME_STORAGE_KEY,
} from 'docs-app/color-scheme'

/** A media query of the dark scheme that the test can change. */
class FakeMedia extends EventTarget {
  constructor(public matches: boolean) {
    super()
  }
  set(matches: boolean) {
    this.matches = matches
    this.dispatchEvent(new Event('change'))
  }
}

/** A storage that the test can fill. */
function storage(saved: string | null): Pick<Storage, 'getItem'> {
  return { getItem: key => (key === SCHEME_STORAGE_KEY ? saved : null) }
}

/** The class and the `color-scheme` of `root`. */
const stateOf = (root: HTMLElement) => ({
  dark: root.classList.contains('dark'),
  colorScheme: root.style.colorScheme,
})

/** Lets the mutation observer run. */
const tick = () => new Promise(resolve => setTimeout(resolve, 0))

module('Unit | color scheme', function () {
  test('it follows the system when the reader made no choice', function (assert) {
    const root = document.createElement('html')
    const media = new FakeMedia(true)
    const stop = followScheme({ root, media, storage: storage(null) })
    assert.deepEqual(stateOf(root), { dark: true, colorScheme: 'dark' })
    media.set(false)
    assert.deepEqual(stateOf(root), { dark: false, colorScheme: 'light' })
    stop()
  })

  test('the choice that Joinery saved wins over the system', function (assert) {
    const root = document.createElement('html')
    const stop = followScheme({ root, media: new FakeMedia(true), storage: storage('light') })
    assert.deepEqual(stateOf(root), { dark: false, colorScheme: 'light' })
    stop()
    const other = document.createElement('html')
    const stopOther = followScheme({
      root: other,
      media: new FakeMedia(false),
      storage: storage('system'),
    })
    assert.deepEqual(stateOf(other), { dark: false, colorScheme: 'light' })
    stopOther()
  })

  test('data-scheme on the root wins over all, and it can change', async function (assert) {
    const root = document.createElement('html')
    root.setAttribute(SCHEME_ATTRIBUTE, 'dark')
    const stop = followScheme({ root, media: new FakeMedia(false), storage: storage('light') })
    assert.deepEqual(stateOf(root), { dark: true, colorScheme: 'dark' })
    root.setAttribute(SCHEME_ATTRIBUTE, 'light')
    await tick()
    assert.deepEqual(stateOf(root), { dark: false, colorScheme: 'light' })
    stop()
  })

  test('a page of the guide is dark, and the meet page follows the saved choice', async function (assert) {
    const root = document.createElement('html')
    root.setAttribute(GUIDE_ATTRIBUTE, '')
    const stop = followScheme({ root, media: new FakeMedia(false), storage: storage('light') })
    assert.deepEqual(stateOf(root), { dark: true, colorScheme: 'dark' })
    assert.false(root.classList.contains('light'))
    root.removeAttribute(GUIDE_ATTRIBUTE)
    await tick()
    assert.deepEqual(stateOf(root), { dark: false, colorScheme: 'light' })
    assert.true(root.classList.contains('light'), 'workbench-guide.css leaves the light colours')
    stop()
    assert.false(root.classList.contains('light'), 'stop removes the class')
  })

  test('a saved choice shows at once, in this tab too', function (assert) {
    const saved = new Map<string, string>()
    const store = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => void saved.set(key, value),
    }
    const root = document.createElement('html')
    const stop = followScheme({ root, media: new FakeMedia(true), storage: store })
    assert.true(root.classList.contains('dark'), 'the system is dark')
    saveScheme('light', store)
    assert.strictEqual(saved.get(SCHEME_STORAGE_KEY), 'light', 'the choice is saved')
    assert.false(root.classList.contains('dark'), 'the root is light with no reload')
    stop()
  })

  test('stop puts the root back as it was', function (assert) {
    const root = document.createElement('html')
    root.classList.add('keep')
    const stop = followScheme({ root, media: new FakeMedia(true), storage: storage(null) })
    stop()
    assert.deepEqual(stateOf(root), { dark: false, colorScheme: '' })
    assert.true(root.classList.contains('keep'))
  })
})
