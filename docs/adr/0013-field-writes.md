# 0013: Field writes of records

Status: accepted (2026-12-22). The owner accepted this ADR on 2026-12-22, with its compatibility
cost for the clients of version 0.8.x and earlier (see the consequences). The owner also decided
on 2026-12-22 that each tag of a card has its own key. This ADR changes one consequence of
[ADR 0001](0001-record-documents.md).

## Context

- A record is one value of a shared map, and the last write of a key wins (ADR 0001). The
  Dovetail `SharedMap` merges each key on its own. It does not merge the fields of one value.
- The inspector of the Board app wrote the whole card from the local copy for each change: the
  title, the tags, the assignee and the due date. When a different person moved the card or
  changed a different field at the same time, one of the two changes was lost.
- `Records.patch` and `Records.move` also write the whole record.

## Decisions

- A field write puts one field of a record in its own key of the same map:
  `inlay:field:` and then the JSON of `[id, field]`. The value is `{ "value": <the value> }`, or
  `{ "removed": true }` when the write removes the field. The key starts with `inlay:` (G13).
- A client reads a record as the value of its key with each field write on it. A field write
  without a record value shows nothing.
- `Records.setField(id, field, value)` and `Board.setField(id, field, value)` of
  `@inlay-ts/lattice` do field writes. `undefined` removes the field. They do not write `id`,
  `rank` or `parent`.
- `Records.move` and `Board.move` write the record value with the new rank, the new parent and
  the new lane. They do not copy the field writes into the record value. When the lane field has a
  field write, `Board.move` writes the lane with a field write.
- `Records.patch` writes a field that has a field write with a field write, and the other fields in
  the record value. So a later `patch` of a field changes the value that a client shows.
- `Records.remove` deletes the field writes of the record. `Records.put` and `Board.add` delete
  the field writes of an id before they write a new record with that id.
- `onChange` gives the id of the record for a change of a field key.
- `withFields`, `fieldKey` and `fieldKeyParts` of `@inlay-ts/core` let other bindings read the
  records with their field writes.
- Each tag of a card has its own field: `tag:<name>`, with the value `true` (the card has the tag)
  or `false` (the card does not have it). The Board app writes one tag with
  `Board.setField(id, tagField(name), on)`, so it writes one key of the map. `tagField` and
  `cardTags` of `@inlay-ts/ember` give the field of a tag and the tags of a card.
  `boardCardOf` shows the tags of the palette first, in the order of the palette, then the other
  tags.
- A card of version 0.8 or earlier has a `tags` list. A client reads each tag of the list that has
  no tag field. A tag field changes only its tag. A change of a tag does not copy the list into tag
  fields: the copy would also write the fields of the other tags of the list, so a parallel change
  of one of those tags by a different person could be lost.

## Alternatives

- **Write each field of a record in its own key at all times.** That changes the stored shape of
  each kind, and each reader. It is the alternative that ADR 0001 did not choose.
- **A nested map for each record.** The `SharedMap` of Dovetail has no nested map, and
  `@inlay-ts/core` has no runtime dependency.
- **Read the record again before each write.** The write is still a whole value, so a parallel
  write of a different peer is still lost.
- **The tags as one list field.** A field write of the whole list keeps a parallel move, but two
  people who change two different tags of one card at the same time keep only one change. The
  owner chose one key for each tag on 2026-12-22.
- **Copy the `tags` list of an old card into tag fields at the first change.** Two people who
  change two different tags of one old card at the same time can then write two different values
  in the same key, and one change is lost. The list stays, and the tag fields change it.

## Consequences

- A field write, a parallel move of the record and a parallel field write of a different field all
  stay. Two parallel writes of the same field keep one value: the last write wins.
- Two parallel moves can give a card the lane of one move and the rank of the other move. The two
  peers show the same card in the same place, and the card is not lost.
- Two people who change two different tags of one card at the same time keep the two changes.
  This is also true for a card of version 0.8 or earlier with a `tags` list.
- The compatibility cost, which the owner accepted: a client of version 0.8.x or earlier does not
  read the field writes and the tag fields. It shows the value of the record without them: an old
  title, an old assignee, an old due date and the old `tags` list. When it writes a whole card, a
  newer client keeps showing the field writes over that value. So all the clients of a document
  must use the new version. The demos of the guide and the stories use the new client.
- The field keys of a record can be anywhere in the map. So each `Records` keeps an index of the
  field keys by record id while it has an `onChange` listener. The first listener builds the index
  from all the entries of the map, and the listeners keep it. Then `Records.get` reads only the keys
  of its record, and a loop over the changed ids in a listener stays O(n). With no listener, `get`
  reads the map, so a short-lived `Records` leaves no listener on the map. `Records.all` and `Records.tree` still read the map
  one time. `getWithFields` of `@inlay-ts/core` reads all the entries: use it for one read only.
- The conformance suite (`packages/conformance/suite/records.ts`) checks field writes on Yjs, Loro
  and Automerge.
