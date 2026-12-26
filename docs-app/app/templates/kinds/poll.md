# Poll

A poll document keeps a question, its options and one vote for each user.

**A poll is not a secure ballot.** The votes are in the document, and a client can write a vote
with the id of a different user. Use a poll to choose a lunch day, not for a vote with
consequences.

## Make a poll

`openDoc(handle, 'poll')` gives the `Poll` of a poll document. `new Poll(handle, id)` gives a
poll with its own id, and a document can have more than one:

```ts
const poll = new Poll(handle)
poll.setup('Which day for lunch?', [
  { id: 'tue', label: 'Tuesday' },
  { id: 'thu', label: 'Thursday' },
])
```

The question and the options are in the map `poll:<id>`. The default id is `poll`.

## Vote

A vote is the key of the user id in the map `votes:<id>`, so each user has one vote. A new vote
replaces the old one. When a user votes on two devices offline, the two devices show the same
single vote after they sync. The tally counts the votes on read:

```ts
poll.vote('ana', 'tue')
poll.vote('ana', 'thu')
poll.tally() // { tue: 0, thu: 1 }
```

## The creator and the settings

`setup` clears the votes. It also keeps who wrote the poll, and if the results wait for the vote
of the person. `relabel` changes the labels only, so the votes stay:

```ts
poll.setup('Which day?', [{ id: 'tue', label: 'Tusday' }], undefined, {
  creator: { id: 'ana', name: 'Ana Lima' },
  hideResults: true,
})
poll.vote('ana', 'tue')
poll.relabel({ tue: 'Tuesday' }) // the vote stays
```

The two settings are for the component. The document does not stop a client that ignores them,
and hidden results are in the document.

`poll.close()` closes the poll, and the client then refuses new votes. `poll.open()` opens it
again.

## Show the poll

```ts
await render(<template><PollView @poll={{poll}} @user='ana' /></template>)
```

`@user` is the id of the local user. Keep it the same after a reload, or the person loses the
vote and the control of the poll. A click on an option votes, and a click on the vote takes it
back. The creator edits and closes the poll. A poll with no creator is of each person.

**Write a question** opens a form on an empty poll. The draft is on the device of the person until the poll starts. An
edit of a poll with votes asks first, because it deletes them.

Give the awareness of the document to count the people here, and to show who writes a poll:

```ts
await render(
  <template><PollView @poll={{poll}} @user='ana' @awareness={{awareness}} /></template>,
)
```

When the creator is not here, each person can close the poll. A relay can replace the id of
`user` in the awareness. If it does, write the id of the person in the field `person` also.

| Argument      | What it does                                                                |
| ------------- | --------------------------------------------------------------------------- |
| `@showVoters` | Shows who voted for each option, and who did not vote. For a call.          |
| `@draft`      | A `PollDraft` of your page. The text stays when the poll leaves the page.   |
| `@onAnnounce` | Gets the question at the start of a poll, for example to tell it in a chat. |
| `@origin`     | The origin of each write, for example an undo scope.                        |
| `@readOnly`   | Shows the poll and its results. A person cannot change it.                  |

## Test it

`PollHarness` reads the question, the tally and the vote of the user, and votes:

```ts
const view = new PollHarness(ember())
await view.choose('Tuesday')
await view.tally.should.deep.equal(['Tuesday: 1 vote', 'Thursday: 0 votes'])
```

It also writes a poll in the form:

```ts
const view = new PollHarness(ember())
await view.press('Write a question')
await view.writeQuestion('Which room?')
await view.writeOption(1, 'Room 1')
await view.writeOption(2, 'Room 2')
await view.press('Start the poll')
await view.turnout.should.equal('0 of 1 voted')
```
