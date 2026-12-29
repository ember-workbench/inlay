# After a Meeting

A [meeting](../kinds/meeting.md) is a document. It has the agenda, the chat and the transcript,
and a list of the documents that the people opened: boards, slides and others. `archiveMeeting`
saves all of them into one folder, so a person can open them after the meeting ends.

## Archive

```ts
const archive = await archiveMeeting(storage, 'acme', meeting, {
  id: 'weekly-12',
  open: doc => documents.get(doc),
})
const entries = await storage.list('acme', archive.folder.id)
```

| Argument  | What it is                                                                     |
| --------- | ------------------------------------------------------------------------------ |
| `storage` | The storage of `createStorage`.                                                |
| `'acme'`  | The owner, from the auth of your app.                                          |
| `meeting` | The handle of the meeting document.                                            |
| `id`      | The id of the meeting document, as your app knows it.                          |
| `open`    | A function that gives the handle of a document of the meeting, or `undefined`. |
| `parent`  | Optional: the parent folder of the folder of the meeting. Default: the root.   |

The function makes the folder `<id>-archive`, with the title of the meeting as its name. So the
id of a meeting has 56 characters or fewer. It
saves the meeting document, then each document of the meeting, with the title that the meeting
has for it.

The result has three parts:

- `folder`: the folder of the meeting.
- `saved`: the entries that got a new version.
- `skipped`: the documents that the function did not save, each with a reason. One document
  that fails does not stop the others.

**A client writes the list of documents.** Before `open` gives a handle, make sure that the
owner can read that document. See [Security](security.md).

## Recover

```ts
const copy = engine.create()
await storage.load('acme', 'weekly-12', copy)
const recovered = openDoc(copy, 'meeting')
const board = engine.create()
await storage.load('acme', recovered.documents()[0].doc, board)
```

The recovered meeting has its chat, its agenda and its transcript. Its list of documents has
the id of each document, so the app can load each one.

## More than one archive

Call `archiveMeeting` as often as you want: at the end of the meeting, and also on a timer
while the meeting runs. A second archive writes a new version of each entry. It makes no second
folder. It does not rename an entry that exists, and does not change its folders.

An archive is the state at one time. A change after the archive is not in it until the next
archive.

## Where to call it

The function works on handles, so a server and a browser use the same function.

- **On the server.** Call it when the last person leaves the room. The server makes a handle
  for each document from its stored updates. This is the reliable place: it needs no open tab.
- **In the browser.** Call it from a control of your app, with the handles that the page has.
  The person must keep the tab open until the function ends.

## What is not here yet

The demo relay and the meet page do not archive a meeting. Their users have no account, so the
server has no owner that it can trust. The relay deletes each room after 24 hours.
