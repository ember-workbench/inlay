# The poll: the ballot card (design and compare)

The owner chose option A of the canvas "Inlay poll redesign" on 2026-12-23
(<https://claude.ai/artifact/SFSokBM5HVa98XUy2KV74Q>). The decisions are in
[ADR 0015](../../adr/0015-poll-creator.md).

## The files

The `.dc.html` files are from the canvas. They do not run in this repo as they are:
`compare.mjs` expands them. `<state>.design.png` is the design, `<state>.built.png` is the story,
and `<state>.diff.png` has a red pixel for each pixel that is different.

| State        | Artboard              | Story             | Different pixels |
| ------------ | --------------------- | ----------------- | ---------------- |
| voted        | `Main.dc.html`        | Voted             | 0.15%            |
| closed       | `Main.dc.html`        | Closed            | 0.15%            |
| empty        | `ACreate.dc.html`     | Empty             | 0.00%            |
| writing      | `ACreate.dc.html`     | Writing           | 0.23%            |
| asking       | `ACreate.dc.html`     | Edit with votes   | 0.56%            |
| call-voted   | `AMeet.dc.html`       | In a call         | 0.39%            |
| call-writing | `AMeetCreate.dc.html` | Writing in a call | 0.38%            |

A pixel is different when a channel is more than 8 of 255 apart. The colours of the page (the
Joinery tokens) are set to the colours of the design, so the compare measures the poll.

`meet.mjs` makes a real call of three people on a local relay, and takes `meet.built.png` and
`meet-writing.built.png`. The frame of the Meet artboards (the rail, the panel and the video) is
drawn by hand, so compare those two by eye.

## The differences that stay

- **The percent text** has more contrast than the design. The colour of the design on the bar does
  not pass WCAG AA (axe, 4.5 to 1).
- **The rings of a call** use the colour of the standalone design. The rings of the call design are
  almost not visible.
- **Edit shows in a call.** The call artboard has no Edit button, and the edit flow needs one.
- **The focus ring** on Cancel: the question moves the focus to the safe answer.
- **The Options label** is 2 px to the left, on the line of the other labels. The design has the
  default inset of a `legend`.
- **The check mark** of a checkbox and the remove icon are the icons of Joinery.
- **The chat card** shows the time (`6:10 PM`), not "2 min ago", because a relative time gets old
  on the page.

## Corrections of the artboard

`Main.dc.html`: Joe is the person who looks at the poll, so the last line says "You asked this".
The help below the button does not show when the poll is closed.
