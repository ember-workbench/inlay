# 0016: The camera, the microphone and the colour of a person in the call

Status: accepted (2026-12-26). The owner approved the change in the design audit of the apps. This
ADR adds to [ADR 0006](0006-meeting-kind.md).

## Context

- When a person turned the camera off, the others saw a black picture. A track that a browser
  receives stays enabled: it gives black frames, and it does not say that the camera is off. The
  same is true for a microphone that is off.
- The same person had one colour on the tile, a second one in a poll, and a third one in a board.
  The call gave the colours in the order of the peers, which is different on each screen. A
  document had a colour from the first character of the id of the person.

## Decisions

- Each person sends `media: { camera, microphone }` in the presence of the call, with two booleans.
  `camera` is `true` only while the camera is on. The value goes on the connection that has the name
  of the person already, and the relay does not keep it. It has no name of a device.
- `<MeetingCall @mediaOf>` takes the state of a peer. With `camera: false`, the tile has the initials
  and no video. With `microphone: false`, the caption has the mark of a muted microphone. A remote
  value is not trusted: a value that is not a boolean counts as "not said".
- A person who says nothing (a page of an older version) has the tile of before: the track.
- The meeting document has a map `meeting:people`. The key is the id of the user, and the value is
  the turn of the person: a whole number from 0. `Meeting.join` writes it at the first join, and
  `Meeting.colourOf` gives a colour of `PERSON_COLOURS` for the turn. The map has no name and no
  time.
- Two people who join at the same time can write the same turn. The order of their ids then decides,
  so each client shows the same two colours.
- The page writes that colour in the presence of each document. So the carets, the faces of a poll
  and the people of a board have the colour of the tile.
- The colours are dark. White text on each one has 4.5:1 or more, in the light and the dark mode.

- The meeting keeps the time at which the call started (`began` in `meeting:info`), so each person
  sees how long the meeting has run. The first person in an empty call writes it.
- The meeting keeps the time at which its room opened (`opened` in `meeting:info`). The person who
  makes the room writes it. With it, the screen after the call says until when the room is open, by
  the rule of the relay: 24 hours after the opening, or 24 hours after the planned end, whichever is
  later. The relay does not change, and it alone closes a room. The time comes from the clock of
  that person, so a wrong clock gives a wrong time on the screen.

## Consequences

- A meeting of before this change opens as before. A person gets a turn at the next join.
- The ninth person of a room gets the colour of the first one again. A call takes 4 people, so two
  people in one call have the same colour only after 8 people came and left.
- The colour is not a secret and not a proof of who a person is: a client can write each turn.
