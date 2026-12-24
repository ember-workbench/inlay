# 0015: The creator of a poll, and a chat message about a document

Status: accepted (2026-12-23). The owner chose option A of the poll design, and the three rules
that are marked "owner" below. This ADR adds to [ADR 0006](0006-meeting-kind.md).

## Context

- A poll had no form. The Meet page made each poll with the same question.
- Each person could close a poll, and `setup` deleted the votes with no question.
- The Meet page made a new id for the person at each load. So a reload lost the vote.
- The people on a different tab of a call did not see that a poll started.

## Decisions

- The value `setup` of a poll gets two optional fields: `creator` (`{ id, name }`) and
  `hideResults`. `Poll.relabel` writes new labels, and keeps the option ids and the votes.
- **Owner:** only the creator edits and closes a poll. When the creator is not in the document,
  each person can close it, but not edit it. A poll with no creator is of each person.
- **Owner:** the Meet page keeps the id of the person in the session storage of the tab. A reload
  keeps the vote, the control of the poll and the role of host. A reload ends a presentation.
- **Owner:** a chat message gets an optional `document`, the id of a document of the meeting. The
  panel shows it as a card with an open button.
- The draft of a poll is not in the document. The awareness field `writing` tells the others that
  a person writes a poll. When two people write at the same time, the first poll that starts stays.
- A person is in the awareness of a Meet document from the join to the leave. So a poll does not
  count a person on the join screen.
- The audience of a presentation sees the poll and its results, and does not vote (the rule of
  "present").

## Consequences

- An old client ignores `creator` and `hideResults`: each person can close the poll there, and
  the results show. It shows the text of a chat message about a document with no card.
- The rules are in the component. A poll is still not a secure ballot (PRD, FR-8).
- A tab that the browser duplicates has the same person id as the first tab. It ends a
  presentation of the first tab.
- Each client of a call opens each poll of the meeting, to count its votes on the tab.

## Alternatives

- **The strict creator rule.** A poll stays open when the creator leaves for good.
- **Plain text in the chat.** It has no button that opens the poll.
- **The draft in the document.** The others see each letter, and an empty poll gets votes.
