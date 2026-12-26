import { describe, expect, it } from 'vitest'
import {
  callStatus,
  cameraIsHeld,
  callTiles,
  DEFAULT_MEETING_TEXTS,
  deviceOptions,
  fillText,
  initials,
  isCameraQuality,
  meetingTexts,
  speakerTile,
} from '../src/meeting.ts'
import type { CallLike, CallMediaTrack, CallRemoteTrack, CallTrackKind } from '../src/call.ts'

const track = (id: string, kind = 'video'): CallMediaTrack => ({ id, kind, enabled: true })

/** A call with fixed peers and tracks. */
function call(
  options: {
    state?: string
    full?: boolean
    peers?: string[]
    remote?: CallRemoteTrack[]
    local?: Partial<Record<CallTrackKind, CallMediaTrack>>
  } = {},
): CallLike {
  const local = options.local ?? {}
  return {
    state: { value: options.state ?? 'connected' },
    error: undefined,
    full: options.full ?? false,
    peers: (options.peers ?? []).map(peer => ({ peer, session: `s-${peer}`, state: 'connected' })),
    remoteTracks: options.remote ?? [],
    local: kind => local[kind],
    join() {},
    leave() {},
    publish() {},
    replace() {},
    unpublish() {},
    mute() {},
    muted: kind => !(local[kind]?.enabled ?? false),
    subscribe: () => () => {},
  }
}

describe('the meeting texts (DEC-9)', () => {
  it('give the default texts with the texts of the host in their place', () => {
    const texts = meetingTexts({ leave: 'Quitter' })
    expect(texts.leave).toBe('Quitter')
    expect(texts.join).toBe(DEFAULT_MEETING_TEXTS.join)
  })

  it('put each value in its place as text, and keep an unknown name', () => {
    expect(fillText('{name} (you)', { name: '<b>Ana</b>' })).toBe('<b>Ana</b> (you)')
    expect(fillText('{name} {other}', { name: 'Ana' })).toBe('Ana {other}')
  })

  it('name no Google service and no brand', () => {
    const all = Object.values(DEFAULT_MEETING_TEXTS).join(' ')
    expect(all).not.toMatch(/google|meet\b|workbench/i)
  })
})

describe('callStatus', () => {
  it('is full when the mesh is full, and the state of the call otherwise', () => {
    expect(callStatus(call({ full: true }))).toBe('full')
    expect(callStatus(call({ state: 'reconnecting' }))).toBe('reconnecting')
    expect(callStatus(call({ state: 'left' }))).toBe('left')
    expect(callStatus(call({ state: 'something new' }))).toBe('joining')
  })
})

describe('callTiles', () => {
  it('give one tile for the user and one for each other peer, with their tracks', () => {
    const tiles = callTiles(
      call({
        peers: ['ben', 'chi'],
        remote: [
          { peer: 'ben', kind: 'video', track: track('ben-cam') },
          { peer: 'ben', kind: 'audio', track: track('ben-mic', 'audio') },
          { peer: 'chi', kind: 'screen', track: track('chi-screen') },
        ],
        local: { video: track('my-cam'), audio: track('my-mic', 'audio') },
      }),
      { name: 'Ana', nameOf: peer => peer.toUpperCase() },
    )
    expect(
      tiles.map(tile => [tile.id, tile.name, tile.local, tile.video?.id, tile.screen?.id]),
    ).toEqual([
      ['local', 'Ana', true, 'my-cam', undefined],
      ['ben', 'BEN', false, 'ben-cam', undefined],
      ['chi', 'CHI', false, undefined, 'chi-screen'],
    ])
    expect(tiles[1]?.audio?.id).toBe('ben-mic')
    expect(tiles[0]?.audio).toBeUndefined()
  })

  it('give no video for a local camera that is off, and a tile for a peer with tracks only', () => {
    const camera = { ...track('my-cam'), enabled: false }
    const tiles = callTiles(
      call({
        remote: [{ peer: 'dan', kind: 'video', track: track('dan-cam') }],
        local: { video: camera },
      }),
      { name: 'Ana' },
    )
    expect(tiles.map(tile => [tile.id, tile.name, tile.video?.id])).toEqual([
      ['local', 'Ana', undefined],
      ['dan', 'dan', 'dan-cam'],
    ])
  })
})

