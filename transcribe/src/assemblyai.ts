// The live engine of AssemblyAI (Universal-Streaming, model `assemblyai-stt-3-7-realtime-agent`).
// The server sends the audio of the page on, with the key, so the key never reaches the browser.
// AssemblyAI decides the end of a turn from what the person said, not only from the silence.
import WebSocket from 'ws'
import type { LiveOpen } from './live.ts'

const URL = 'wss://streaming.assemblyai.com/v3/ws'

export interface AssemblyOptions {
  key: string
  /** The address of the service. Default: the global address of AssemblyAI. */
  url?: string
}

/** Mono samples at 16 kHz as 16-bit PCM, the encoding that the service reads. */
function pcm16(audio: Float32Array): Buffer {
  const bytes = Buffer.alloc(audio.length * 2)
  for (let index = 0; index < audio.length; index++) {
    const sample = Math.max(-1, Math.min(1, audio[index]!))
    bytes.writeInt16LE(Math.round(sample * 0x7fff), index * 2)
  }
  return bytes
}

/** Opens a session of AssemblyAI for each connection of a page. */
export function assemblyLive(options: AssemblyOptions): LiveOpen {
  return (said, failed) => {
    const params = new URLSearchParams({
      sample_rate: '16000',
      speech_model: 'assemblyai-stt-3-7-realtime-agent',
    })
    const socket = new WebSocket(`${options.url ?? URL}?${params}`, {
      headers: { Authorization: options.key },
    })
    // The audio before the session opens waits here: no word is lost.
    const waiting: Buffer[] = []
    let ended = false
    socket.on('open', () => {
      for (const bytes of waiting.splice(0)) socket.send(bytes)
    })
    socket.on('message', data => {
      let message: { type?: unknown; transcript?: unknown; end_of_turn?: unknown } | null
      try {
        message = JSON.parse(String(data)) as typeof message
      } catch {
        return
      }
      if (message?.type !== 'Turn' || typeof message.transcript !== 'string') return
      const text = message.transcript.trim()
      if (text !== '') said(text, message.end_of_turn === true)
    })
    const stop = () => {
      if (ended) return
      ended = true
      failed()
    }
    socket.on('close', stop)
    socket.on('error', error => {
      console.error('inlay-transcribe: AssemblyAI failed', error.message)
      stop()
    })
    socket.on('unexpected-response', (_request, response) => {
      console.error('inlay-transcribe: AssemblyAI refused the session', response.statusCode)
      socket.terminate()
    })
    return {
      push(audio) {
        const bytes = pcm16(audio)
        if (socket.readyState === WebSocket.OPEN) socket.send(bytes)
        else if (socket.readyState === WebSocket.CONNECTING) waiting.push(bytes)
      },
      end() {
        ended = true
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'Terminate' }))
          socket.close()
        } else socket.terminate()
      },
    }
  }
}
