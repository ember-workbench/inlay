// The intended match of `CallLike` and the `Call` of `@dovetail-ts/call` (ADR 0006).
//
// This test cannot import `@dovetail-ts/call`: the package is on an unpublished branch of
// Dovetail (`claude/webrtc`, commit 7b20f9d), and Inlay takes Dovetail from npm. So the class
// below is a copy of the public members of `Call` and of the types that they use, from
// `packages/call/src/call.ts`, `types.ts`, `mesh.ts` and `peer-link.ts` of that branch. When
// Dovetail publishes the package, a later slice replaces the copy with
// `expectTypeOf<Call>().toExtend<CallLike>()` on the real class.
// On 2026-12-14 the real `Call` of that branch, after the merge of Dovetail `main` (commit
// 63bca96), still extends `CallLike`. The copy below did not change.
import { describe, expectTypeOf, it } from 'vitest'
import type { CallLike, CallTrackKind } from '../src/call.ts'

// The copy of `@dovetail-ts/call` (types.ts, peer-link.ts, mesh.ts).
type TrackKind = 'audio' | 'video' | 'screen'
interface MediaTrackLike {
  readonly id: string
  readonly kind: string
  enabled: boolean
}
type LinkState = 'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed'
interface RemoteTrack {
  peer: string
  kind: TrackKind
  track: MediaTrackLike
}
interface CallPeer {
  peer: string
  session: string
  state: LinkState
}
/** `CallState` is a Switchyard `State`, an `Enum` of `@real-enums/core` with a `value`. */
declare class CallState extends String {
  readonly value: string
}

// The copy of the public members of `Call` (call.ts). The machine and the transport are left
// out: the meeting does not use them.
declare class DovetailCall {
  get state(): CallState
  get error(): string | undefined
  get full(): boolean
  get peers(): readonly CallPeer[]
  get remoteTracks(): readonly RemoteTrack[]
  local(kind: TrackKind): MediaTrackLike | undefined
  join(): void
  leave(): void
  publish(kind: TrackKind, track: MediaTrackLike): void
  replace(kind: TrackKind, track: MediaTrackLike): void
  unpublish(kind: TrackKind): void
  mute(kind: TrackKind, muted: boolean): void
  muted(kind: TrackKind): boolean
  subscribe(listener: () => void): () => void
}

describe('CallLike', () => {
  it('takes the Call of @dovetail-ts/call, as the copy of its public members has it', () => {
    expectTypeOf<DovetailCall>().toExtend<CallLike>()
  })

  it('has the track kinds of the call core', () => {
    expectTypeOf<CallTrackKind>().toEqualTypeOf<TrackKind>()
  })

  it('takes a MediaStreamTrack of the browser as a track', () => {
    expectTypeOf<MediaStreamTrack>().toExtend<Parameters<CallLike['publish']>[1]>()
  })
})
