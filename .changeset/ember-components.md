---
'@inlay-ts/ember': patch
---

- `<BookingPage>` sends the same key when the visitor sends the same booking again, so a booking
  whose answer was lost is not refused as a taken time.
- `<Outline>` removes the selection presence of the person when the outline goes, with no error in
  the render.
- The marks of the people on a map show the whole first character of a name, for example an emoji.
