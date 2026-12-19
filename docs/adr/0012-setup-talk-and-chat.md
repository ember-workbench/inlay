# 0012: Talk to the setup agent, and a conversation that scrolls by itself

Status: accepted (2026-12-19). The maintainer asked for the three changes in the session "Inlay
remote sessions status" on 2026-12-19, after the designs on the canvas "Inlay Meet: start screen
and agent setup redesign" (boards 4 to 7).

## Context

On the live meet page the setup conversation had three problems:

- The page grew with each message. The meet page scrolled its main area, and the header of the
  setup page, the conversation and the composer moved together. On a tablet or a phone the newest
  reply and the composer were below the window.
- While the model agent worked, the page showed only one line of status under the conversation.
  The host could not see the steps of the agent, and could not stop it.
- The host could only type. The meetings already have engines that make text from a voice (the
  transcript server, the speech recognition of the browser, Whisper on the device).

## Decisions

- **The conversation scrolls by itself.** In the conversation the setup page is as high as the
  window (`100dvh`), or as `--inlay-setup-height`. The meet page gives it the rest of its main
  area. The header, the heading row and the composer stay; only the conversation scrolls. New
  text keeps the end in view while the host is at the end. When the host has scrolled up, the
  page does not move, and "New reply" goes to the end. The form and the check step do not change.
- **The steps of the agent show.** Each `status` event of the agent server is an entry `step` of
  the conversation, with a spinner while it works and a check mark after. Beside the heading of
  the interview, a word says what happens now (`Working`, `Listening`, `Speaking`). Three dots and
  the status show at the end of the conversation while the agent works.
- **Stop.** `SetupAgent` has an optional `stop()`. `RemoteSetupAgent` aborts the request of the
  turn: the reply so far and the changes so far stay, the agent says "Stopped.", and it does not
  fall back to the scripted agent. While the agent works, "Stop" shows in place of "Send".
- **Talk.** `<MeetingSetup>` takes `@transcription` (the engines of the transcript, in order, as
  the call takes them) and `@devices` (the microphone). With both, the composer has "Talk to the
  agent". `SetupVoice` of `@inlay-ts/ember` does the turns:
  - The first engine that starts makes the text. An engine that ends gives its place to the next.
  - After a pause of 1.2 s, what the host said goes to the agent as one message, the same as a
    typed message. The page shows the words while the host talks.
  - The page reads the reply aloud with the speech of the browser (`speechSynthesis`), unless the
    host turns "Read replies aloud" off. `@speaker` replaces it; `null` reads nothing.
  - The turns are strict. While the agent works or speaks, the page takes no speech, so the
    microphone does not send the reply back to the agent. The big button skips the rest of a
    reply, stops the agent, or mutes the microphone. "Type instead" ends Talk.
  - The page says where the voice goes, as the call does: to the transcript server of the site,
    to the speech service of the browser, or nowhere (Whisper on the device). The privacy guard of
    the transcribers applies: an engine that sends the audio to a third party needs
    `allowThirdParty`.
  - On a wide screen, a panel beside the conversation shows the meeting so far.
- **No new service and no new dependency.** Talk uses the engines that the call uses, and the
  same agent. Speech output is in the browser.

## Consequences

- The meet page passes its engines (`meetTranscription`) and its devices to the setup page.
- A voice message costs the same as a typed message on the agent server.
- `speechSynthesis` in Chrome and Safari can send the text of a reply to the vendor of the
  browser. The text is the reply of the agent, not the voice of the host.
- The e2e tests check that only the conversation scrolls, at the size of a tablet and of a phone.
