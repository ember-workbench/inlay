// The samples of kinds/slides.md. Each region is a code block of that page, and
// tests/unit/samples-test.ts checks that the page shows the code that runs here.
import { module, test } from 'qunit'
import { setupRenderingTest } from 'ember-qunit'
import { render } from '@ember/test-helpers'
import { ember } from '@harnessed-ts/ember'
import { testId } from '@harnessed-ts/core'
import { toGraph, toMermaid } from '@switchyard-ts/graph'
import { MemoryAwareness, MemoryMap, records, slideField } from '@inlay-ts/core'
import { FollowMachine, Slides } from '@inlay-ts/ember'
import { InlayHarness, SlidesHarness } from '@inlay-ts/test-support'

const PAGE = Object.values(
  import.meta.glob<string>('../../app/templates/kinds/slides.md', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
)[0]!

module('Guide | slides', function (hooks) {
  setupRenderingTest(hooks)

  test('a deck with a Tiptap field for each slide, and follow', async function () {
    const awareness = new MemoryAwareness({ id: 'ana', name: 'Ana', color: '#1d4ed8' })
    awareness.peer('ben', {
      user: { id: 'ben', name: 'Ben', color: '#b91c1c' },
      view: { slide: 'plan' },
    })
    // #region records
    const slides = records(new MemoryMap())
    slides.put({ id: 'intro', title: 'Intro' })
    slides.put({ id: 'plan', title: 'Plan' })
    slideField('plan') // 'slide:plan'
    // #endregion
    // #region render
    await render(
      <template>
        <Slides @slides={{slides}} @label='Deck' @awareness={{awareness}} as |slide field title|>
          {{title}}:
          {{field}}
        </Slides>
      </template>,
    )
    // #endregion
    // #region harness
    const deck = new SlidesHarness(ember())
    await deck.follow('Ben')
    await deck.current.should.equal('Plan')
    await deck.body.should.equal('Plan: slide:plan')
    // #endregion
  })

  test('the page shows the chart of the follow statechart', async function () {
    // #region chart
    const chart = toMermaid(toGraph(FollowMachine))
    // #endregion
    // The page adds a title for screen readers. The statechart does not have it.
    const title = /^ *accTitle: .+\n/m
    const block = /```mermaid\n([\s\S]*?)\n```/.exec(PAGE)?.[1] ?? ''
    const untitled = block.replace(title, '')
    await render(
      <template>
        <pre data-test-chart>{{chart}}</pre>
        <pre data-test-page>{{untitled}}</pre>
      </template>,
    )
    await InlayHarness.at(ember(), testId('page')).text.should.equal(chart.trim())
  })
})
