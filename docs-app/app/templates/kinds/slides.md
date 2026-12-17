# Slides

A slides document is a deck: each slide is a record with a rank, and the body of each slide is
its own Tiptap field. Slides need the `tiptap` capability, so they work on Yjs and Loro. On
Automerge, `createDoc(handle, 'slides')` throws a `CapabilityError`.

## The slides

`openDoc(handle, 'slides')` gives the slide records. `slideField(id)` gives the Tiptap field of
the body of a slide:

```ts
const slides = records(new MemoryMap())
slides.put({ id: 'intro', title: 'Intro' })
slides.put({ id: 'plan', title: 'Plan' })
slideField('plan') // 'slide:plan'
```

A move of a slide writes only its record. When Ana moves a slide and Ben types in it at the same
time, both clients show the new order and the text of Ben.

## Show the deck

`<Slides>` shows a button for each slide, in order. The block shows the body of the current
slide. To edit the body, give the field to the `field` option of `createDovetail` (from
`@dovetail-ts/tiptap`), then add the `extension` of the result to a Tiptap editor. The
[slides demo](../demos/slides.md) does this.

```ts
await render(
  <template>
    <Slides @slides={{slides}} @label='Deck' @awareness={{awareness}} as |slide field title|>
      {{title}}: {{field}}
    </Slides>
  </template>,
)
```

Alt+ArrowUp and Alt+ArrowDown on a slide button move the slide.

## Follow a person

With `@awareness`, the deck writes its slide to the awareness field `view`. It shows a "Follow"
button for each other person with a slide. The deck then shows the slide of that person, until
the user changes slide, the person leaves, or the user clicks "Stop follow".

```ts
const deck = new SlidesHarness(ember())
await deck.follow('Ben')
await deck.current.should.equal('Plan')
await deck.body.should.equal('Plan: slide:plan')
```

Follow is a Switchyard statechart, `FollowMachine` of `@inlay-ts/ember`. It is local state of
one client, not a part of the document. The whiteboard and the map use the same statechart.

```ts
const chart = toMermaid(toGraph(FollowMachine))
```

```mermaid
stateDiagram-v2
  accTitle: The follow statechart
  [*] --> idle
  state "idle" as idle
  state "following" as following
  idle --> following : follow
  following --> following : follow
  following --> following : view
  following --> idle : moved
  following --> idle : left
  following --> idle : unfollow
```
