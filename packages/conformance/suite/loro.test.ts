import { describe } from 'vitest'
import { LoroDocHandle, loroEngine } from '@dovetail-ts/crdt-loro'
import type { DocHandle } from '@dovetail-ts/crdt'
import { formSuite } from './form.ts'
import { historySuite } from './history.ts'
import { whiteboardSuite } from './whiteboard.ts'
import { kindsSuite } from './kinds.ts'
import { meetingSuite } from './meeting.ts'
import { pollSuite } from './poll.ts'
import { recordsSuite } from './records.ts'
import { sheetSuite } from './sheet.ts'
import { storageSuite } from './storage.ts'
import { slidesSuite } from './slides.ts'

describe('Loro', () => {
  recordsSuite(() => loroEngine())
  historySuite(() => loroEngine())
  kindsSuite(() => loroEngine())
  pollSuite(() => loroEngine())
  formSuite(() => loroEngine())
  whiteboardSuite(() => loroEngine())
  sheetSuite(() => loroEngine())
  meetingSuite(() => loroEngine())
  // The Loro Tiptap binding keeps a field in the root map of its name.
  slidesSuite(
    () => loroEngine(),
    (handle, field, text) => loro(handle).transact(doc => doc.getMap(field).set('text', text)),
    (handle, field) => String(loro(handle).doc.getMap(field).get('text')),
  )
  storageSuite(() => loroEngine())
})

function loro(handle: DocHandle): LoroDocHandle {
  if (!(handle instanceof LoroDocHandle)) throw new Error('Not a Loro document.')
  return handle
}
