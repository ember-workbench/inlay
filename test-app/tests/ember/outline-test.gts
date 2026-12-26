import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render, settled } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { tracked } from '@glimmer/tracking'
import { testId } from '@harnessed-ts/core'
import { Outline, PresenceRing } from '@inlay-ts/ember'
import type { OutlineAction, OutlineControls } from '@inlay-ts/ember'
import { MemoryAwareness, MemoryMap, RecordHistory, records } from '@inlay-ts/core'
import { InlayHarness, OutlineHarness, PresenceRingHarness } from '@inlay-ts/test-support'

/** Counts the reads of a map. `show(max)` shows `under` when the count is under `max`. */
class Counter {
  count = 0
  @tracked state = ''
  @tracked shown = 0
  show(max: number) {
    this.shown = this.count
    this.state = this.count < max ? 'under' : 'over'
  }
}

/** A page that takes the outline away. */
class Page {
  @tracked open = true
}

/** An outline with the items `ids` under the root. The title of each item is its id. */
function outline(...ids: string[]) {
  const items = records(new MemoryMap())
  for (const id of ids) items.put({ id, title: id })
  return items
}

module('Ember | <Inlay::Outline>', function (hooks) {
  setupRenderingTest(hooks)

  test('shows the tree with the tree and treeitem roles (FR-3)', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.state.should.equal('ready')
    await tree.lines.should.deep.equal(['Plan', '  Spec', 'Build'])
  })

  test('Tab makes the item a child of the item above it (NFR-3)', async function () {
    const items = outline('Plan', 'Spec', 'Build')
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.press('Spec', 'Tab')
    await tree.lines.should.deep.equal(['Plan', '  Spec', 'Build'])
    await tree.selected.should.equal('Spec')
    await tree.press('Build', 'Tab')
    await tree.lines.should.deep.equal(['Plan', '  Spec', '  Build'])
    await tree.press('Build', 'Tab')
    await tree.lines.should.deep.equal(['Plan', '  Spec', '    Build'])
  })

  test('with @readOnly, the keys do not move an item, and the arrows still move the focus', async function () {
    const items = outline('Plan', 'Spec', 'Build')
    await render(
      <template><Outline @records={{items}} @label="Release" @readOnly={{true}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    await tree.readOnly.should.be.true()
    await tree.press('Spec', 'Tab')
    await tree.press('Build', 'Alt+ArrowUp')
    await tree.press('Spec', 'Alt+ArrowDown')
    await tree.lines.should.deep.equal(['Plan', 'Spec', 'Build'])
    await tree.press('Spec', 'ArrowDown')
    await tree.selected.should.equal('Build')
  })

  test('Shift+Tab moves the item after its parent', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    items.put({ id: 'Mock', title: 'Mock' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.press('Spec', 'Shift+Tab')
    await tree.lines.should.deep.equal(['Plan', '  Mock', 'Spec', 'Build'])
  })

  test('Alt+ArrowUp and Alt+ArrowDown move the item among its siblings', async function () {
    const items = outline('A', 'B', 'C')
    await render(<template><Outline @records={{items}} @label="Letters" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.press('C', 'Alt+ArrowUp')
    await tree.titles.should.deep.equal(['A', 'C', 'B'])
    await tree.press('A', 'Alt+ArrowDown')
    await tree.titles.should.deep.equal(['C', 'A', 'B'])
    await tree.selected.should.equal('A')
  })

  test('the arrows move the focus, and open and close an item', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    items.put({ id: 'Mock', title: 'Mock' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.press('Plan', 'ArrowDown')
    await tree.selected.should.equal('Spec')
    await tree.press('Spec', 'ArrowLeft')
    await tree.selected.should.equal('Plan')
    await tree.press('Plan', 'ArrowLeft')
    await tree.lines.should.deep.equal(['Plan', 'Build'])
    await tree.childCount('Plan').should.equal('2')
    await tree.press('Plan', 'ArrowRight')
    await tree.lines.should.deep.equal(['Plan', '  Spec', '  Mock', 'Build'])
    await tree.childCount('Plan').should.be.null()
  })

  test('a key that has nothing to do changes nothing, and Tab opens a closed item', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    const lines = ['Plan', '  Spec', 'Build']
    for (const [item, key] of [
      ['Plan', 'Tab'],
      ['Plan', 'Shift+Tab'],
      ['Plan', 'Alt+ArrowUp'],
      ['Plan', 'ArrowUp'],
      ['Build', 'Alt+ArrowDown'],
      ['Build', 'ArrowDown'],
      ['Build', 'ArrowRight'],
      ['Build', 'ArrowLeft'],
    ] as const)
      await tree.press(item, key)
    await tree.lines.should.deep.equal(lines)
    await tree.selected.should.equal('Build')
    await tree.press('Plan', 'ArrowRight')
    await tree.selected.should.equal('Spec')
    await tree.press('Spec', 'ArrowUp')
    await tree.selected.should.equal('Plan')
    await tree.press('Plan', 'ArrowLeft')
    await tree.lines.should.deep.equal(['Plan', 'Build'])
    await tree.press('Build', 'Tab')
    await tree.lines.should.deep.equal(['Plan', '  Spec', '  Build'])
    await tree.press('Build', 'Alt+ArrowUp')
    await tree.lines.should.deep.equal(['Plan', '  Build', '  Spec'])
  })

  test('a remote change shows, and a record of a deleted parent shows under the root', async function () {
    const items = outline('P', 'C')
    await render(<template><Outline @records={{items}} @label="Letters" /></template>)
    const tree = new OutlineHarness(ember())
    // A peer moved C under P, and another peer deleted P: C shows under the root (FR-3).
    items.move('C', { parent: 'P' }, 'remote')
    await settled()
    await tree.lines.should.deep.equal(['P', '  C'])
    items.remove('P', 'remote')
    await settled()
    await tree.lines.should.deep.equal(['C'])
  })

  test('writes the selection of the focused item, and shows the selection of others (FR-14)', async function () {
    const items = outline('Plan', 'Build')
    const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    awareness.peer('ben', {
      user: { id: 'ben', name: 'Ben', color: '#b91c1c' },
      selection: { kind: 'outline', ids: ['Build'] },
    })
    await render(
      <template><Outline @records={{items}} @label="Release" @awareness={{awareness}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    await tree.focus('Plan')
    await (await tree.item('Build')).people.should.deep.equal(['Ben'])
    await tree.selected.should.equal('Plan')
    await (await tree.item('Plan')).people.should.deep.equal([])
  })

  test('renders and moves 300 items with few reads of the map (review 5)', async function () {
    const counter = new Counter()
    class CountingMap extends MemoryMap {
      override entries() {
        counter.count++
        return super.entries()
      }
    }
    const items = records(new CountingMap())
    for (let i = 0; i < 100; i++) {
      items.put({ id: `r${i}`, title: `r${i}` })
      items.put({ id: `r${i}a`, title: `r${i}a` }, { parent: `r${i}` })
      items.put({ id: `r${i}b`, title: `r${i}b` }, { parent: `r${i}` })
    }
    counter.count = 0
    await render(
      <template>
        <Outline @records={{items}} @label="Big" />
        <output data-test-reads data-state={{counter.state}}>{{counter.shown}}</output>
      </template>,
    )
    const tree = new OutlineHarness(ember())
    const reads = InlayHarness.at(ember(), testId('reads'))
    await tree.items().count().should.equal(300)
    counter.show(20)
    await reads.state.should.equal('under')
    counter.count = 0
    await tree.press('r0', 'Alt+ArrowDown')
    await settled()
    counter.show(40)
    await reads.state.should.equal('under')
    const moved = ['r1', 'r1a', 'r1b', 'r0', 'r0a', 'r0b']
    for (let i = 2; i < 100; i++) moved.push(`r${i}`, `r${i}a`, `r${i}b`)
    await tree.titles.should.deep.equal(moved)
  })

  test('removes the selection presence when the focus leaves the tree (review 13)', async function () {
    const items = outline('Plan', 'Build')
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    // Ben sees the state of Ana.
    const ben = new MemoryAwareness({ id: 'ben', name: 'Ben', color: '#b91c1c' })
    ana.onChange(() => ben.peer('ana', ana.getStates().get(ana.clientId)!))
    await render(
      <template>
        <Outline @records={{items}} @label="Release" @awareness={{ana}} />
        <PresenceRing @awareness={{ben}} @target="Build" @kind="outline" data-test-ben-ring />
      </template>,
    )
    const tree = new OutlineHarness(ember())
    const ring = PresenceRingHarness.at(ember(), testId('ben-ring'))
    await tree.focus('Build')
    await ring.names.should.deep.equal(['Ana'])
    await tree.focus('Plan')
    await ring.names.should.deep.equal([])
    await tree.focus('Build')
    await ring.names.should.deep.equal(['Ana'])
    await tree.blur('Build')
    await ring.names.should.deep.equal([])
  })

  test('removes the selection presence when the window loses the focus', async function () {
    const items = outline('Plan', 'Build')
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const ben = new MemoryAwareness({ id: 'ben', name: 'Ben', color: '#b91c1c' })
    ana.onChange(() => ben.peer('ana', ana.getStates().get(ana.clientId)!))
    await render(
      <template>
        <Outline @records={{items}} @label="Release" @awareness={{ana}} />
        <PresenceRing @awareness={{ben}} @target="Build" @kind="outline" data-test-ben-ring />
      </template>,
    )
    const ring = PresenceRingHarness.at(ember(), testId('ben-ring'))
    await new OutlineHarness(ember()).focus('Build')
    await ring.names.should.deep.equal(['Ana'])
    // The browser sends focusout, and the item stays the active element of the page.
    document.activeElement?.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await settled()
    await ring.names.should.deep.equal([])
  })

  test('removes the selection presence when the outline goes', async function () {
    const items = outline('Plan', 'Build')
    const ana = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    const ben = new MemoryAwareness({ id: 'ben', name: 'Ben', color: '#b91c1c' })
    ana.onChange(() => ben.peer('ana', ana.getStates().get(ana.clientId)!))
    const page = new Page()
    await render(
      <template>
        {{#if page.open}}
          <Outline @records={{items}} @label="Release" @awareness={{ana}} />
        {{/if}}
        <PresenceRing @awareness={{ben}} @target="Build" @kind="outline" data-test-ben-ring />
      </template>,
    )
    const ring = PresenceRingHarness.at(ember(), testId('ben-ring'))
    await new OutlineHarness(ember()).focus('Build')
    await ring.names.should.deep.equal(['Ana'])
    page.open = false
    await settled()
    await ring.names.should.deep.equal([])
  })

  test('Enter starts an edit and adds an item, Tab moves it in, and Escape ends the edit', async function () {
    const items = outline('Plan', 'Build')
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await tree.press('Plan', 'Enter')
    await tree.editing.should.equal('Plan')
    await tree.write('Plan the release')
    await tree.key('Enter')
    await tree.editing.should.equal('')
    await tree.write('Write the PRD')
    await tree.key('Tab')
    await tree.lines.should.deep.equal(['Plan the release', '  Write the PRD', 'Build'])
    // The edit goes on after the move.
    await tree.editing.should.equal('Write the PRD')
    await tree.key('Enter')
    await tree.write('Write the ADR')
    await tree.key('Shift+Tab')
    await tree.key('Escape')
    await tree.editing.should.be.null()
    await tree.selected.should.equal('Write the ADR')
    await tree.lines.should.deep.equal([
      'Plan the release',
      '  Write the PRD',
      'Write the ADR',
      'Build',
    ])
  })

  test('Enter on an open item adds its first child, and an item with no text goes away', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    await (await tree.item('Plan')).edit()
    await tree.key('Enter')
    await tree.lines.should.deep.equal(['Plan', '  ', '  Spec', 'Build'])
    await tree.key('Escape')
    await tree.lines.should.deep.equal(['Plan', '  Spec', 'Build'])
    // A person empties an item that has items inside: it stays, so nothing inside goes.
    await (await tree.item('Plan')).edit()
    await tree.write('')
    await tree.key('Backspace')
    await tree.key('Escape')
    await tree.lines.should.deep.equal(['', '  Spec', 'Build'])
  })

  test('Delete removes the item and the items inside it, and one undo gives them back', async function () {
    const history = new RecordHistory(new MemoryMap())
    const items = records(history.map)
    history.step(() => {
      items.put({ id: 'plan', title: 'Plan' })
      items.put({ id: 'spec', title: 'Spec' }, { parent: 'plan' })
      items.put({ id: 'mock', title: 'Mock' }, { parent: 'spec' })
      items.put({ id: 'build', title: 'Build' })
    })
    await render(
      <template><Outline @records={{items}} @label="Release" @history={{history}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    await tree.press('Plan', 'Delete')
    await tree.lines.should.deep.equal(['Build'])
    await tree.selected.should.equal('Build')
    history.undo()
    await settled()
    await tree.lines.should.deep.equal(['Plan', '  Spec', '    Mock', 'Build'])

    // A new item and its first text are one step.
    await tree.press('Build', 'Enter')
    await tree.key('Enter')
    await tree.write('Ship')
    await tree.key('Escape')
    await tree.titles.should.contain('Ship')
    history.undo()
    await settled()
    await tree.lines.should.deep.equal(['Plan', '  Spec', '    Mock', 'Build'])
  })

  test('an item with items inside has a chevron, and a closed one shows its count', async function () {
    const items = outline('Plan', 'Build')
    items.put({ id: 'Spec', title: 'Spec' }, { parent: 'Plan' })
    items.put({ id: 'Mock', title: 'Mock' }, { parent: 'Plan' })
    await render(<template><Outline @records={{items}} @label="Release" /></template>)
    const tree = new OutlineHarness(ember())
    const plan = await tree.item('Plan')
    await plan.hasToggle.should.equal(true)
    await (await tree.item('Build')).hasToggle.should.equal(false)
    await plan.toggle()
    await tree.lines.should.deep.equal(['Plan', 'Build'])
    await plan.text.should.contain('2 items')
    await plan.toggle()
    await tree.lines.should.deep.equal(['Plan', '  Spec', '  Mock', 'Build'])
  })

  test('the app runs the actions of the outline on the item with the focus', async function () {
    const items = outline('A', 'B', 'C')
    let controls: OutlineControls | undefined
    const take = (given: OutlineControls) => (controls = given)
    await render(
      <template><Outline @records={{items}} @label="Letters" @onReady={{take}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    const run = async (action: OutlineAction) => {
      controls?.run(action)
      await settled()
    }
    // With no focus yet, there is no item to move.
    await run('up')
    await tree.lines.should.deep.equal(['A', 'B', 'C'])
    await tree.focus('C')
    await run('up')
    await tree.lines.should.deep.equal(['A', 'C', 'B'])
    await run('in')
    await tree.lines.should.deep.equal(['A', '  C', 'B'])
    await run('out')
    await run('down')
    await tree.lines.should.deep.equal(['A', 'B', 'C'])
    if (controls?.can('down')) throw new Error('The last item cannot move down.')
    controls?.add()
    await settled()
    await tree.editing.should.equal('')
    await tree.write('D')
    await tree.key('Escape')
    await tree.lines.should.deep.equal(['A', 'B', 'C', 'D'])
    await run('delete')
    await tree.lines.should.deep.equal(['A', 'B', 'C'])
  })

  test('with @readOnly, a person cannot edit, add or delete an item', async function () {
    const items = outline('Plan', 'Build')
    await render(
      <template><Outline @records={{items}} @label="Release" @readOnly={{true}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    await tree.press('Plan', 'Enter')
    await (await tree.item('Plan')).edit()
    await tree.press('Plan', 'Delete')
    await tree.editing.should.be.null()
    await tree.lines.should.deep.equal(['Plan', 'Build'])
  })

  test('the name tag of a different person has the first name, and it goes with the person', async function () {
    const items = outline('Plan', 'Build')
    const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    awareness.peer('c2', {
      user: { id: 'ben', name: 'Ben Okafor', color: '#b91c1c' },
      selection: { kind: 'outline', ids: ['Build'] },
    })
    await render(
      <template><Outline @records={{items}} @label="Release" @awareness={{awareness}} /></template>,
    )
    const tree = new OutlineHarness(ember())
    await (await tree.item('Build')).people.should.deep.equal(['Ben'])
    await (await tree.item('Plan')).people.should.deep.equal([])
    awareness.leave('c2')
    await settled()
    await (await tree.item('Build')).people.should.deep.equal([])
  })
})
