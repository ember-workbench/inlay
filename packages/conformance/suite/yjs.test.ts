import { describe } from 'vitest'
import { yjsEngine } from '@dovetail-ts/crdt-yjs'
import { codeFilesSuite } from './code-files.ts'
import { formSuite } from './form.ts'
import { historySuite } from './history.ts'
import { whiteboardSuite } from './whiteboard.ts'
import { kindsSuite } from './kinds.ts'
import { meetingSuite } from './meeting.ts'
import { pollSuite } from './poll.ts'
import { recordsSuite } from './records.ts'
import { sheetSuite } from './sheet.ts'
import { storageSuite } from './storage.ts'

describe('Yjs', () => {
  recordsSuite(() => yjsEngine())
  historySuite(() => yjsEngine())
  kindsSuite(() => yjsEngine())
  codeFilesSuite(() => yjsEngine())
  pollSuite(() => yjsEngine())
  formSuite(() => yjsEngine())
  whiteboardSuite(() => yjsEngine())
  sheetSuite(() => yjsEngine())
  meetingSuite(() => yjsEngine())
  storageSuite(() => yjsEngine())
})
