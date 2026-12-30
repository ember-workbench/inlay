# The Drive

`<Inlay::Drive>` of `@inlay-ts/ember` is the screen of the files: the folders, the documents and
the trash. A person makes a document or a folder, gives it a new name, moves it to the trash,
gets it back, or deletes it forever.

The Drive does not show the content of a document. When a person opens one, the Drive calls
`@onOpen`. Your app then opens the document in its room, where the people edit it together.

## The drive of one owner

The screen gets its data from a drive: the storage of one owner. On a server, `driveOf` makes it.
In a browser, `createDriveClient` of `@inlay-ts/storage/http` calls the routes of
`createDriveHandler`. The two have the same operations, so the screen works on each one.

This drive is in memory, for a test. The third argument is the live state of the documents, which
your app keeps:

```ts
const engine = yjsEngine()
const states = new Map<string, Uint8Array>()
const drive = driveOf(createStorage(new MemoryTarget()), 'acme', {
  open: async id => {
    const handle = engine.create()
    const state = states.get(id)
    if (state) handle.applyUpdate(state)
    return handle
  },
  start: async (id, update) => void states.set(id, update),
  delete: async id => void states.delete(id),
})
```

`@inlay-ts/ember` does not depend on `@inlay-ts/storage`: it types the drive structurally, as
`DriveSource`.

## Show the screen

```ts
await render(
  <template><Drive @drive={{drive}} @kinds={{kinds}} @onOpen={{openRoom}} /></template>,
)
```

| Argument     | What it is                                                                                |
| ------------ | ----------------------------------------------------------------------------------------- |
| `@drive`     | The drive.                                                                                |
| `@kinds`     | The kinds that a person can make: the kinds that your app can open.                       |
| `@onOpen`    | Gets the document that the person opens. A new document opens too.                        |
| `@readOnly`  | Optional. True: the screen has no control that changes a file.                            |
| `@texts`     | Optional. The texts of the host, as a part of `DriveTexts`.                               |
| `@kindTexts` | Optional. The names of the kinds, as a part of `DriveKindTexts`.                          |
| `@locale`    | Optional. The locale of the times and of the order. The locale of the browser without it. |
| `@timeZone`  | Optional. The zone of the times. The zone of the browser without it.                      |

**The screen keeps the drive that it gets first.** When your app goes to a different team, render
a new `<Drive>`, for example with `{{#each (array drive) key='@identity' as |drive|}}`.

**`@readOnly` is not a check.** It removes the controls. The server must refuse a change of a
person who can only read. See [Security](security.md).

## Test the screen

`DriveHarness` of `@inlay-ts/test-support` drives the screen:

```ts
const page = new DriveHarness(ember())
await page.newFolder('Offsite')
await page.open('Offsite')
await page.newDocument('Whiteboard', 'Ideas')
await page.names.should.deep.equal(['Ideas'])
await page.path.should.deep.equal(['All documents', 'Offsite'])
```

## What does not exist yet

- The versions of a document in the screen. The drive has them (`versions` and `content`).
- A move to a different folder in the screen. The drive has it (`addToFolder` and `move`).
- A search.
- A list that changes when a different person changes a file. The screen reads the files when a
  place opens, and after each change of its own person.
