import { describe } from 'vitest'
import { automergeEngine } from '@dovetail-ts/crdt-automerge'
import { formSuite } from './form.ts'
import { historySuite } from './history.ts'
import { whiteboardSuite } from './whiteboard.ts'
import { kindsSuite } from './kinds.ts'
import { meetingSuite } from './meeting.ts'
import { pollSuite } from './poll.ts'
import { recordsSuite } from './records.ts'
import { sheetSuite } from './sheet.ts'
import { storageSuite } from './storage.ts'

describe('Automerge', () => {
  recordsSuite(() => automergeEngine())
  historySuite(() => automergeEngine())
  kindsSuite(() => automergeEngine())
  pollSuite(() => automergeEngine())
  formSuite(() => automergeEngine())
  whiteboardSuite(() => automergeEngine())
  sheetSuite(() => automergeEngine())
  meetingSuite(() => automergeEngine())
  storageSuite(() => automergeEngine())
})
