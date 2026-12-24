// The server of the `remote` transcriber (`packages/core/src/transcriber.ts` has the protocol).
// A page sends the microphone of one person through a WebSocket. The server decodes the audio,
// cuts it into sentences, and a Whisper model makes the text of each sentence.
//
// The server keeps no audio and no text. It does not know the person or the meeting.
//
// `POST /speak` reads a text aloud for the setup page (the replies of the agent): one sentence
// at a time, as a WAV file. It also keeps no text.
import { createServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { WebSocketServer } from 'ws'
import type { RawData, WebSocket } from 'ws'
import { spokenText } from '../../packages/whisper/src/recognizer.ts'
import type { Recognizer } from '../../packages/whisper/src/recognizer.ts'
import { speechSegments } from '../../packages/whisper/src/segments.ts'
import { allowedOrigin } from '../../relay/src/origin.ts'
import type { LiveOpen } from './live.ts'

/** Makes mono samples at 16 kHz from the audio of a browser. */
export interface Decoder {
  write(chunk: Buffer): void
  end(): void
}

/** A voice model: the samples of a text, in the voice with that name. */
export interface Speaker {
  /** The names of the voices. The first is the default. */
  voices: readonly string[]
  /** `speed` 1 is the normal speed of the voice. */
  speak(
    text: string,
    voice: string,
    speed: number,
  ): Promise<{ samples: Float32Array; rate: number }>
}

/** The longest text of one request: about two sentences. The page sends one sentence. */
export const SPEAK_MAX_CHARS = 600
/** A text of this length or less is a short word: the server keeps its WAV file. */
const SHORT_TEXT = 24
/** The most short texts that the server keeps. */
const SHORT_KEPT = 32
/** The most requests that wait for the voice. More get 503, so a page cannot fill the queue. */
const SPEAK_QUEUE = 8

export interface TranscribeOptions {
  /** Starts a decoder for one connection. It calls `onEnd` when it cannot read the audio. */
  decode(onAudio: (audio: Float32Array) => void, onEnd: () => void): Decoder
  /**
   * The live engine for a language, or undefined for none. A live engine gives the words while
   * the person speaks; without one, Whisper reads each sentence after it ends.
   */
  live?: ((language: string | undefined) => LiveOpen | undefined) | undefined
  /** The model for a language (a code of Whisper, such as `pt`, or undefined). */
  recognizer(language: string | undefined): Recognizer
  /** True for the `Origin` header of a page that can use the server. */
  allowed?: ((origin: string | undefined) => boolean) | undefined
  /** The most open connections. Default 24. */
  connections?: number | undefined
  /** The most open connections of one address, so one page cannot take them all. Default 3. */
  perAddress?: number | undefined
  /**
   * Trust the last address of `X-Forwarded-For`: the proxy of the host adds it (behind Railway).
   * Default false: the address of the socket.
   */
  forwarded?: boolean | undefined
  /** The longest time of one connection in ms. Default 4 hours. */
  sessionMs?: number | undefined
  /** Reads texts aloud on `POST /speak`. Without it, the route is not there. */
  speaker?: Speaker | undefined
  /** Short words that the voice renders when the server starts, such as the "Okay" of Talk. */
  preload?: readonly { text: string; voice: string; speed: number }[] | undefined
}

export interface TranscribeServer {
  http: Server
  close(): Promise<void>
}

/** A BCP 47 tag, for example `en` or `fr-CA`. */
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,3}$/

/** The languages of Whisper. A page can ask only for these, so it cannot load a model per code. */
const WHISPER_LANGUAGES = new Set(
  (
    'en zh de es ru ko fr ja pt tr pl ca nl ar sv it id hi fi vi he uk el ms cs ro da hu ta no ' +
    'th ur hr bg lt la mi ml cy sk te fa lv bn sr az sl kn et mk br eu is hy ne mn bs kk sq sw ' +
    'gl mr pa si km sn yo so af oc ka be tg sd gu am yi lo uz fo ht ps tk nn mt sa lb my bo tl ' +
    'mg as tt haw ln ha ba jw su yue'
  ).split(' '),
)

