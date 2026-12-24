# Meeting setup: the design reference

The design of the meeting setup page and of the room that a guest opens.

- `Main.dc.html`: the setup page. Its inline styles are the source of each size, colour and space.
- `Room.dc.html`: the room, with the livery of a sample host.
- `setup.png` and `room.png`: pictures of the two screens. They are smaller than the real size
  (the setup page is 1440 px wide, the room is 1280 by 800 px).

The `.dc.html` files are from a design canvas. They do not run in this repo.

The conversation with the agent and the start screen of the meet page have a later design
(2026-12-19), the canvas "Inlay Meet: start screen and agent setup redesign": with the agent, the
page shows the conversation only, then a check step with the summary and the preview of the
guest. The form shows only "By hand". `Main.dc.html` is still the reference for the form.

The top of the setup page has a later design (2026-12-21), the canvas "Meeting setup: one top
bar", alternative A (https://claude.ai/artifact/7DYtJghJ44NwArFER1CJUZ). The page has one bar:
Back or the brand, the name of the meeting, the status of the room, the modes and one main action.
The main action is "Check the meeting" in the interview, and "Open the room" in the check step and
by hand. On a phone the modes are a second row. The bar of `Main.dc.html` and of `setup.png` is
older; the end-to-end tests have the pictures of the bar (`bar-*.png`).

- `Bar-Desktop-Talk.dc.html` and `Bar-Desktop-Check.dc.html`: the bar at 1280 px, in the
  interview and in the check step.
- `Bar-Phone-Talk.dc.html` and `Bar-Phone-Check.dc.html`: the bar at 390 px, with the modes as
  a second row.

## The pictures of the build

`compare.mjs` takes pictures of the built stories, at the size of the design, and drives the
setup page as the design script does (the sample drops, the agenda, the documents and the
length). It needs a stories page, for example `pnpm --filter test-app start`:

```bash
node docs/design/meeting-setup/compare.mjs http://localhost:4310/jig/
```

- `setup.built.png`: the story "Inlay/Meeting/Setup, Acme Legal", 1440 px wide.
- `room.built.png`: the story "Inlay/Meeting/Room, Acme Legal", 1280 by 800 px.

Playwright is not a dependency of the repo. The script uses the Playwright of the machine.

The end-to-end tests also take these pictures, at the same sizes, and compare each run with
them: `e2e/tests/screenshots.spec.ts`. They keep the pictures in `e2e/tests/__screenshots__/`.
The other end-to-end tests do the checks of `compare.mjs` in the browser ([e2e/README.md](../../../e2e/README.md)).
