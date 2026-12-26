// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { EditorView } from '@codemirror/view'
import type { DocHandle } from '@dovetail-ts/crdt'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { pipe, pipeAwareness } from '@inlay-ts/conformance'
import { mountCode } from '../src/index.ts'
import { codeLanguage, codeLook } from '../src/look.ts'

const stops: (() => void)[] = []
afterEach(() => {
  for (const stop of stops.splice(0).reverse()) stop()
  document.body.innerHTML = ''
  vi.useRealTimers()
})

/** Ana and Ben on one text, with the presence of the two. */
function people(code: string) {
  const engine = yjsEngine()
  const ana = engine.create()
  ana.text('code').insert(0, code)
  const ben = engine.load(ana.snapshot())
  ana.awareness.setLocalStateField('user', { id: 'ana', name: 'Ana Ferreira', color: '#8f5f14' })
  ben.awareness.setLocalStateField('user', { id: 'ben', name: 'Ben', color: '#b91c1c' })
  const links = [pipe(ana, ben), pipeAwareness(ana.awareness, ben.awareness)]
  stops.push(() => {
    for (const stop of links) stop()
    ana.destroy()
    ben.destroy()
  })
  return { ana, ben }
}

function editor(handle: DocHandle, name = 'main.js'): EditorView {
  const element = document.createElement('div')
  document.body.append(element)
  stops.push(mountCode(handle, { extensions: codeLook(handle, name) })(element))
  const view = EditorView.findFromDOM(element.querySelector('.cm-editor') as HTMLElement)
  if (!view) throw new Error('No editor.')
  return view
}

/** The class of the colour of the first text that is exactly `text`. No class is no colour. */
const colourOf = (view: EditorView, text: string) =>
  [...view.contentDOM.querySelectorAll('.cm-line span')].find(span => span.textContent === text)
    ?.className

describe('codeLook', () => {
  it('shows a number for each line', () => {
    const { ana } = people('one\ntwo\nthree')
    const numbers = [...editor(ana).dom.querySelectorAll('.cm-lineNumbers .cm-gutterElement')]
    expect(numbers.map(element => element.textContent).slice(-3)).toEqual(['1', '2', '3'])
  })

  it('gives keywords, texts, numbers and comments four different colours', () => {
    const { ana } = people('// Adds\nconst a = 60 + "x"')
    const view = editor(ana)
    const colours = ['// Adds', 'const', '60', '"x"'].map(text => colourOf(view, text))
    expect(colours.every(Boolean)).toBe(true)
    expect(new Set(colours).size).toBe(4)
  })

  it('gives no colour to a file with no known end', () => {
    const { ana } = people('const a = 60')
    expect(colourOf(editor(ana, 'notes'), 'const')).toBeUndefined()
    expect(codeLanguage('notes')).toEqual([])
    for (const name of ['a.js', 'a.mjs', 'a.jsx', 'a.ts', 'a.TSX'])
      expect(codeLanguage(name)).not.toEqual([])
  })

  it('shows the first name at the caret of a person who types, and hides it after 2 seconds', async () => {
    vi.useFakeTimers()
    const { ana, ben } = people('let x = 1')
    const view = editor(ben)
    // The end of the text, as y-codemirror.next writes the place of a caret.
    const end = { type: null, tname: 'code', item: null, assoc: 0 }
    ana.awareness.setLocalStateField('cursor', { anchor: end, head: end })
    await vi.advanceTimersByTimeAsync(10)
    const caret = view.dom.querySelector('.cm-ySelectionCaret')
    expect(caret?.querySelector('.cm-ySelectionInfo')?.textContent).toBe('Ana')
    expect(caret?.hasAttribute('data-shown')).toBe(true)
    await vi.advanceTimersByTimeAsync(2100)
    expect(view.dom.querySelector('.cm-ySelectionCaret')?.hasAttribute('data-shown')).toBe(false)
  })

  it('the undo of a person does not take back the text of a different person', () => {
    const { ana, ben } = people('let x = 1')
    const view = editor(ana)
    view.dispatch({ changes: { from: 9, insert: ';' } })
    ben.text('code').insert(0, '// Ben\n')
    view.contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }),
    )
    expect(view.state.doc.toString()).toBe('// Ben\nlet x = 1')
    expect(ben.text('code').toString()).toBe('// Ben\nlet x = 1')
  })
})