describe('speakerTile', () => {
  it('is the tile that shares a screen, else the first other person, else the user', () => {
    const local = { id: 'local', name: 'Ana', local: true }
    const ben = { id: 'ben', name: 'Ben', local: false }
    const chi = { id: 'chi', name: 'Chi', local: false, screen: track('s') }
    expect(speakerTile([local, ben, chi])?.id).toBe('chi')
    expect(speakerTile([local, ben])?.id).toBe('ben')
    expect(speakerTile([local])?.id).toBe('local')
    expect(speakerTile([])).toBeUndefined()
  })

  it('is the pinned tile first, then a screen share, then the other person who spoke last', () => {
    const local = { id: 'local', name: 'Ana', local: true }
    const ben = { id: 'ben', name: 'Ben', local: false }
    const chi = { id: 'chi', name: 'Chi', local: false }
    const dan = { id: 'dan', name: 'Dan', local: false, screen: track('s') }
    expect(speakerTile([local, ben, chi], { speaker: 'chi' })?.id).toBe('chi')
    expect(speakerTile([local, ben, chi, dan], { speaker: 'chi' })?.id).toBe('dan')
    expect(speakerTile([local, ben, chi, dan], { pinned: 'ben', speaker: 'chi' })?.id).toBe('ben')
    // The user can pin the own tile. The speech of the user does not make the own tile large.
    expect(speakerTile([local, ben], { pinned: 'local' })?.id).toBe('local')
    expect(speakerTile([local, ben, chi], { speaker: 'local' })?.id).toBe('ben')
    // A pin or a speaker that is not in the call has no effect.
    expect(speakerTile([local, ben], { pinned: 'gone', speaker: 'gone' })?.id).toBe('ben')
  })
})

describe('deviceOptions', () => {
  it('list the devices of one kind, with a name for a device that has no label', () => {
    const devices = [
      { deviceId: 'c1', kind: 'videoinput', label: 'Front camera' },
      { deviceId: 'm1', kind: 'audioinput', label: '' },
      { deviceId: 'c2', kind: 'videoinput', label: '' },
      { deviceId: 'o1', kind: 'audiooutput', label: 'Speakers' },
    ]
    expect(deviceOptions(devices, 'videoinput', 'Camera {number}')).toEqual([
      { id: 'c1', label: 'Front camera' },
      { id: 'c2', label: 'Camera 2' },
    ])
    expect(deviceOptions(devices, 'audioinput', 'Microphone {number}')).toEqual([
      { id: 'm1', label: 'Microphone 1' },
    ])
  })
})

describe('initials', () => {
  it('give up to two letters of a name', () => {
    expect(initials('Ana Lima')).toBe('AL')
    expect(initials('ben')).toBe('B')
    expect(initials('  ')).toBe('?')
    expect(initials('🚀 Rocket')).toBe('🚀R')
  })
})

describe('cameraIsHeld', () => {
  const camera = (now: [number, number], most?: [number, number]) => ({
    getSettings: () => ({ width: now[0], height: now[1] }),
    ...(most
      ? { getCapabilities: () => ({ width: { max: most[0] }, height: { max: most[1] } }) }
      : {}),
  })

  it('is true when the camera can give the quality and gives a smaller picture', () => {
    // Chrome gives 640 by 480 while a different tab has the camera at 360p.
    expect(cameraIsHeld(camera([640, 480], [1920, 1080]), '720')).toBe(true)
    expect(cameraIsHeld(camera([1280, 720], [1920, 1080]), '1080')).toBe(true)
  })

  it('is false when the camera gives the quality or more', () => {
    expect(cameraIsHeld(camera([1280, 720], [1920, 1080]), '720')).toBe(false)
    expect(cameraIsHeld(camera([640, 480], [1920, 1080]), '360')).toBe(false)
  })

  it('is false for a camera that cannot give the quality', () => {
    expect(cameraIsHeld(camera([1280, 720], [1280, 720]), '1080')).toBe(false)
  })

  it('compares the long sides and the short sides, for a phone that is upright', () => {
    expect(cameraIsHeld(camera([720, 1280], [1080, 1920]), '720')).toBe(false)
    expect(cameraIsHeld(camera([480, 640], [1080, 1920]), '720')).toBe(true)
  })

  it('is false when the browser does not say what the camera can give, or its size', () => {
    expect(cameraIsHeld(camera([640, 480]), '720')).toBe(false)
    const none = { getSettings: () => ({}), getCapabilities: () => ({}) }
    expect(cameraIsHeld(none, '720')).toBe(false)
    expect(cameraIsHeld(undefined, '720')).toBe(false)
  })
})

describe('isCameraQuality', () => {
  it('takes the qualities of the list only', () => {
    expect(['360', '720', '1080'].every(isCameraQuality)).toBe(true)
    for (const other of ['constructor', 'toString', '4k', 720, undefined])
      expect(isCameraQuality(other), String(other)).toBe(false)
  })
})
