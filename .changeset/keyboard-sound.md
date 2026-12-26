---
'@inlay-ts/effects': minor
'@inlay-ts/ember': minor
'@inlay-ts/test-support': minor
---

A call can remove the keyboard sound from the microphone. `keyboardEngine({ worklet })` of
`@inlay-ts/effects` is a filter in the browser of the person, with no model and no server. Give it
to `<MeetingCall @soundEffect>`: the More menu then has "Remove keyboard sound". It is off until
the person turns it on, and `@store` keeps the choice. The new texts are `removeKeyboard` and
`soundFailed` of `MeetingTexts`.
