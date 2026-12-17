// The match of `CallLike` and the real `Call` of `@dovetail-ts/call` (ADR 0006). The meeting
// components take a `CallLike`, so a test or a story can give a call in memory. This test makes
// sure that each `Call` of Dovetail is also a `CallLike`.
import { describe, expectTypeOf, it } from 'vitest'
import type {
  Call,
  CallPeer,
  LinkState,
  MediaTrackLike,
  RemoteTrack,
  TrackKind,
} from '@dovetail-ts/call'
import type {
  CallLike,
  CallLinkState,
  CallMediaTrack,
  CallPeerLike,
  CallRemoteTrack,
  CallTrackKind,
} from '../src/call.ts'

describe('CallLike', () => {
  it('takes the Call of @dovetail-ts/call', () => {
    expectTypeOf<Call>().toExtend<CallLike>()
  })

  it('uses the types of @dovetail-ts/call', () => {
    expectTypeOf<CallTrackKind>().toEqualTypeOf<TrackKind>()
    expectTypeOf<CallMediaTrack>().toEqualTypeOf<MediaTrackLike>()
    expectTypeOf<CallRemoteTrack>().toEqualTypeOf<RemoteTrack>()
    expectTypeOf<CallPeerLike>().toEqualTypeOf<CallPeer>()
    expectTypeOf<CallLinkState>().toEqualTypeOf<LinkState>()
  })

  it('takes a MediaStreamTrack of the browser as a track', () => {
    expectTypeOf<MediaStreamTrack>().toExtend<Parameters<CallLike['publish']>[1]>()
  })
})
