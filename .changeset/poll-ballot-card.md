---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

`<Poll>` is one card with a form. A person writes the question and the options, and starts the
poll. The rows show the votes as bars, a second click on a vote takes it back, and a closed poll
says who won. The creator edits and closes the poll. An edit of a poll with votes asks first, or
changes the labels only. New arguments: `@awareness`, `@showVoters`, `@draft` (`PollDraft`) and
`@onAnnounce`.

`Poll.setup` takes the creator and `hideResults`. New: `Poll.relabel`, `Poll.voters`,
`Poll.turnout`, `peopleHere`, `writers` and `setWriting`. A chat message can have a `document`, and
`<MeetingPanel>` shows it as a card. `PollHarness.tally()` gives only the names while the results
are hidden.
