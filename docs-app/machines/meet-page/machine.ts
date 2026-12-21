// Meet page: the Switchyard model. Each state value and each event method has a JSDoc line: the
// design page shows it as the note of the state and the reason of the transition.
//
// A listener of an emit runs in the body of the transition, before the state changes. So an emit
// carries the new value (`{ muted: true }`) when the listener needs it.
//
// Each event changes one region. A region that must follow a different region uses `@always`
// with a guard, so the body of each event runs one time and emits its work one time.
import { Machine, State, always, onEntry, region, transition } from '@switchyard-ts/core'
import type { MeetingPreset } from '@inlay-ts/ember'

/** Which screen the page shows: from no room, through the join screen and the call, to the end. */
export class Page extends State {
  declare private readonly brand: never
  /** The page has no room. It shows Start a room and Set up a meeting. */
  static Home = Page.of('home')
  /** The setup page: the person gives the name, the time, the agenda, the documents and the livery. */
  static Setup = Page.of('setup')
  /** The join screen: the person checks the camera and the microphone, and gives a name. */
  static Check = Page.of('check')
  /** The person pressed Join now. The call did not connect yet. */
  static Joining = Page.of('joining')
  /** The person is in the call. The mode decides the layout. */
  static Connected = Page.of('connected')
  /** The connection dropped. The call tries again, and the tiles stay. */
  static Reconnecting = Page.of('reconnecting')
  /** The person left the call. The page offers Join again and Start a new room. */
  static Left = Page.of('left')
  /** The call ended by itself: the relay gave no call to this page. The page offers Join again. */
  static Unavailable = Page.of('unavailable')
  /** The call has 4 people, so it took no more. The page offers Try again. */
  static Full = Page.of('full')
}

/** The meeting document of the room on the relay: the chat, the hands, the agenda and the documents. */
export class MeetingDoc extends State {
  declare private readonly brand: never
  /** The page has no room, so it has no meeting. */
  static Closed = MeetingDoc.of('closed')
  /** The page asked the relay for the meeting of the room. */
  static Opening = MeetingDoc.of('opening')
  /** The relay gave the meeting. The panel and the workspace can show. */
  static Ready = MeetingDoc.of('ready')
  /** The relay gave no meeting. The call still works. The panel and the workspace are locked. */
  static Unavailable = MeetingDoc.of('unavailable')
}

/** The layout of the call. The link of the page keeps it. */
export class Mode extends State {
  declare private readonly brand: never
  /** The call only: a tile for each person. The count of columns follows the count of people. */
  static Grid = Mode.of('grid')
  /** One person large, the others in a strip, and the panel beside the call. */
  static Stage = Mode.of('stage')
  /** A document of the meeting as the main part, with the call and the panel in a column. */
  static Workspace = Mode.of('workspace')
}

/** The meeting panel. The Chat control opens and closes it in each mode. */
export class Panel extends State {
  declare private readonly brand: never
  /** The call has all the room. */
  static Closed = Panel.of('closed')
  /** The panel shows beside the call. In a narrow window it is a sheet above the controls. */
  static Open = Panel.of('open')
}

/** The menu that is open on the page. One menu is open at a time, and each one closes the same way. */
export class Menu extends State {
  declare private readonly brand: never
  /** No menu is open. */
  static Closed = Menu.of('closed')
  /** The reactions show at the React control. */
  static Reactions = Menu.of('reactions')
  /** The kinds of document show at the New document control. */
  static Start = Menu.of('start')
  /** The options of the call show at the More control. */
  static More = Menu.of('more')
}

/** The display mode of the page. The page follows the system until the person makes a choice. */
export class Scheme extends State {
  declare private readonly brand: never
  /** The page has the dark colours. */
  static Dark = Scheme.of('dark')
  /** The page has the light colours. */
  static Light = Scheme.of('light')
}

/** A host presents a document of the meeting. */
export class Presenter extends State {
  declare private readonly brand: never
  /** Nobody presents, or the person closed the notice. */
  static None = Presenter.of('none')
  /** The page shows who presents, with a Follow button. */
  static Offered = Presenter.of('offered')
  /** The workspace shows the document of the host and follows its view. */
  static Following = Presenter.of('following')
}

