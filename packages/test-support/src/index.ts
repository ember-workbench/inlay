// The harnesses of the Inlay components. Each component harness extends `InlayHarness`.
export { InlayHarness } from './inlay-harness'
export type { Paint, Tone } from './paint'
export { PresenceRingHarness } from './presence-ring'
export { OutlineHarness, OutlineItemHarness } from './outline'
export { PollHarness } from './poll'
export {
  MeetingCallHarness,
  MeetingHeaderHarness,
  MeetingPanelHarness,
  MeetingPrejoinHarness,
} from './meeting'
export { MeetingSetupHarness } from './meeting-setup'
export { SlidesHarness } from './slides'
export { CodeFilesHarness, CodeHarness } from './code'
export { MapHarness, MapToolsHarness } from './map'
export type { MapCamera, MapFeatureRow } from './map'
export { BoardCardHarness, BoardHarness, BoardLaneHarness, BoardLaneHeaderHarness } from './board'
export { FormAppHarness, FormHarness } from './form'
export { WhiteboardHarness } from './whiteboard'
export { DemoHarness } from './demo'
export { AppWindowHarness } from './app-window'
export { VersionsHarness } from './versions'
export { FormatToolbarHarness, RichTextHarness } from './rich-text'
export { SheetHarness } from './sheet'
export { ToolRowHarness } from './tool-row'
export { DriveHarness } from './drive'
export { BookingPageHarness } from './booking-page'
export type { BookingField, BookingLook } from './booking-page'
export {
  MeetPresentMenuHarness,
  MeetPresenterBarHarness,
  MeetStageHarness,
  MeetTakeOverHarness,
} from './meet-present'
