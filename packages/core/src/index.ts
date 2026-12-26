// @inlay-ts/core: records with a string rank, the tree read rule, the kinds and presence, on
// structural types. It has no runtime dependency.
export { CapabilityError, createDoc, KIND_VERSION, KindError, KINDS, META, openDoc } from './kinds'
export type { Kind, KindHandle, KindModels } from './kinds'
export {
  changedIds,
  deleteFields,
  fieldKey,
  fieldKeyParts,
  getWithFields,
  withFields,
  writeField,
  writtenFields,
} from './fields'
export { CodeFiles, fileName } from './code-files'
export type { CodeFile, CodeFilesHandle } from './code-files'
export { FORM_QUESTIONS, FormQuestions, QUESTION_TYPES } from './form'
export type { Answer, Question, QuestionOption, QuestionType } from './form'
export { RecordHistory } from './history'
export type { RecordHistoryChange, RecordHistoryOptions } from './history'
export { firstLink, linkParts, parseLinkPreview } from './links'
export type { LinkPreview, TextPart } from './links'
export type { JsonObject, JsonValue, RecordMap } from './map'
export {
  CHAT_LIMIT,
  Meeting,
  MEETING_MAPS,
  PERSON_COLOURS,
  REACTION_MS,
  REACTIONS,
  REQUEST_TYPES,
  TRANSCRIPT_LIMIT,
} from './meeting'
export type {
  AgendaItem,
  ChatMessage,
  MeetingDocument,
  MeetingHandle,
  MeetingInfo,
  MeetingTime,
  MeetingRequest,
  MeetingRequestType,
  MeetingRole,
  Presentation,
  RaisedHand,
  Reaction,
  ReactionId,
  TranscriptLine,
} from './meeting'
export { MemoryAwareness, MemoryMap } from './memory'
export { Poll } from './poll'
export type {
  PollCreator,
  PollHandle,
  PollOption,
  PollSettings,
  PollState,
  PollTurnout,
} from './poll'
export {
  FALLBACK_COLOR,
  cursors,
  peopleHere,
  selections,
  setCursor,
  setSelection,
  setView,
  setWriting,
  views,
  writers,
} from './presence'
export type { Cursor, CursorPoint, Peer, PeerUser, PresenceAwareness, Selection } from './presence'
export { compareRanks, isRank, rankBetween } from './rank'
export { slideField } from './slides'
export { Records, records } from './records'
export {
  createTranscriber,
  registerTranscriber,
  remoteTranscriber,
  transcriberAudio,
  TRANSCRIBERS,
} from './transcriber'
export type {
  AudioPlace,
  RemoteDeps,
  RemoteRecorder,
  RemoteSocket,
  Transcriber,
  TranscriberAdapter,
  TranscriptionConfig,
  TranscriptText,
} from './transcriber'
export type { DocRecord, NewRecord, Place } from './records'
export {
  colourRoles,
  CONTRAST_LIMIT,
  contrast,
  DEFAULT_LIVERY,
  hasDefaultLook,
  hexColour,
  luminance,
  mixColours,
  proposeLivery,
  ROOM_BRAND_LIMIT,
  ROOM_FONTS,
  ROOM_RADII,
  roomLivery,
  roomLiveryValue,
  tenantOf,
  themeFile,
  themeVariables,
} from './livery'
export type { Livery, LiveryDrop, LiveryProposal, RoomLiveryValue } from './livery'
export {
  AGENT_IMAGE_TYPES,
  AGENT_LIMITS,
  AgentProtocolError,
  applySetupOp,
  emptyAgentDraft,
  missingFields,
  parseAgentDraft,
  parseAgentEvent,
  parseAgentTurn,
  parseSetupOp,
  publicSiteAddress,
  SETUP_DOCUMENT_KINDS,
  SETUP_ZONES,
} from './setup-agent'
export { browserZone, isTimeZone, timeZone, timeZones, zoneShort } from './zones'
export type { TimeZone } from './zones'
export type {
  AgentDocument,
  AgentDraft,
  AgentEvent,
  AgentImage,
  AgentImageType,
  AgentLibraryDocument,
  AgentMessage,
  AgentTurn,
  MissingField,
  SetupDocumentKind,
  SetupOp,
} from './setup-agent'
