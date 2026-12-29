# 0022: The meet page has routes

Status: accepted (2026-12-28). The owner asked that Back works between the modes and the documents,
with Ember routes, and decided that a room with no short link is in `?room=`.

## Context

- The page wrote its room and its mode into the hash with `history.replaceState`. So Back left the
  page, and the router did not know the place of the person.
- The document and the panel were not in the URL, so a link could not open them.
- A room starts with an id, and gets its short link from the relay after that. The call must stay
  when the URL changes.

## Decisions

| Screen    | With a short link         | With no short link                |
| --------- | ------------------------- | --------------------------------- |
| Start     | -                         | `/meet`                           |
| Setup     | -                         | `/meet/new`                       |
| Grid      | `/<code>`                 | `/meet?room=<id>`                 |
| Stage     | `/<code>/stage`           | `/meet/stage?room=<id>`           |
| Workspace | `/<code>/workspace`       | `/meet/workspace?room=<id>`       |
| Document  | `/<code>/workspace/<doc>` | `/meet/workspace/<doc>?room=<id>` |

- **`panel` is a query param of a room.** Its values are `chat`, `hands`, `agenda`, `documents`,
  `transcript` and `closed`. Without it, the panel is as the mode opens it. `panel=transcript` shows
  the tab. It does not start a transcript.
- **The application template shows the page for each route.** So the page and its call stay when the
  route changes. A different room, or the start, makes a new page, and the old page leaves its call.
- **The machine has the state, and the URL follows it.** `services/meet-url.ts` is the only code that
  reads and writes the URL.
- **An action of the person makes a history entry.** That is a change of the mode or of the document,
  a new room, and the setup page. A change that the page makes replaces the entry: the short link,
  the first document, and a presentation of a different person.
- **A tab of the panel replaces the entry.** On a phone, the panel is a sheet over the call, so it
  makes an entry, and Back closes it. On the stage of a presenter, the sheet makes no entry.
- **The stage of a presenter is not a place.** Back on it changes the place that comes after it.
- **A room is one page with its id or its code.** So Back to an entry from before the short link keeps
  the call, and the entry gets the short link.
- **An old link continues to work.** `#room=<id>&mode=<mode>` goes to its route.

## Consequences

- The server of the page sees the id of a room in `?room=`. The hash did not go to the server. The id
  gives access to the room, so do not put the query in a log that other people can read.
- `docs-app/meet/Caddyfile` gives the link card for each path of a short link.
- The join screen, the end screen and a full room have no route.
