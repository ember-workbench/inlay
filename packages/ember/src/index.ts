// @inlay-ts/ember: the Inlay components, on Joinery. Work items I6, I8 and I9 of docs/plan.md add
// `<Inlay::Outline>`, the slides and `<Inlay::Poll>`.
export { default as PresenceRing } from './components/inlay/presence-ring.gts'
export type { PresenceRingSignature } from './components/inlay/presence-ring.gts'
export { default as BoardCard } from './components/inlay/board-card.gts'
export type { BoardCardSignature } from './components/inlay/board-card.gts'
export { default as BoardLaneHeader } from './components/inlay/board-lane-header.gts'
export type { BoardLaneHeaderSignature } from './components/inlay/board-lane-header.gts'
export { boardCardOf, cardTags, dueText, initialsOf, safeColor, tagField } from './board.ts'
export type {
  BoardCardPerson,
  BoardCardProgress,
  BoardCardTag,
  BoardCardTone,
  BoardCardView,
  BoardPalette,
} from './board.ts'
export { default as Outline } from './components/inlay/outline.gts'
export type {
  OutlineAction,
  OutlineControls,
  OutlineSignature,
} from './components/inlay/outline.gts'
export { default as Poll } from './components/inlay/poll.gts'
export type { PollSignature } from './components/inlay/poll.gts'
export { PollDraft } from './poll-draft.ts'
export { default as Slides } from './components/inlay/slides.gts'
export type { SlidesControls, SlidesSignature } from './components/inlay/slides.gts'
export { default as Code } from './components/inlay/code.gts'
export type { CodeSignature } from './components/inlay/code.gts'
export { default as MapFollow } from './components/inlay/map-follow.gts'
export { default as MapTools } from './components/inlay/map-tools.gts'
export type { MapToolsSignature } from './components/inlay/map-tools.gts'
export type {
  MapPlace,
  PointerSource,
  MapFollowApi,
  MapFollowSignature,
  MapMoveEvent,
} from './components/inlay/map-follow.gts'
export { default as Drive } from './components/inlay/drive.gts'
export type { DriveSignature } from './components/inlay/drive.gts'
export { DEFAULT_DRIVE_KINDS, DEFAULT_DRIVE_TEXTS } from './drive.ts'
export type {
  DriveDocument,
  DriveEntry,
  DriveFolder,
  DriveKindTexts,
  DriveSource,
  DriveTexts,
} from './drive.ts'
export { default as BookingPage } from './components/inlay/booking-page.gts'
export type { BookingPageSignature } from './components/inlay/booking-page.gts'
export { DEFAULT_BOOKING_TEXTS, bookingTexts } from './booking.ts'
export type {
  BookingConfirmation,
  BookingPageClient,
  BookingPageSummary,
  BookingSlot,
  BookingTexts,
  BookingVisitor,
  BookingVisitorField,
} from './booking.ts'
export { FollowMachine, FollowState } from './follow.ts'
export { default as MeetingPrejoin } from './components/inlay/meeting-prejoin.gts'
export type { MeetingPrejoinSignature, PrejoinChoice } from './components/inlay/meeting-prejoin.gts'
export { default as MeetingCall } from './components/inlay/meeting-call.gts'
export { MeetingDeviceMenu, MeetingMoreMenu } from './components/inlay/meeting-call.gts'
export type {
  BackgroundModel,
  DeviceMenuChoice,
  DeviceMenuModel,
  MoreItem,
} from './components/inlay/meeting-call.gts'
export type {
  MeetingCallControls,
  MeetingCallNotice,
  MeetingCallNoticeKind,
  MeetingCallMark,
  PeerMedia,
  MeetingCallSignature,
} from './components/inlay/meeting-call.gts'
export { default as MeetingPanel } from './components/inlay/meeting-panel.gts'
export { remoteUnfurl } from './unfurl.ts'
export type { Unfurl } from './unfurl.ts'
export type { MeetingPanelSignature, MeetingPanelTab } from './components/inlay/meeting-panel.gts'
export { browserTranscriber, ensureBrowserTranscriber } from './browser-transcriber.ts'
export type { SpeechRecognitionLike } from './browser-transcriber.ts'
export {
  AVATAR_COLOURS,
  callStatus,
  callTiles,
  DEFAULT_MEETING_TEXTS,
  CAMERA_QUALITIES,
  DEFAULT_CAMERA_QUALITY,
  cameraSize,
  deviceOptions,
  initials,
  isCameraQuality,
  meetingTexts,
  REACTION_SYMBOLS,
  speakerTile,
} from './meeting.ts'
export type {
  CallStatus,
  CallTile,
  DeviceOption,
  MeetingDeviceInfo,
  MeetingDevices,
  MeetingTexts,
  TranscriberState,
} from './meeting.ts'
export type { VideoEffect, VideoEffectRun } from './video-effect.ts'
export type { ViewStore } from './view-store.ts'
export type {
  CallLike,
  CallLinkState,
  CallMediaTrack,
  CallPeerLike,
  CallRemoteTrack,
  CallTrackKind,
} from './call.ts'
export { default as MeetingSetup } from './components/inlay/meeting-setup.gts'
export type { MeetingSetupSignature } from './components/inlay/meeting-setup.gts'
export {
  ACME_LEGAL_LIVERY,
  DEFAULT_ITEM_MINUTES,
  DESIGN_ANSWERS,
  dropRoles,
  kindLabel,
  LIVERY_FONTS,
  LIVERY_RADII,
  liveryFont,
  liveryNote,
  liveryStyle,
  missingText,
  openRoom,
  readAnswer,
  roomWhen,
  SAMPLE_DROPS,
  ScriptedSetupAgent,
  SETUP_INTRO,
  SETUP_KINDS,
  SETUP_LENGTHS,
  SETUP_QUESTIONS,
  SETUP_READY,
  SETUP_ZONES,
  SetupDraft,
  setupWhen,
  textsFromDefault,
  TIDEWATER_LIVERY,
} from './setup.ts'
export type {
  AgendaFit,
  FoundFields,
  LibraryDocument,
  LiveryColour,
  MeetingPreset,
  OpenRoomOptions,
  ReadContext,
  SampleDrop,
  SetupAgendaItem,
  SetupAgent,
  SetupDocument,
  SetupEntry,
  SetupFill,
  SetupTopic,
} from './setup.ts'
export { default as MeetingHeader } from './components/inlay/meeting-header.gts'
export type { MeetingHeaderSignature } from './components/inlay/meeting-header.gts'
export { minutesLeft, startInstant } from './setup.ts'
export {
  agentDraftOf,
  applyAgentOp,
  mainColours,
  REMOTE_FALLBACK,
  REMOTE_INTRO,
  RemoteSetupAgent,
} from './remote-setup-agent.ts'
export type { RemoteSetupAgentOptions } from './remote-setup-agent.ts'
export { SetupVoice, VOICE_ERRORS } from './setup-voice.ts'
export { bestVoice, browserSpeaker, sentences, serverSpeaker } from './speakers.ts'
export type { ServerSpeakerOptions } from './speakers.ts'
export { audioMeter } from './audio-meter.ts'
export type { LevelMeter } from './audio-meter.ts'
export { Dictation } from './dictation.ts'
export type { DictationOptions, DictationState } from './dictation.ts'
export {
  SHARE_CODE,
  googleCalendarUrl,
  inviteDetails,
  inviteIcs,
  outlookCalendarUrl,
  shareUrl,
} from './invite.ts'
export type { Invite } from './invite.ts'
export type { SetupSpeaker, SetupVoiceOptions, VoiceState } from './setup-voice.ts'
