# The transcript server

The server of the `remote` transcriber of Inlay (`packages/core/src/transcriber.ts` has the
protocol). A page sends the microphone of one person through a WebSocket. The server decodes the
audio with `ffmpeg`, cuts it into sentences, and a Whisper model makes the text of each sentence.

The server keeps no audio and no text. It does not know the person or the meeting.

```bash
node transcribe/src/main.ts   # PORT=8080
```

- `PORT`: the port. Default 8080.
- `TRANSCRIBE_MODELS`: the folder of the models. The model comes from the network on the first use.
- `GET /health` answers `ok`.

A page uses it with this configuration:

```ts
{ engine: 'remote', options: { url: 'wss://<host>' } }
```

## Limits

- Only the pages of `relay/src/origin.ts` can connect. This is a check of the `Origin` header: a
  program that is not a browser can send any header. The server has no other access control.
- The server has at most 24 open connections, and one connection ends after 4 hours.
- One model reads at a time. With many speakers, a text comes later.
- The text comes after the sentence ends, not word by word.

## Railway

The service `inlay-transcribe` of `.railway/railway.ts` builds this server on each push to
main. The meet page gets the address as the build variable `VITE_MEET_TRANSCRIBE=wss://<host>`.