/** The screen share. A share makes the spotlight: the screen is large and the people are a strip. */
export class Screen extends State {
  declare private readonly brand: never
  /** Nobody shares a screen. */
  static None = Screen.of('none')
  /** The browser asks the person which screen to share. */
  static Asking = Screen.of('asking')
  /** The person shares a screen. */
  static Mine = Screen.of('mine')
  /** An other person shares a screen. */
  static Theirs = Screen.of('theirs')
  /** The share did not start. The page says so until the next try. */
  static Refused = Screen.of('refused')
}

/** The microphone of the person. */
export class Microphone extends State {
  declare private readonly brand: never
  /** The page did not ask for the microphone, or it stopped the track. */
  static Idle = Microphone.of('idle')
  /** The page asked the browser for the microphone. */
  static Asking = Microphone.of('asking')
  /** The other people hear the person. */
  static On = Microphone.of('on')
  /** The track is muted. */
  static Muted = Microphone.of('muted')
  /** The browser gave no microphone. The person can join without it. */
  static Blocked = Microphone.of('blocked')
}

/** The camera of the person. */
export class Camera extends State {
  declare private readonly brand: never
  /** The page did not ask for the camera, or it stopped the track. */
  static Idle = Camera.of('idle')
  /** The page asked the browser for the camera. */
  static Asking = Camera.of('asking')
  /** The other people see the person. */
  static On = Camera.of('on')
  /** The camera is off. The tile shows the initials of the person. */
  static Off = Camera.of('off')
  /** The browser gave no camera. The person can join without it. */
  static Blocked = Camera.of('blocked')
}

/** A request of a host to this person to mute. The server does not enforce it yet (WI-B3). */
export class MuteRequest extends State {
  declare private readonly brand: never
  /** No request waits. */
  static None = MuteRequest.of('none')
  /** The page shows the request, with Mute now and Dismiss. */
  static Asked = MuteRequest.of('asked')
}

/** The document that the workspace shows. */
export class Document extends State {
  declare private readonly brand: never
  /** No document is open. The workspace offers New board and New slides. */
  static None = Document.of('none')
  /** The page asked the relay for the document. */
  static Opening = Document.of('opening')
  /** The workspace shows the document. */
  static Open = Document.of('open')
  /** The relay did not give the document. A room has up to 16 documents. */
  static Failed = Document.of('failed')
}

/** The feedback of Copy link. */
export class Link extends State {
  declare private readonly brand: never
  /** The button says Copy link. */
  static Idle = Link.of('idle')
  /** The clipboard has the link. The button says Copied. */
  static Copied = Link.of('copied')
  /** The browser refused the clipboard. The link stays in view, to copy by hand. */
  static Failed = Link.of('failed')
}

/** The short link of the room (`/kqz-mwtr-pfa`), which the relay makes. */
export class ShareLink extends State {
  declare private readonly brand: never
  /** The room has no short link yet. The page shows the long link. */
  static None = ShareLink.of('none')
  /** The page asked the relay for the short link of the room. */
  static Making = ShareLink.of('making')
  /** The page has the short link. Copy, Share and the calendar use it. */
  static Ready = ShareLink.of('ready')
  /** The relay made no short link. The long link stays in view, and the page can ask again. */
  static Failed = ShareLink.of('failed')
  /** The page opened with a short link that the relay does not know. */
  static Unknown = ShareLink.of('unknown')
}

/** The share sheet: the link, the calendar and Share, after Open the room or from the call. */
export class ShareSheet extends State {
  declare private readonly brand: never
  /** The sheet is not in view. */
  static Closed = ShareSheet.of('closed')
  /** The sheet is in view over the page. */
  static Open = ShareSheet.of('open')
}

/** The tab of the panel that a button of the grid opens. */
export type PanelTab = 'chat' | 'people'

/**
 * The meet page. It emits the work of the page (`joinCall`, `openMeeting`, `askScreen`). The
 * call, the relay and the browser send each result as an event.
 *
 * The machine is local state of one browser. The chat, the hands and the documents are in the
 * meeting document, not here. The camera and microphone menus are in `<MeetingPrejoin>`.
 */
