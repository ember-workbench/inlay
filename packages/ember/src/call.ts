// The call that a meeting uses. Its shape is a subset of `Call` of `@dovetail-ts/call` (Dovetail
// ADR 0033), so a Dovetail call is a `CallLike` with no import (ADR 0006). This addon does not
// depend on `@dovetail-ts/call`: the package is not published yet. `tests/call-like.test.ts`
// records the intended match.

/** The kinds of track of a call. A screen is a video track of its own kind. */
export type CallTrackKind = 'audio' | 'video' | 'screen'

/** A media track. `MediaStreamTrack` of the browser fits. */
export interface CallMediaTrack {
  readonly id: string
  readonly kind: string
  enabled: boolean
}

/** A track of an other peer. */
export interface CallRemoteTrack {
  /** The peer id of the other peer. */
  peer: string
  kind: CallTrackKind
  track: CallMediaTrack
}

/** The state of the connection to one other peer. */
export type CallLinkState =
  'new' | 'connecting' | 'connected' | 'disconnected' | 'failed' | 'closed'

/** One other peer of the call. */
export interface CallPeerLike {
  peer: string
  session: string
  state: CallLinkState
}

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
