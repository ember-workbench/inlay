// The demo of the sheet (work item I16): the room of the page and two Lattice sheets, each one
// in the Sheets window of the office suite.
import type { DocHandle } from '@dovetail-ts/crdt'
import { createDoc } from '@inlay-ts/core'
import { writeSheetOps } from '@inlay-ts/lattice/sheet'
import { DEMO_MAP } from '../../demos/room.ts'
import AppWindow from './app-window.gts'
import DemoRoom from './room.gts'
import { budgetOps, emptySheet, SheetPane } from './sheet-pane.gts'

export function seedSheet(handle: DocHandle): void {
  createDoc(handle, 'sheet')
  handle.map(DEMO_MAP).set('title', 'Q3 budget')
  writeSheetOps(handle, budgetOps())
}

/** A new sheet with no value: the rows and the columns only. */
export function startSheet(handle: DocHandle): void {
  createDoc(handle, 'sheet')
  writeSheetOps(handle, [emptySheet('Sheet1')])
}

export const SheetDemo = <template>
  <DemoRoom @kind='sheet' @seed={{seedSheet}} as |handle name|>
    <AppWindow @app='Sheets' @handle={{handle}} @status='IronCalc in a worker'>
      <SheetPane @handle={{handle}} @label='Sheet of {{name}}' />
    </AppWindow>
  </DemoRoom>
</template>
