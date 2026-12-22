// Meet page: the words and the wiring that the model does not carry.
import { defineDesign } from '@switchyard-ts/cli/design'
import { DEFAULT_LIVERY } from '@inlay-ts/core'
import { MeetMachine, Menu, Mode, Page, Panel, Screen } from './machine'
import { TOURS } from './tours'

export default defineDesign<MeetMachine>({
  title: 'Meet page',
  summary:
    'The meet page of Inlay: the room, the join screen, the call, the three modes, the call controls, the panel and the document of the workspace. The page sends the clicks. The call, the relay and the browser send each result as an event.',
  status: 'Draft',
  owner: 'Inlay',
  changelog: [
    { date: '2026-12-16', author: 'Inlay', change: 'First draft.' },
    {
      date: '2026-12-16',
      author: 'Inlay',
      change: 'A new event, chooseQuality, sets the picture size of the camera.',
    },
    {
      date: '2026-12-16',
      author: 'Inlay',
      change:
        'One event, newDocument, makes a document of each kind. It replaces newBoard and newSlides.',
    },
    {
      date: '2026-12-16',
      author: 'Inlay',
      change:
        'The Chat control opens and closes the panel in each mode. One Menu region has the reactions and the start menu, so each menu closes the same way. The reactions and the hand are events.',
    },
    {
      date: '2026-12-16',
      author: 'Inlay',
      change:
        'A Scheme region has the light and the dark mode. The mode control saves the choice, and the page follows the system until then.',
    },
    {
      date: '2026-12-17',
      author: 'Inlay',
      change:
        'A Setup state has the meeting setup page. setUp and closeSetup go to it and back. openSetupRoom makes the room and keeps the setup until the relay gives the meeting.',
    },
    {
      date: '2026-12-21',
      author: 'Inlay',
      change:
        'An Unavailable state replaces the unavailable flag of the page: callEnded goes to it when the relay gives no call. Join again and Start a new room leave it.',
    },
  ],
  machine: MeetMachine,
  links: [{ label: 'The designs', href: 'https://claude.ai/artifact/1ooj5eHUQfKMoo8g2z21ax' }],
  inputs: {},
  create: () => new MeetMachine(),
  events: {
    'The room': {
      startRoom: { say: 'A click on Start a room, or on Start a new room' },
      setUp: { say: 'A click on Set up a meeting' },
      closeSetup: { say: 'A click on Back, on the setup page' },
      openSetupRoom: {
        say: 'A click on Open the room, on the setup page',
        args: [
          {
            title: 'Board review',
            tenant: 'meetings',
            time: undefined,
            agenda: [],
            documents: [],
            livery: DEFAULT_LIVERY,
          },
        ],
      },
      openLink: { say: 'The page loads with a room in its link' },
      copyLink: { say: 'A click on Copy link' },
    },
    'The short link and the share sheet': {
      makeShareLink: { say: 'The room is open, so the page asks for its short link' },
      shareLinkMade: { say: 'The relay gave the short link', args: ['kqz-mwtr-pfa'] },
      shareLinkFailed: { say: 'The relay made no short link' },
      linkResolved: {
        say: 'The page opened with a short link that the relay knows',
        args: ['kqz-mwtr-pfa'],
      },
      linkUnknown: { say: 'The page opened with a short link that the relay does not know' },
      forgetShareLink: { say: 'The page moved to a new room' },
      openShareSheet: { say: 'Open the room, or a click on Share in the call' },
      closeShareSheet: { say: 'A click on Go to the room, or on Close' },
    },
    'The join screen': {
      join: { say: 'A click on Join now', args: ['Dara Park'] },
      joinAgain: { say: 'A click on Join again' },
      tryAgain: { say: 'A click on Try again, on the screen of a full meeting' },
    },
    'The call controls': {
      muteMicrophone: { say: 'A click on Mute microphone' },
      unmuteMicrophone: { say: 'A click on Unmute microphone' },
      stopCamera: { say: 'A click on Turn off camera' },
      startCamera: { say: 'A click on Turn on camera' },
      shareScreen: { say: 'A click on Share screen' },
      stopShare: { say: 'A click on Stop the share' },
      leave: { say: 'A click on Leave' },
    },
    'The modes and the panel': {
      showGrid: { say: 'A click on the Grid mode' },
      showStage: { say: 'A click on the Stage mode' },
      showWorkspace: { say: 'A click on the Workspace mode' },
      openPanel: { say: 'A click on a tab control of the panel', args: ['chat'] },
      toggleChat: { say: 'A click on Chat, in each mode' },
      closePanel: { say: 'A click on Close, in the panel' },
      pressEscape: { say: 'The Esc key' },
      windowResized: { say: 'The window became narrow (a phone)', args: [true] },
    },
    'The picture quality': {
      chooseQuality: { say: 'A choice in the Picture quality control', args: ['1080'] },
    },
    'The light and the dark mode': {
      showLight: { say: 'A click on the mode control, in the dark mode' },
      showDark: { say: 'A click on the mode control, in the light mode' },
      schemeIsLight: { say: 'The system or the saved choice gives the light scheme' },
      schemeIsDark: { say: 'The system or the saved choice gives the dark scheme' },
    },
    'The menus and the hand': {
      toggleReactions: { say: 'A click on React' },
      react: { say: 'A click on a reaction', args: ['clap'] },
      toggleStart: { say: 'A click on New document' },
      closeMenu: { say: 'A click out of the open menu' },
      toggleHand: { say: 'A click on Hand' },
    },
    'The workspace': {
      newDocument: { say: 'A click on a kind of document, in the start menu', args: ['board'] },
      openDocument: { say: 'A click on Open, in the Documents tab', args: ['Roadmap'] },
      follow: { say: 'A click on Follow, in the notice of the presenter' },
      unfollow: { say: 'A click on Stop follow' },
      acceptMuteRequest: { say: 'A click on Mute now, in the request of the host' },
      dismissMuteRequest: { say: 'A click on Dismiss, in the request of the host' },
    },
    'The browser': {
      microphoneReady: { say: 'The browser gave the microphone' },
      microphoneBlocked: { say: 'The browser gave no microphone' },
      cameraReady: { say: 'The browser gave the camera' },
      cameraBlocked: { say: 'The browser gave no camera' },
      screenGranted: { say: 'The person chose a screen to share' },
      screenRefused: { say: 'The person or the browser refused the screen share' },
      linkCopied: { say: 'The clipboard took the link' },
      copyFailed: { say: 'The browser refused the clipboard' },
    },
    'The call': {
      callConnected: { say: 'The call connected' },
      connectionDropped: { say: 'The connection of the call dropped' },
      callFull: { say: 'The call said that the meeting is full' },
      callEnded: { say: 'The call ended by itself: the relay gave no call to this page' },
      personJoined: { say: 'An other person joined the call' },
      personLeft: { say: 'An other person left the call' },
      shareStarted: { say: 'An other person started a screen share' },
      shareEnded: { say: 'The screen share of the other person ended' },
    },
    'The relay and the meeting': {
      roomChanged: { say: 'The link of the page has a new room' },
      meetingOpened: { say: 'The relay gave the meeting of the room' },
      meetingFailed: { say: 'The relay did not give the meeting' },
      retryMeeting: { say: 'A click on Retry, in the notice of the relay' },
      documentOpened: { say: 'The relay gave the document' },
      documentFailed: { say: 'The relay did not give the document' },
      presentationStarted: { say: 'A host presents a document', args: ['Ana Ruiz', 'Roadmap'] },
      presentationEnded: { say: 'The host stopped the presentation' },
      muteRequested: { say: 'A host asked this person to mute' },
    },
  },
  actions: {
    makeRoom: 'The page puts a new room id in its link. Then it sends roomChanged.',
    askDevices:
      'The page asks the browser for the camera and the microphone. It sends microphoneReady or microphoneBlocked, and cameraReady or cameraBlocked.',
    openMeeting:
      'The page opens the meeting document of the room on the relay. In a new room with a setup, it makes the documents of the setup and writes the setup into the meeting (openRoom). It sends meetingOpened or meetingFailed.',
    joinCall:
      'The page publishes the tracks of the join screen and joins the call. It tells the app shell that the capture started. The call sends callConnected or callFull.',
    leaveCall:
      'The page leaves the call, stops the camera, the microphone and the screen share, and tells the app shell that the capture stopped.',
    setMicrophone: 'The page mutes or unmutes the microphone track.',
    setCamera: 'The page turns the camera track off or on.',
    askScreen:
      'The page asks the browser for a screen and publishes it. It sends screenGranted or screenRefused.',
    stopScreen: 'The page stops the screen track and takes it out of the call.',
    saveMode: 'The page writes the mode into its link, so the link keeps the mode.',
    sendReaction:
      'The page writes the reaction of the person into the meeting. Each person sees it go up the screen for some seconds.',
    applyQuality:
      'The page asks the camera for the picture size of the choice. A camera that cannot give it gives its nearest size.',
    saveScheme:
      'The page saves the mode in the browser (the Joinery colour scheme), and each open tab follows it.',
    flipHand: 'The page raises the hand of the person in the meeting, or lowers a raised hand.',
    wantPanel:
      'The entry of the stage and of the workspace: it records that the panel must open beside the call.',
    createDocument:
      'The page makes a document of the kind in the meeting and opens it on the relay. It sends documentOpened or documentFailed.',
    loadDocument:
      'The page opens the document on the relay. It sends documentOpened or documentFailed.',
    writeLink: 'The page writes the link into the clipboard. It sends linkCopied or copyFailed.',
    createCode:
      'The page sends the card of the meeting to the relay. It sends shareLinkMade or shareLinkFailed.',
    openPresented: 'The page opens the document that the host presents, in the workspace.',
    showPresented:
      'The entry of the following state: it emits openPresented one time, also when the mode changes in the same event.',
    resolveMuteRequest: 'The page marks the request of the host as done in the meeting.',
  },
  watch: {
    Screen: m =>
      m.matches(Page.Home)
        ? 'Start a room'
        : m.matches(Page.Setup)
          ? 'The setup page'
          : m.matches(Page.Check)
            ? 'The join screen'
            : m.matches(Page.Left) || m.matches(Page.Unavailable)
              ? 'You left, or the call is not available'
              : m.matches(Page.Full)
                ? 'This meeting is full'
                : `The call, in the ${m.mode.value} mode`,
    People: m => String(m.people),
    Tiles: m =>
      m.matches(Screen.Mine) || m.matches(Screen.Theirs)
        ? 'Spotlight: the screen is large, the people are a strip'
        : m.matches(Mode.Stage)
          ? 'Speaker: one person is large, the others are a strip'
          : `A grid of up to ${m.columns} ${m.columns === 1 ? 'column' : 'columns'}, fewer in a narrow window`,
    Panel: m =>
      m.panelLocked
        ? 'Locked: the relay gave no meeting'
        : m.matches(Panel.Open)
          ? m.narrow
            ? 'A sheet above the controls'
            : 'Open, beside the call'
          : 'Closed',
    Menu: m =>
      m.matches(Menu.Reactions)
        ? 'The reactions, at the React control'
        : m.matches(Menu.Start)
          ? 'The kinds of document, at the New document control'
          : 'No menu',
    Presenter: m =>
      m.presenterName ? `${m.presenterName} presents ${m.presentedTitle}` : 'Nobody presents',
  },
  keys: { Escape: 'pressEscape' },
  tours: TOURS,
})
