// The call that a meeting uses. The track, peer and link types come from `@dovetail-ts/call`
// (Dovetail ADR 0033). `CallLike` is the part of its `Call` that the meeting uses, so a test or a
// story can give a call in memory (ADR 0006). `tests/call-like.test.ts` checks that each `Call`
// is a `CallLike`. The import is a type import only: the addon has no runtime code of the package.
import type { CallPeer, LinkState, MediaTrackLike, RemoteTrack, TrackKind } from '@dovetail-ts/call'

/** The kinds of track of a call. A screen is a video track of its own kind. */
export type CallTrackKind = TrackKind

/** A media track. `MediaStreamTrack` of the browser fits. */
export type CallMediaTrack = MediaTrackLike

/** A track of an other peer. */
export type CallRemoteTrack = RemoteTrack

/** The state of the connection to one other peer. */
export type CallLinkState = LinkState

/** One other peer of the call. */
export type CallPeerLike = CallPeer

/**
 * The parts of a call that the meeting uses: `Call` of `@dovetail-ts/call`. The states of
 * `state.value` are `lobby`, `joining`, `connected`, `reconnecting` and `left`. `full` is true
 * when the call has more people than the transport takes (more than 4 in a mesh, DEC-4).
 */
export interface CallLike {
  readonly state: { readonly value: string }
  /** Why the call could not start, or undefined. */
  readonly error: string | undefined
  readonly full: boolean
  readonly peers: readonly CallPeerLike[]
  readonly remoteTracks: readonly CallRemoteTrack[]
  /** The local track of `kind`, or undefined. */
  local(kind: CallTrackKind): CallMediaTrack | undefined
  join(): void
  leave(): void
  publish(kind: CallTrackKind, track: CallMediaTrack): void
  replace(kind: CallTrackKind, track: CallMediaTrack): void
  unpublish(kind: CallTrackKind): void
  mute(kind: CallTrackKind, muted: boolean): void
  /** True when the track of `kind` is muted, or when there is no such track. */
  muted(kind: CallTrackKind): boolean
  /** Calls `listener` at each change of the state, the peers or the tracks. */
  subscribe(listener: () => void): () => void
}