export class MeetMachine extends Machine<{
  page: Page
  meeting: MeetingDoc
  mode: Mode
  panel: Panel
  menu: Menu
  scheme: Scheme
  presenter: Presenter
  screen: Screen
  microphone: Microphone
  camera: Camera
  muteRequest: MuteRequest
  document: Document
  link: Link
  shareLink: ShareLink
  shareSheet: ShareSheet
}> {
  @region(Page) declare page: Page
  @region(MeetingDoc) declare meeting: MeetingDoc
  @region(Mode) declare mode: Mode
  @region(Panel) declare panel: Panel
  @region(Menu) declare menu: Menu
  @region(Scheme) declare scheme: Scheme
  @region(Presenter) declare presenter: Presenter
  @region(Screen) declare screen: Screen
  @region(Microphone) declare microphone: Microphone
  @region(Camera) declare camera: Camera
  @region(MuteRequest) declare muteRequest: MuteRequest
  @region(Document) declare document: Document
  @region(Link) declare link: Link
  @region(ShareLink) declare shareLink: ShareLink
  @region(ShareSheet) declare shareSheet: ShareSheet

  /** The code of the short link of the room, when the page has it. */
  code: string | null = null

  /** The name of the person, from the join screen. */
  name = 'Guest'
  /** The count of people in the call, with this person. */
  people = 1
  /** The picture quality of the camera: the height of the picture. */
  quality = '720'
  /** The kind of document that the person makes. */
  documentKind = 'board'
  /** The tab that the drawer shows. */
  panelTab: PanelTab = 'chat'
  /** The stage or the workspace started, and the panel did not open for it yet. */
  panelAuto = false
  /** The window is narrow (a phone): the panel is a sheet, and it opens only on a click. */
  narrow = false
  /** The name of the host who presents, or null. */
  presenterName: string | null = null
  /** The title of the document that the host presents. */
  presentedTitle = ''
  /** The setup that the page writes into the new room, until the relay gives its meeting. */
  preset: MeetingPreset | null = null

  // ------------------------------------------------------------------ guards and values

  /** The person is in the call, or the call connects. */
  get inCall(): boolean {
    return (
      this.matches(Page.Joining) || this.matches(Page.Connected) || this.matches(Page.Reconnecting)
    )
  }

  /** The page has no reason to keep a camera: no room, or the person left, or the call was full. */
  get needsNoDevices(): boolean {
    return (
      this.matches(Page.Home) ||
      this.matches(Page.Setup) ||
      this.matches(Page.Left) ||
      this.matches(Page.Unavailable) ||
      this.matches(Page.Full)
    )
  }

  /** The join screen shows. */
  get atCheck(): boolean {
    return this.matches(Page.Check)
  }

  /** The relay gave the meeting. */
  get hasMeeting(): boolean {
    return this.matches(MeetingDoc.Ready)
  }

  /** The relay gave no meeting, so the panel is locked. */
  get panelLocked(): boolean {
    return this.matches(MeetingDoc.Unavailable)
  }

  /** The workspace needs the meeting. It stays open while the relay still answers. */
  get workspaceOpen(): boolean {
    return !this.matches(MeetingDoc.Unavailable)
  }

  /** The page is in the grid mode, where the panel is a drawer. */
  get isGrid(): boolean {
    return this.matches(Mode.Grid)
  }

  /** No drawer and no menu is the top layer, so Esc can close the notice of the presenter. */
  get noDrawer(): boolean {
    return this.menuClosed && !(this.matches(Panel.Open) && this.matches(Mode.Grid))
  }

  /** No menu is open. */
  get menuClosed(): boolean {
    return this.matches(Menu.Closed)
  }

  /** The stage or the workspace started in a wide window, where the panel shows beside the call. */
  get panelWanted(): boolean {
    return this.panelAuto && this.hasMeeting && !this.narrow && !this.isGrid
  }

  /** The page makes a document now. */
  get makesDocument(): boolean {
    return this.matches(Document.Opening)
  }

  /** The page is not in the workspace, so it cannot follow a presenter. */
  get outOfWorkspace(): boolean {
    return !this.matches(Mode.Workspace)
  }

  /** The notice of the presenter shows. */
  get followOffered(): boolean {
    return this.matches(Presenter.Offered)
  }

  /** The largest count of columns of the grid: as many columns as rows, or one more. */
  get columns(): number {
    return Math.max(1, Math.ceil(Math.sqrt(this.people)))
  }

  // ------------------------------------------------------------------ the room

  /** The person starts a room: the page makes it and shows the join screen. */
  @transition({ from: [Page.Home, Page.Left, Page.Unavailable, Page.Full], to: Page.Check })
  startRoom() {
    this.preset = null
    this.emit(this.makeRoom)
    this.emit(this.askDevices)
  }

  /** The person sets up a meeting before the room opens. The page shows the setup page. */
  @transition({ from: Page.Home, to: Page.Setup })
  setUp() {}

  /** The person goes back from the setup page. Nothing of the setup stays. */
  @transition({ from: Page.Setup, to: Page.Home })
  closeSetup() {}

  /**
   * The person opens the room of the setup: the page makes the room and shows the join screen.
   * The page writes the setup into the meeting of the room when the relay gives it.
   */
  @transition({ from: Page.Setup, to: Page.Check })
  openSetupRoom(preset: MeetingPreset) {
    this.preset = preset
    this.emit(this.makeRoom)
    this.emit(this.askDevices)
  }

  /** The page loaded with a room in its link, so it shows the join screen of that room. */
  @transition({ from: Page.Home, to: Page.Check })
  openLink() {
    this.emit(this.askDevices)
  }

  /** The link has a new room, so the page opens the meeting of that room on the relay. */
  @transition({
    from: [MeetingDoc.Closed, MeetingDoc.Opening, MeetingDoc.Ready, MeetingDoc.Unavailable],
    to: MeetingDoc.Opening,
  })
  roomChanged() {
    this.emit(this.openMeeting)
  }

  /** The relay gave the meeting, with the setup in it. The panel and the workspace can show. */
  @transition({ from: MeetingDoc.Opening, to: MeetingDoc.Ready })
  meetingOpened() {
    this.preset = null
  }

  /** The relay gave no meeting. The call still works, and the page offers Retry. */
  @transition({ from: MeetingDoc.Opening, to: MeetingDoc.Unavailable })
  meetingFailed() {}

  /** The person asks the relay for the meeting again. */
  @transition({ from: MeetingDoc.Unavailable, to: MeetingDoc.Opening })
  retryMeeting() {
    this.emit(this.openMeeting)
  }

  /** The person copies the link of the room. */
  @transition({ from: [Link.Idle, Link.Copied, Link.Failed], to: Link.Idle })
  copyLink() {
    this.emit(this.writeLink)
  }

  /** The clipboard has the link. */
  @transition({ from: Link.Idle, to: Link.Copied })
  linkCopied() {}

  /** The browser refused the clipboard. The person copies the link by hand. */
  @transition({ from: Link.Idle, to: Link.Failed })
  copyFailed() {}

  // ------------------------------------------------------------------ the short link and the share sheet

  /** The room is open, so the page asks the relay for its short link. */
  @transition({ from: [ShareLink.None, ShareLink.Failed], to: ShareLink.Making })
  makeShareLink() {
    this.emit(this.createCode)
  }

  /** The relay gave the short link of the room. */
  @transition({ from: ShareLink.Making, to: ShareLink.Ready })
  shareLinkMade(code: string) {
    this.code = code
  }

  /** The relay made no short link. The long link stays in view. */
  @transition({ from: ShareLink.Making, to: ShareLink.Failed })
  shareLinkFailed() {}

  /** The page opened with a short link, and the relay gave its room. */
  @transition({ from: ShareLink.None, to: ShareLink.Ready })
  linkResolved(code: string) {
    this.code = code
  }

  /** The page opened with a short link that the relay does not know. */
  @transition({ from: ShareLink.None, to: ShareLink.Unknown })
  linkUnknown() {}

  /** The page moved to a new room, so the short link of the old room goes. */
  @transition({
    from: [ShareLink.Making, ShareLink.Ready, ShareLink.Failed],
    to: ShareLink.None,
  })
  forgetShareLink() {
    this.code = null
  }

  /** The person opens the share sheet: after Open the room, or with Share in the call. */
  @transition({ from: ShareSheet.Closed, to: ShareSheet.Open })
  openShareSheet() {}

  /** The person closes the share sheet, or goes to the room. */
  @transition({ from: ShareSheet.Open, to: ShareSheet.Closed })
  closeShareSheet() {}

  // ------------------------------------------------------------------ the join screen and the call

  /** The person joins: the page publishes the tracks of the join screen and joins the call. */
  @transition({ from: Page.Check, to: Page.Joining })
  join(name: string) {
    this.name = name || 'Guest'
    this.emit(this.joinCall)
  }

  /**
   * The person chooses a picture quality, on the join screen or in the call. The camera changes
   * its picture size, and the call goes on.
   */
  @transition({ from: [Page.Check, Page.Connected] })
  chooseQuality(quality: string) {
    this.quality = quality
    this.emit(this.applyQuality, { quality })
  }

  /** The call connected, at the join or after a dropped connection. */
  @transition({ from: [Page.Joining, Page.Reconnecting], to: Page.Connected })
  callConnected() {}

  /** The connection dropped. The call tries again by itself. */
  @transition({ from: Page.Connected, to: Page.Reconnecting })
  connectionDropped() {}

  /** The call has 4 people. The page leaves it and says that the meeting is full. */
  @transition({ from: [Page.Joining, Page.Connected], to: Page.Full })
  callFull() {
    this.people = 1
    this.emit(this.leaveCall)
  }

  /** The person leaves the call. The camera, the microphone and the share stop. */
  @transition({ from: [Page.Joining, Page.Connected, Page.Reconnecting], to: Page.Left })
  leave() {
    this.people = 1
    this.emit(this.leaveCall)
  }

  /** The call ended by itself: the relay gives no call signals to this page. */
  @transition({ from: [Page.Joining, Page.Connected, Page.Reconnecting], to: Page.Unavailable })
  callEnded() {
    this.people = 1
    this.emit(this.leaveCall)
  }

  /** The person wants the same room again, so the join screen comes back. */
  @transition({ from: [Page.Left, Page.Unavailable], to: Page.Check })
  joinAgain() {
    this.emit(this.askDevices)
  }

  /** The person tries the full meeting again, so the join screen comes back. */
  @transition({ from: Page.Full, to: Page.Check })
  tryAgain() {
    this.emit(this.askDevices)
  }

  /** An other person joined. The grid has one more tile, and possibly one more column. */
  @transition({ from: [Page.Connected, Page.Reconnecting] })
  personJoined() {
    this.people++
  }

  /** An other person left. The grid has one tile less. */
  @transition({ from: [Page.Connected, Page.Reconnecting] })
  personLeft() {
    this.people = Math.max(1, this.people - 1)
  }

  // ------------------------------------------------------------------ the microphone and the camera

  /** The join screen shows, so the page waits for the microphone of the browser. */
  @always({ from: Microphone.Idle, to: Microphone.Asking, guard: (m: MeetMachine) => m.atCheck })
  waitForMicrophone() {}

  /** The browser gave the microphone. */
  @transition({ from: Microphone.Asking, to: Microphone.On })
  microphoneReady() {}

  /** The browser gave no microphone. The person can join without it. */
  @transition({ from: Microphone.Asking, to: Microphone.Blocked })
  microphoneBlocked() {}

  /** The person mutes, on the join screen or in the call. */
  @transition({ from: Microphone.On, to: Microphone.Muted })
  muteMicrophone() {
    this.emit(this.setMicrophone, { muted: true })
  }

  /** The person unmutes. */
  @transition({ from: Microphone.Muted, to: Microphone.On })
  unmuteMicrophone() {
    this.emit(this.setMicrophone, { muted: false })
  }

  /** The person left or the meeting was full, so the microphone track stopped. */
  @always({
    from: [Microphone.Asking, Microphone.On, Microphone.Muted, Microphone.Blocked],
    to: Microphone.Idle,
    guard: (m: MeetMachine) => m.needsNoDevices,
  })
  releaseMicrophone() {}

  /** The join screen shows, so the page waits for the camera of the browser. */
  @always({ from: Camera.Idle, to: Camera.Asking, guard: (m: MeetMachine) => m.atCheck })
  waitForCamera() {}

  /** The browser gave the camera. */
  @transition({ from: Camera.Asking, to: Camera.On })
  cameraReady() {}

  /** The browser gave no camera. The person can join without it. */
  @transition({ from: Camera.Asking, to: Camera.Blocked })
  cameraBlocked() {}

  /** The person turns the camera off, on the join screen or in the call. */
  @transition({ from: Camera.On, to: Camera.Off })
  stopCamera() {
    this.emit(this.setCamera, { off: true })
  }

  /** The person turns the camera on again. */
  @transition({ from: Camera.Off, to: Camera.On })
  startCamera() {
    this.emit(this.setCamera, { off: false })
  }

  /** The person left or the meeting was full, so the camera track stopped. */
  @always({
    from: [Camera.Asking, Camera.On, Camera.Off, Camera.Blocked],
    to: Camera.Idle,
    guard: (m: MeetMachine) => m.needsNoDevices,
  })
  releaseCamera() {}

  // ------------------------------------------------------------------ the screen share

  /** The person starts a share: the browser asks which screen. Only a person in the call can share. */
  @transition({
    from: [Screen.None, Screen.Refused, Screen.Theirs],
    to: Screen.Asking,
    guard: (m: MeetMachine) => m.inCall,
  })
  shareScreen() {
    this.emit(this.askScreen)
  }

  /** The person chose a screen. It is the large tile for each person. */
  @transition({ from: Screen.Asking, to: Screen.Mine })
  screenGranted() {}

  /** The share did not start. The page says so. */
  @transition({ from: Screen.Asking, to: Screen.Refused })
  screenRefused() {}

  /** The person stops the share, in the page or in the bar of the browser. */
  @transition({ from: Screen.Mine, to: Screen.None })
  stopShare() {
    this.emit(this.stopScreen)
  }

  /** An other person shares a screen. It is the large tile, in each mode. */
  @transition({
    from: [Screen.None, Screen.Refused],
    to: Screen.Theirs,
    guard: (m: MeetMachine) => m.inCall,
  })
  shareStarted() {}

  /** The share of the other person ended, so the layout of the mode comes back. */
  @transition({ from: Screen.Theirs, to: Screen.None })
  shareEnded() {}

  /** The person is not in the call, so no share shows. The page stopped its own share when it left. */
  @always({
    from: [Screen.Asking, Screen.Mine, Screen.Theirs, Screen.Refused],
    to: Screen.None,
    guard: (m: MeetMachine) => m.needsNoDevices,
  })
  endShare() {}

  // ------------------------------------------------------------------ the modes and the panel

  /** The person chooses the grid. The call and the panel stay as they are. */
  @transition({ from: [Mode.Stage, Mode.Workspace], to: Mode.Grid })
  showGrid() {
    this.emit(this.saveMode, { mode: 'grid' })
  }

  /** The person chooses the stage. The call stays as it is. */
  @transition({ from: [Mode.Grid, Mode.Workspace], to: Mode.Stage })
  showStage() {
    this.emit(this.saveMode, { mode: 'stage' })
  }

  /** The person chooses the workspace. It is locked while the relay gives no meeting. */
  @transition({
    from: [Mode.Grid, Mode.Stage],
    to: Mode.Workspace,
    guard: (m: MeetMachine) => m.workspaceOpen,
  })
  showWorkspace() {
    this.emit(this.saveMode, { mode: 'workspace' })
  }

  /** The relay gave no meeting, so the workspace has nothing to show. The page goes to the grid. */
  @always({ from: Mode.Workspace, to: Mode.Grid, guard: (m: MeetMachine) => m.panelLocked })
  leaveLockedWorkspace() {}

  /** The person opens the panel on a tab. In the grid it is a drawer. It needs the meeting. */
  @transition({
    from: [Panel.Closed, Panel.Open],
    to: Panel.Open,
    guard: (m: MeetMachine) => m.hasMeeting,
  })
  openPanel(tab: PanelTab) {
    this.panelTab = tab
  }

  /** The person closes the panel. */
  @transition({ from: Panel.Open, to: Panel.Closed })
  closePanel() {
    this.panelAuto = false
  }

  /** The Chat control opens the panel on the chat, and closes an open panel. It needs the meeting. */
  @transition({ from: Panel.Closed, to: Panel.Open, guard: (m: MeetMachine) => m.hasMeeting })
  @transition({ from: Panel.Open, to: Panel.Closed })
  toggleChat() {
    this.panelTab = 'chat'
    this.panelAuto = false
  }

  /** The stage and the workspace have the panel beside the call, so each one asks for it. */
  @onEntry(Mode.Stage)
  @onEntry(Mode.Workspace)
  wantPanel() {
    this.panelAuto = true
  }

  /** The stage or the workspace started in a wide window: the panel opens beside the call. */
  @always({ from: Panel.Closed, to: Panel.Open, guard: (m: MeetMachine) => m.panelWanted })
  showPanelBesideCall() {
    this.panelAuto = false
  }

  /** The window became narrow or wide. In a narrow window the panel opens only on a click. */
  @transition({ from: [Panel.Closed, Panel.Open] })
  windowResized(narrow: boolean) {
    this.narrow = narrow
    // A wide window keeps the request of the mode: the meeting can come after the first size.
    if (narrow) this.panelAuto = false
  }

  /** The relay gave no meeting, so the drawer has nothing to show. */
  @always({ from: Panel.Open, to: Panel.Closed, guard: (m: MeetMachine) => m.panelLocked })
  closeLockedPanel() {}

  /**
   * Esc closes the top layer only: an open menu, then the drawer of the grid, then the notice of
   * the presenter. Esc never leaves the call and never changes the mode.
   */
  @transition({ from: [Menu.Reactions, Menu.Start, Menu.More], to: Menu.Closed })
  @transition({
    from: Panel.Open,
    to: Panel.Closed,
    guard: (m: MeetMachine) => m.isGrid && m.menuClosed,
  })
  @transition({
    from: Presenter.Offered,
    to: Presenter.None,
    guard: (m: MeetMachine) => m.noDrawer,
  })
  pressEscape() {}

  // ------------------------------------------------------------------ the light and the dark mode

  /** The person chooses the light mode. The page saves the choice. */
  @transition({ from: Scheme.Dark, to: Scheme.Light })
  showLight() {
    this.emit(this.saveScheme, { scheme: 'light' })
  }

  /** The person chooses the dark mode. The page saves the choice. */
  @transition({ from: Scheme.Light, to: Scheme.Dark })
  showDark() {
    this.emit(this.saveScheme, { scheme: 'dark' })
  }

  /** The system or the saved choice gives the light scheme. The page saves nothing. */
  @transition({ from: Scheme.Dark, to: Scheme.Light })
  schemeIsLight() {}

  /** The system or the saved choice gives the dark scheme. The page saves nothing. */
  @transition({ from: Scheme.Light, to: Scheme.Dark })
  schemeIsDark() {}

  // ------------------------------------------------------------------ the menus, the hand

  /** The React control opens the reactions, and closes them when they are open. */
  @transition({
    from: [Menu.Closed, Menu.Start, Menu.More],
    to: Menu.Reactions,
    guard: (m: MeetMachine) => m.hasMeeting && m.inCall,
  })
  @transition({ from: Menu.Reactions, to: Menu.Closed })
  toggleReactions() {}

  /** The New document control opens the kinds of document, and closes them when they are open. */
  @transition({
    from: [Menu.Closed, Menu.Reactions, Menu.More],
    to: Menu.Start,
    guard: (m: MeetMachine) => m.hasMeeting && m.inCall,
  })
  @transition({ from: Menu.Start, to: Menu.Closed })
  toggleStart() {}

  /** The More control opens the options of the call, and closes them when they are open. */
  @transition({
    from: [Menu.Closed, Menu.Reactions, Menu.Start],
    to: Menu.More,
    guard: (m: MeetMachine) => m.inCall,
  })
  @transition({ from: Menu.More, to: Menu.Closed })
  toggleMore() {}

  /** A click out of the open menu closes it. Each menu of the page closes this way. */
  @transition({ from: [Menu.Reactions, Menu.Start, Menu.More], to: Menu.Closed })
  closeMenu() {}

  /**
   * The person chooses a reaction. The meeting shows it to each person. The menu stays open, so
   * the person can choose many reactions. A click out of the menu closes it.
   */
  @transition({ from: Menu.Reactions })
  react(reaction: string) {
    this.emit(this.sendReaction, { reaction })
  }

  /** The page makes the document that the person chose, so the start menu has no more work. */
  @always({ from: Menu.Start, to: Menu.Closed, guard: (m: MeetMachine) => m.makesDocument })
  closeStartMenu() {}

  /** The person is out of the call, where the page has no menu. */
  @always({
    from: [Menu.Reactions, Menu.Start, Menu.More],
    to: Menu.Closed,
    guard: (m: MeetMachine) => !m.inCall,
  })
  closeMenuOutOfCall() {}

  /** The Hand control raises the hand of the person in the meeting, or lowers a raised hand. */
  @transition({
    from: [Page.Joining, Page.Connected, Page.Reconnecting],
    guard: (m: MeetMachine) => m.hasMeeting,
  })
  toggleHand() {
    this.emit(this.flipHand)
  }

  // ------------------------------------------------------------------ the workspace

  /**
   * The person makes a document of a kind in the meeting, from the start menu of the workspace.
   * It needs the meeting.
   */
  @transition({
    from: [Document.None, Document.Open, Document.Failed],
    to: Document.Opening,
    guard: (m: MeetMachine) => m.hasMeeting,
  })
  newDocument(kind: string) {
    this.documentKind = kind
    this.emit(this.createDocument, { kind })
  }

  /** The person opens a document of the meeting from the Documents tab. */
  @transition({
    from: [Document.None, Document.Open, Document.Failed],
    to: Document.Opening,
    guard: (m: MeetMachine) => m.hasMeeting,
  })
  openDocument(_title: string) {
    this.emit(this.loadDocument)
  }

  /** The relay gave the document, so the workspace shows it. */
  @transition({ from: Document.Opening, to: Document.Open })
  documentOpened() {}

  /** The relay did not give the document. The workspace says so. */
  @transition({ from: Document.Opening, to: Document.Failed })
  documentFailed() {}

  // ------------------------------------------------------------------ the presenter

  /** A host presents a document, so the page shows a notice with Follow. */
  @transition({ from: [Presenter.None, Presenter.Offered], to: Presenter.Offered })
  presentationStarted(name: string, title: string) {
    this.presenterName = name
    this.presentedTitle = title
  }

  /** The host stopped, so the notice and the follow end. */
  @transition({ from: [Presenter.Offered, Presenter.Following], to: Presenter.None })
  presentationEnded() {
    this.presenterName = null
    this.presentedTitle = ''
  }

  /**
   * The person follows the presenter: the page goes to the workspace and opens the document of
   * the host. The body is empty, because it runs one time for each region.
   */
  @transition({ from: Presenter.Offered, to: Presenter.Following })
  @transition({
    from: [Mode.Grid, Mode.Stage],
    to: Mode.Workspace,
    guard: (m: MeetMachine) => m.followOffered,
  })
  follow() {}

  /** The page opens the document of the host one time when the follow starts. */
  @onEntry(Presenter.Following)
  showPresented() {
    this.emit(this.openPresented)
  }

  /** The person stops the follow. The notice shows again. */
  @transition({ from: Presenter.Following, to: Presenter.Offered })
  unfollow() {}

  /** The person left the workspace, so the follow stops. The notice shows again. */
  @always({
    from: Presenter.Following,
    to: Presenter.Offered,
    guard: (m: MeetMachine) => m.outOfWorkspace,
  })
  stopFollowOutOfWorkspace() {}

  // ------------------------------------------------------------------ the request of a host

  /** A host asks this person to mute. Only a person in the call gets the request. */
  @transition({
    from: MuteRequest.None,
    to: MuteRequest.Asked,
    guard: (m: MeetMachine) => m.inCall,
  })
  muteRequested() {}

  /** The person does as the host asks: the request is done, and the microphone mutes. */
  @transition({ from: MuteRequest.Asked, to: MuteRequest.None })
  acceptMuteRequest() {
    this.emit(this.resolveMuteRequest)
    this.muteMicrophone()
  }

  /** The person keeps the microphone on. The request is done. */
  @transition({ from: MuteRequest.Asked, to: MuteRequest.None })
  dismissMuteRequest() {
    this.emit(this.resolveMuteRequest)
  }

  /** The person is not in the call, so no request shows. */
  @always({
    from: MuteRequest.Asked,
    to: MuteRequest.None,
    guard: (m: MeetMachine) => m.needsNoDevices,
  })
  dropMuteRequest() {}

  // ------------------------------------------------------------------ emitted events

  makeRoom() {}
  askDevices() {}
  openMeeting() {}
  joinCall() {}
  leaveCall() {}
  setMicrophone() {}
  setCamera() {}
  askScreen() {}
  stopScreen() {}
  saveMode() {}
  sendReaction() {}
  saveScheme() {}
  applyQuality() {}
  flipHand() {}
  createDocument() {}
  loadDocument() {}
  writeLink() {}
  createCode() {}
  openPresented() {}
  resolveMuteRequest() {}
}
