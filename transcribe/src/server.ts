// The server of the `remote` transcriber (`packages/core/src/transcriber.ts` has the protocol).
// A page sends the microphone of one person through a WebSocket. The server decodes the audio,
// cuts it into sentences, and a Whisper model makes the text of each sentence.
//
// The server keeps no audio and no text. It does not know the person or the meeting.
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { WebSocketServer } from 'ws'
import type { RawData, WebSocket } from 'ws'
import { spokenText } from '../../packages/whisper/src/recognizer.ts'
import type { Recognizer } from '../../packages/whisper/src/recognizer.ts'
import { speechSegments } from '../../packages/whisper/src/segments.ts'
import { allowedOrigin } from '../../relay/src/origin.ts'

/** Makes mono samples at 16 kHz from the audio of a browser. */
export interface Decoder {
  write(chunk: Buffer): void
  end(): void
}

export interface TranscribeOptions {
  /** Starts a decoder for one connection. It calls `onEnd` when it cannot read the audio. */
  decode(onAudio: (audio: Float32Array) => void, onEnd: () => void): Decoder
  /** The model for a language (a BCP 47 tag, or undefined). */
  recognizer(language: string | undefined): Recognizer
  /** True for the `Origin` header of a page that can use the server. */
  allowed?: ((origin: string | undefined) => boolean) | undefined
  /** The most open connections. Default 24. */
  connections?: number | undefined
  /** The longest time of one connection in ms. Default 4 hours. */
  sessionMs?: number | undefined
}

export interface TranscribeServer {
  http: Server
  close(): Promise<void>
}

/** A BCP 47 tag, for example `en` or `fr-CA`. */
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/

/** The language of a correct start frame, `null` for none, or undefined for a frame that is not one. */
function startLanguage(data: RawData, binary: boolean): string | null | undefined {
  if (binary) return undefined
  let frame: unknown
  try {
    frame = JSON.parse(String(data))
  } catch {
    return undefined
  }
  if (typeof frame !== 'object' || frame === null) return undefined
  const { type, language } = frame as { type?: unknown; language?: unknown }
  if (type !== 'start') return undefined
  if (language === undefined || language === null) return null
  return typeof language === 'string' && LANGUAGE.test(language) ? language : undefined
}

export function createTranscribeServer(options: TranscribeOptions): TranscribeServer {
  const allowed = options.allowed ?? allowedOrigin
  const most = options.connections ?? 24
  const sessionMs = options.sessionMs ?? 4 * 60 * 60 * 1000
  // One model reads at a time: a second reader makes the two of them slow.
  let reading: Promise<void> = Promise.resolve()

  const http = createServer((request, response) => {
    const health = request.url === '/health'
    response.writeHead(health ? 200 : 404, { 'content-type': 'text/plain' }).end(health ? 'ok' : '')
  })
  const sockets = new WebSocketServer({
    server: http,
    // One piece of audio is 250 ms: some kilobytes.
    maxPayload: 256 * 1024,
    verifyClient: ({ origin }: { origin: string | undefined }) =>
      allowed(origin) && sockets.clients.size < most,
  })

  sockets.on('connection', (socket: WebSocket) => {
    let decoder: Decoder | undefined
    const end = () => {
      clearTimeout(limit)
      decoder?.end()
      decoder = undefined
      socket.close()
    }
    const limit = setTimeout(end, sessionMs)
    const send = (text: string, final: boolean) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ text, final }))
    }

    const start = (language: string | undefined) => {
      const recognize = options.recognizer(language)
      const segmenter = speechSegments({
        onSpeech: () => send('…', false),
        onSegment: audio => {
          reading = reading.then(async () => {
            if (socket.readyState !== socket.OPEN) return
            try {
              const text = spokenText(await recognize(audio))
              if (text !== '') send(text, true)
            } catch (error) {
              console.error('inlay-transcribe: the model failed', error)
              end()
            }
          })
        },
      })
      decoder = options.decode(audio => segmenter.push(audio), end)
    }

    socket.on('message', (data: RawData, binary: boolean) => {
      if (decoder) {
        if (binary) decoder.write(Buffer.isBuffer(data) ? data : Buffer.concat(data as Buffer[]))
        return
      }
      const language = startLanguage(data, binary)
      if (language === undefined) end()
      else start(language ?? undefined)
    })
    socket.on('close', end)
    socket.on('error', end)
  })

  return {
    http,
    close: () =>
      new Promise((resolve, reject) => {
        for (const socket of sockets.clients) socket.terminate()
        sockets.close()
        http.close(error => (error ? reject(error) : resolve()))
      }),
  }
}
