# Code

A code document is one plain text that merges character by character, with the cursors of the
other people. It uses `DocHandle.text` of Dovetail 2.0, so it needs the `code` capability. Only
the Yjs engine has it.

## Make a code document

`createDoc(handle, 'code')` gives the handle. The text is `handle.text('code')`:

```ts
const handle = engine.create()
createDoc(handle, 'code')
handle.text('code').insert(0, 'let total = 0')
```

## Bind CodeMirror

`codeSync(handle)` of `@inlay-ts/codemirror` is a CodeMirror 6 extension. It binds the editor to
the text with `y-codemirror.next`, and sends the cursor of the local user through the awareness
of the document:

```ts
const extension = codeSync(handle) // the text `code`, with the remote cursors
```

## Show the editor

`<Code>` of `@inlay-ts/ember` shows an editor. `mountCode(handle)` makes the editor, so the
Ember package does not load CodeMirror. Give more extensions (a language, a theme) with
`mountCode(handle, { extensions })`:

```ts
await render(
  <template>
    <Code @label='main.js' @mount={{mountCode handle}} data-test-mine />
    <Code @label='main.js' @mount={{mountCode peer}} data-test-peer />
  </template>,
)
```

`CodeHarness` reads the text and the remote cursors:

```ts
const peerEditor = CodeHarness.at(ember(), testId('peer'))
handle.text('code').insert(13, ' + 1')
await peerEditor.code.should.equal('let total = 0 + 1')
```

## The look

`codeLook(handle, name)` of `@inlay-ts/codemirror/look` gives the line numbers, the active line, the
colours of JavaScript and TypeScript in the light and the dark scheme, and the undo keys of one
person. The end of the file name gives the language. The name at the caret of a person goes 2 seconds after the last key of that person. Give it
in `extensions`:

```ts
mountCode(handle, { extensions: [codeLook(handle, 'main.js')] })
```

## The files

A code document can have more than one file. `new CodeFiles(handle)` of `@inlay-ts/core` lists them
with `list()`, and `add(name)` and `rename(id, name)` change them. The content of a file is the text
`handle.text(file.text)`, so give `name: file.text` to `mountCode`. A document from an older version
has one text, which shows as the file `main.js`.

## Loro and Automerge

Loro and Automerge do not have the `code` capability. `createDoc(handle, 'code')` throws a
`CapabilityError`, and `<Code>` shows the message of the error:

```ts
await render(<template><Code @label='main.js' @mount={{mountCode handle}} /></template>)
await new CodeHarness(ember()).error.should.match(/does not support "code"/)
```
