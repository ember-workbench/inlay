// The decoder: `ffmpeg` reads the audio of the browser (WebM with Opus, or MP4 in Safari) and
// gives mono samples at 16 kHz.
import { spawn } from 'node:child_process'
import type { Decoder } from './server.ts'

/** The samples of one piece: 100 ms. */
const PIECE = 1600

export function ffmpegDecoder(onAudio: (audio: Float32Array) => void, onEnd: () => void): Decoder {
  const ffmpeg = spawn(
    'ffmpeg',
    ['-loglevel', 'error', '-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', '16000', 'pipe:1'],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  )
  let ended = false
  /** The bytes that are not a full piece yet. */
  let rest: Buffer = Buffer.alloc(0)
  ffmpeg.stdout.on('data', (chunk: Buffer) => {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk])
    const size = PIECE * 4
    let at = 0
    for (; at + size <= rest.length; at += size) {
      // A copy: the samples must start at a multiple of 4 bytes.
      const piece = new Float32Array(PIECE)
      Buffer.from(piece.buffer).set(rest.subarray(at, at + size))
      onAudio(piece)
    }
    rest = rest.subarray(at)
  })
  // The audio is not readable, or the image has no `ffmpeg`.
  const failed = () => {
    if (ended) return
    ended = true
    onEnd()
  }
  ffmpeg.on('error', failed)
  ffmpeg.on('close', failed)
  ffmpeg.stdin.on('error', failed)
  return {
    write(chunk) {
      if (!ended) ffmpeg.stdin.write(chunk)
    },
    end() {
      if (ended) return
      ended = true
      ffmpeg.kill()
    },
  }
}
