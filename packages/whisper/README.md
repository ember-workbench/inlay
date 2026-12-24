# @inlay-ts/whisper

The engine `whisper` of the Inlay transcribers: a Whisper model makes the transcript of a meeting
on the device of each person. The audio does not go out of the device.

```ts
import { registerWhisperTranscriber } from '@inlay-ts/whisper'

registerWhisperTranscriber()
```

```hbs
<MeetingCall @call={{call}} @meeting={{meeting}} @user={{user}} @transcription={{transcription}} />
```

```ts
const transcription = { engine: 'whisper', language: 'en-US' }
```

- The model is `Xenova/whisper-tiny.en` for English and `Xenova/whisper-tiny` for an other
  language. `options.model` gives a different model for
  [Transformers.js](https://huggingface.co/docs/transformers.js).
- The browser gets the model (40 MB or more) on the first use, and keeps it.
- The engine gives the text of a sentence after the sentence ends. While the model reads, it gives
  the text `…`, which is not final.
- `speechSegments` cuts audio into sentences, and `whisperRecognizer` is the model. A server can
  use them too: `transcribe/` in the Inlay repo does.

## Limits

- A phone is slow with the model.
- The text is less correct than the text of a large model on a server.