/** The object of a JSON text, or undefined for a text that is not JSON or has no object. */
function jsonObject(text: string): object | undefined {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return undefined
  }
  return typeof value === 'object' && value !== null ? value : undefined
}

/** The code of Whisper for a language tag, or undefined for a language that it does not know. */
function whisperLanguage(language: unknown): string | undefined {
  if (typeof language !== 'string' || !LANGUAGE.test(language)) return undefined
  // The model reads a language, not a region: `pt-BR` is `pt`.
  const base = language.split('-')[0]!.toLowerCase()
  return WHISPER_LANGUAGES.has(base) ? base : undefined
}

/** The language of a correct start frame, `null` for none, or undefined for a frame that is not one. */
function startLanguage(data: RawData, binary: boolean): string | null | undefined {
  if (binary) return undefined
  const frame = jsonObject(String(data))
  if (!frame) return undefined
  const { type, language } = frame as { type?: unknown; language?: unknown }
  if (type !== 'start') return undefined
  return language === undefined || language === null ? null : whisperLanguage(language)
}

/** A WAV file of 16-bit mono samples. A sample past -1 or 1 stays at the edge. */
export function encodeWav(samples: Float32Array, rate: number): Buffer {
  const wav = Buffer.alloc(44 + samples.length * 2)
  wav.write('RIFF', 0, 'ascii')
  wav.writeUInt32LE(36 + samples.length * 2, 4)
  wav.write('WAVEfmt ', 8, 'ascii')
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36, 'ascii')
  wav.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((sample, at) => {
    const edge = Math.max(-1, Math.min(1, sample))
    wav.writeInt16LE(Math.round(edge < 0 ? edge * 32_768 : edge * 32_767), 44 + at * 2)
  })
  return wav
}

/**
 * The body of a request as text, or undefined when it is longer than `most` bytes, or when the
 * page went away before the end of it.
 */
async function readBody(request: IncomingMessage, most: number): Promise<string | undefined> {
  const chunks: Buffer[] = []
  let size = 0
  try {
    for await (const chunk of request as AsyncIterable<Buffer>) {
      size += chunk.length
      if (size > most) return undefined
      chunks.push(chunk)
    }
  } catch {
    return undefined
  }
  return Buffer.concat(chunks).toString('utf8')
}

const isSpeakText = (text: unknown): text is string =>
  typeof text === 'string' && text.trim() !== '' && text.length <= SPEAK_MAX_CHARS

const isSpeed = (speed: unknown): speed is number =>
  typeof speed === 'number' && speed >= 0.5 && speed <= 2

/** The text and the voice of a request to `/speak`, or undefined for a wrong request. */
function speakRequest(body: string, voices: readonly string[]) {
  const value = jsonObject(body)
  if (!value) return undefined
  const { text, voice, speed = 1 } = value as { text?: unknown; voice?: unknown; speed?: unknown }
  if (!isSpeakText(text)) return undefined
  const name = voice ?? voices[0]
  if (typeof name !== 'string' || !voices.includes(name)) return undefined
  if (!isSpeed(speed)) return undefined
  return { text: text.trim(), voice: name, speed }
}

type WavOf = (text: string, voice: string, speed: number) => Promise<Buffer>

/** The WAV files of a voice: it reads one text at a time, and keeps the short texts. */
function voiceQueue(speaker: Speaker, preload: TranscribeOptions['preload']): WavOf {
  // The voice has a queue of its own: the transcripts of a call do not wait for it.
  let speaking: Promise<void> = Promise.resolve()
  /**
   * The WAV files of short texts. A page asks for the same short words ("Okay.") each time Talk
   * starts: from memory they cost no CPU, so the microphone of the page does not wait. The map has
   * at most SHORT_KEPT texts, so a page cannot fill the memory.
   */
  const short = new Map<string, Promise<Buffer>>()
  const render: WavOf = (text, voice, speed) => {
    const done = speaking.then(() => speaker.speak(text, voice, speed))
    speaking = done.then(
      () => undefined,
      () => undefined,
    )
    return done.then(({ samples, rate }) => encodeWav(samples, rate))
  }
  const wavOf: WavOf = (text, voice, speed) => {
    if (text.length > SHORT_TEXT) return render(text, voice, speed)
    const key = `${voice} ${speed} ${text}`
    const found = short.get(key)
    if (found) return found
    const made = render(text, voice, speed)
    if (short.size < SHORT_KEPT) {
      short.set(key, made)
      // A failure is not kept: the next request tries again.
      made.catch(() => short.delete(key))
    }
    return made
  }
  for (const word of preload ?? [])
    wavOf(word.text, word.voice, word.speed).catch((error: unknown) =>
      console.error('inlay-transcribe: a short word did not render', error),
    )
  return wavOf
}

