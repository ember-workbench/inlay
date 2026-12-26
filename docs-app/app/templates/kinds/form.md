# Form

A form document keeps the answers of a Formwright form (`@ember-formwright/ember`). Each field
is its own key of the map `answers`, so two people who edit two fields at the same time keep both
values. It works on each engine.

## Bind the answers

`formAnswers(map, { read, write })` of `@inlay-ts/formwright` gives `answers` for `@model` and
an adapter for `@adapter`. In Ember, give `get` and `set` of `@ember/object`, so that the form
renders a remote change:

```ts
const handle = engine.create()
createDoc(handle, 'form')
const form = formAnswers(openDoc(handle, 'form'), { read: get, write: set })
```

## The questions

People can write the questions of a form in the document. `new FormQuestions(handle)` of
`@inlay-ts/core` lists them, and adds, changes, moves and removes them. A question has a text, a type
(`short`, `long`, `number`, `choice` or `date`), and a mark that says if it needs an answer. The
options of a choice are records, so two people can add an option at the same time. The answer of a
question is still one key of the map `answers`. The form demo of the guide uses it.

A form from an older version has no questions in the document. `FormQuestions` then gives a question
for each of its two answers, `title` and `place`.

## Show the form

```ts
await render(
  <template>
    <Form @model={{form.answers}} @adapter={{form.adapter}} aria-label='Mine' as |f|>
      <f.Field @for='title' @label='Title' />
    </Form>
    <Form @model={{peerForm.answers}} @adapter={{peerForm.adapter}} aria-label='Peer' as |f|>
      <f.Field @for='title' @label='Title' />
    </Form>
  </template>,
)
```

- Each local write goes to its key of the map. A value that is not JSON throws a `TypeError`.
- The answers are flat: each field has its own key, with no `.` in the key.
- The document is the source of truth. Reset clears only the local state of the form: its errors
  and its dirty marks.
- `focusField(awareness, 'title')` writes the field that the person edits to presence, for
  `<PresenceRing>`.

`FormHarness` types in a field and reads a field:

```ts
await FormHarness.at(ember(), role('form', { name: 'Mine' })).fill('Title', 'Team lunch')
const other = FormHarness.at(ember(), role('form', { name: 'Peer' }))
await other.value('Title').should.equal('Team lunch')
```
