---
'@inlay-ts/ember': minor
---

`@inlay-ts/ember` now takes the types of the call from `@dovetail-ts/call` 2.3.0, an optional
peer dependency. `CallTrackKind`, `CallMediaTrack`, `CallRemoteTrack`, `CallLinkState` and
`CallPeerLike` are now aliases of `TrackKind`, `MediaTrackLike`, `RemoteTrack`, `LinkState` and
`CallPeer` of that package. The shapes did not change. `CallLike` did not change. Install
`@dovetail-ts/call` to use these types or a real call.