/**
 * Answers a request that asks for no text: a page that is not on the list, the preflight of a
 * page, and a method that is not POST. Gives true when it answered.
 */
function answered(
  request: IncomingMessage,
  response: ServerResponse,
  allowed: (origin: string | undefined) => boolean,
): boolean {
  const origin = request.headers.origin
  if (!allowed(origin)) {
    response.writeHead(403).end()
    return true
  }
  response.setHeader('access-control-allow-origin', origin as string)
  response.setHeader('vary', 'origin')
  if (request.method === 'OPTIONS') {
    response.setHeader('access-control-allow-methods', 'POST')
    response.setHeader('access-control-allow-headers', 'content-type')
    response.writeHead(204).end()
    return true
  }
  if (request.method === 'POST') return false
  response.writeHead(405).end()
  return true
}

export function createTranscribeServer(options: TranscribeOptions): TranscribeServer {
  const allowed = options.allowed ?? allowedOrigin
  const most = options.connections ?? 24
  const perAddress = options.perAddress ?? 3
  /** The open connections of each address. */
  const open = new Map<string, number>()
  const addressOf = (request: IncomingMessage): string => {
    const header = request.headers['x-forwarded-for']
    const last = (Array.isArray(header) ? header.at(-1) : header)?.split(',').at(-1)?.trim()
    return (options.forwarded && last) || request.socket.remoteAddress || 'unknown'
  }
  const sessionMs = options.sessionMs ?? 4 * 60 * 60 * 1000
  // One model reads at a time: a second reader makes the two of them slow.
  let reading: Promise<void> = Promise.resolve()

  const wavOf = options.speaker && voiceQueue(options.speaker, options.preload)
  let waiting = 0

  const speak = async (
    request: IncomingMessage,
    response: ServerResponse,
    speaker: Speaker,
    wavOf: WavOf,
  ) => {
    if (answered(request, response, allowed)) return
    const body = await readBody(request, 8 * 1024)
    const asked = body === undefined ? undefined : speakRequest(body, speaker.voices)
    if (!asked) return void response.writeHead(400).end()
    if (waiting >= SPEAK_QUEUE) return void response.writeHead(503).end()
    waiting += 1
    try {
      const wav = await wavOf(asked.text, asked.voice, asked.speed)
      response.writeHead(200, { 'content-type': 'audio/wav', 'cache-control': 'no-store' })
      response.end(wav)
    } catch (error) {
      console.error('inlay-transcribe: the voice failed', error)
      response.writeHead(500).end()
    } finally {
      waiting -= 1
    }
  }

  const http = createServer((request, response) => {
    if (request.url === '/speak' && options.speaker && wavOf) {
      void speak(request, response, options.speaker, wavOf)
      return
    }
    const health = request.url === '/health'
    response.writeHead(health ? 200 : 404, { 'content-type': 'text/plain' }).end(health ? 'ok' : '')
  })
  const sockets = new WebSocketServer({
    server: http,
    // One piece of audio is 250 ms: some kilobytes.
    maxPayload: 256 * 1024,
    verifyClient: ({ origin, req }: { origin: string | undefined; req: IncomingMessage }) =>
      allowed(origin) &&
      sockets.clients.size < most &&
      (open.get(addressOf(req)) ?? 0) < perAddress,
  })

  sockets.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    const address = addressOf(request)
    open.set(address, (open.get(address) ?? 0) + 1)
    socket.once('close', () => {
      const left = (open.get(address) ?? 1) - 1
      if (left > 0) open.set(address, left)
      else open.delete(address)
    })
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
      const open = options.live?.(language)
      if (open) {
        const live = open(send, end)
        decoder = options.decode(audio => live.push(audio), end)
        socket.once('close', () => live.end())
        return
      }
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
