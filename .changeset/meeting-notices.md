---
'@inlay-ts/core': minor
'@inlay-ts/ember': minor
---

An app can draw the notices of a call, and a meeting keeps the time at which its room opened.

- `<MeetingCall>` has a `:notice` block. It gets each notice (`MeetingCallNotice`): the `kind`, the
  `text`, `alert` and `retry`. Without the block, the notices do not change.
- New in `@inlay-ts/core`: `Meeting.markOpened(at)` and `Meeting.openedAt()`.
