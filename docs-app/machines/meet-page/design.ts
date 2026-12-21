// Meet page: the words and the wiring that the model does not carry.
import { defineDesign } from '@switchyard-ts/cli/design'
import { DEFAULT_LIVERY } from '@inlay-ts/core'
import { MeetMachine, Menu, Mode, Page, Panel, Screen } from './machine'

/** The steps that bring a person with a link into the call, with the meeting, a camera and a microphone. */
const INTO_THE_CALL = [
  { say: 'A person opens the link of a room.', send: 'openLink' },
  { say: 'The page has the room of the link.', send: 'roomChanged' },
  { say: 'The relay gives the meeting of the room.', send: 'meetingOpened' },
  { say: 'The browser gives the microphone.', send: 'microphoneReady' },
  { say: 'The browser gives the camera.', send: 'cameraReady' },
  { say: 'Click Join now.', send: 'join', args: ['Dara Park'] },
  {
    say: 'The call connects. The page is in the grid mode.',
    send: 'callConnected',
    expect: { page: 'connected', mode: 'grid' },
  },
]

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
        'The Chat control opens and closes the panel in each mode. One Menu region has the reactions, the start menu and the More menu, so each menu closes the same way. The reactions and the hand are events.',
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
      toggleMore: { say: 'A click on More' },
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
          : m.matches(Menu.More)
            ? 'The options of the call, at the More control'
            : 'No menu',
    Presenter: m =>
      m.presenterName ? `${m.presenterName} presents ${m.presentedTitle}` : 'Nobody presents',
  },
  keys: { Escape: 'pressEscape' },
  tours: [
    {
      name: 'Start a room, join, leave and join again',
      steps: [
        { say: 'The page has no room.', expect: { page: 'home', meeting: 'closed' } },
        {
          say: 'Click Start a room. The page makes a room and asks for the camera.',
          send: 'startRoom',
          expect: { page: 'check', microphone: 'asking', camera: 'asking' },
          emits: ['makeRoom', 'askDevices'],
        },
        {
          say: 'The link has the new room. The page opens its meeting on the relay.',
          send: 'roomChanged',
          expect: { meeting: 'opening' },
          emits: ['openMeeting'],
        },
        {
          say: 'The relay gives the meeting.',
          send: 'meetingOpened',
          expect: { meeting: 'ready' },
        },
        {
          say: 'The browser gives the microphone.',
          send: 'microphoneReady',
          expect: { microphone: 'on' },
        },
        { say: 'The browser gives the camera.', send: 'cameraReady', expect: { camera: 'on' } },
        {
          say: 'The person turns the camera off on the join screen.',
          send: 'stopCamera',
          expect: { camera: 'off', page: 'check' },
          emits: ['setCamera'],
        },
        {
          say: 'Click Join now. The page joins the call.',
          send: 'join',
          args: ['Dara Park'],
          expect: { page: 'joining' },
          emits: ['joinCall'],
        },
        {
          say: 'The call connects. The camera is still off.',
          send: 'callConnected',
          expect: { page: 'connected', camera: 'off', microphone: 'on' },
        },
        {
          say: 'Click Leave. The page shows that the person left, and the camera stops.',
          send: 'leave',
          expect: { page: 'left', microphone: 'idle', camera: 'idle' },
          emits: ['leaveCall'],
        },
        {
          say: 'Click Join again. The join screen asks for the camera again.',
          send: 'joinAgain',
          expect: { page: 'check', microphone: 'asking', camera: 'asking' },
          emits: ['askDevices'],
        },
        { say: 'The browser gives the camera.', send: 'cameraReady', expect: { camera: 'on' } },
        { say: 'Click Join now.', send: 'join', args: ['Dara Park'], expect: { page: 'joining' } },
        { say: 'The call connects.', send: 'callConnected', expect: { page: 'connected' } },
      ],
    },
    {
      name: 'Set up a meeting, then open its room',
      steps: [
        {
          say: 'Click Set up a meeting. The setup page shows, with no camera.',
          send: 'setUp',
          expect: { page: 'setup', camera: 'idle', meeting: 'closed' },
        },
        { say: 'Click Back.', send: 'closeSetup', expect: { page: 'home' } },
        { say: 'Click Set up a meeting again.', send: 'setUp', expect: { page: 'setup' } },
        {
          say: 'Fill the form, then click Open the room. The page makes the room and asks for the camera.',
          send: 'openSetupRoom',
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
          expect: { page: 'check', camera: 'asking' },
          emits: ['makeRoom', 'askDevices'],
        },
        {
          say: 'The link has the new room. The page opens its meeting, and writes the setup into it.',
          send: 'roomChanged',
          expect: { meeting: 'opening' },
          emits: ['openMeeting'],
        },
        {
          say: 'The relay gives the meeting. The join screen shows its name and time.',
          send: 'meetingOpened',
          expect: { meeting: 'ready', page: 'check' },
        },
      ],
    },
    {
      name: 'A change of mode keeps the call',
      steps: [
        ...INTO_THE_CALL,
        {
          say: 'The person mutes the microphone.',
          send: 'muteMicrophone',
          expect: { microphone: 'muted' },
          emits: ['setMicrophone'],
        },
        {
          say: 'Click Chat. In the grid mode, the panel is a drawer.',
          send: 'openPanel',
          args: ['chat'],
          expect: { panel: 'open', mode: 'grid' },
        },
        {
          say: 'Click the Stage mode. The call, the microphone and the panel stay as they are.',
          send: 'showStage',
          expect: { mode: 'stage', page: 'connected', microphone: 'muted', panel: 'open' },
          emits: ['saveMode'],
        },
        {
          say: 'Click the Workspace mode.',
          send: 'showWorkspace',
          expect: { mode: 'workspace', page: 'connected', document: 'none' },
          emits: ['saveMode'],
        },
        {
          say: 'Click Board in the start menu. The page makes the board in the meeting.',
          send: 'newDocument',
          args: ['board'],
          expect: { document: 'opening' },
          emits: ['createDocument'],
        },
        { say: 'The relay gives the board.', send: 'documentOpened', expect: { document: 'open' } },
        {
          say: 'Click the Grid mode. The board stays open for the next time.',
          send: 'showGrid',
          expect: { mode: 'grid', document: 'open', panel: 'open', page: 'connected' },
        },
        {
          say: 'Press Esc. Only the drawer closes.',
          send: 'pressEscape',
          expect: { panel: 'closed', page: 'connected', mode: 'grid' },
        },
        {
          say: 'Press Esc again. Esc never leaves the call.',
          send: 'pressEscape',
          expect: { page: 'connected', mode: 'grid' },
        },
      ],
    },
    {
      name: 'A screen share makes the spotlight',
      steps: [
        ...INTO_THE_CALL,
        { say: 'Ana joins the call.', send: 'personJoined', expect: { page: 'connected' } },
        {
          say: 'Ana shares a screen. The grid mode stays, and the screen is large.',
          send: 'shareStarted',
          expect: { screen: 'theirs', mode: 'grid' },
        },
        {
          say: 'Ana stops the share. The grid comes back.',
          send: 'shareEnded',
          expect: { screen: 'none' },
        },
        {
          say: 'Click Share screen. The browser asks which screen.',
          send: 'shareScreen',
          expect: { screen: 'asking' },
          emits: ['askScreen'],
        },
        {
          say: 'The person closes the question of the browser. The page says that the share did not start.',
          send: 'screenRefused',
          expect: { screen: 'refused' },
        },
        { say: 'Click Share screen again.', send: 'shareScreen', expect: { screen: 'asking' } },
        {
          say: 'The person chooses a screen. It is the large tile.',
          send: 'screenGranted',
          expect: { screen: 'mine', mode: 'grid' },
        },
        {
          say: 'Click Stop the share.',
          send: 'stopShare',
          expect: { screen: 'none' },
          emits: ['stopScreen'],
        },
        { say: 'The person shares again.', send: 'shareScreen' },
        { say: 'The person chooses a screen.', send: 'screenGranted', expect: { screen: 'mine' } },
        {
          say: 'Click Leave. The share ends with the call.',
          send: 'leave',
          expect: { page: 'left', screen: 'none' },
          emits: ['leaveCall'],
        },
      ],
    },
    {
      name: 'The relay gives no meeting, and the connection drops',
      steps: [
        { say: 'A person opens the link of a room.', send: 'openLink', expect: { page: 'check' } },
        {
          say: 'The page has the room of the link.',
          send: 'roomChanged',
          expect: { meeting: 'opening' },
        },
        {
          say: 'The relay does not give the meeting. The call can still connect.',
          send: 'meetingFailed',
          expect: { meeting: 'unavailable' },
        },
        { say: 'The workspace mode is locked.', send: 'showWorkspace', expect: { mode: 'grid' } },
        {
          say: 'The panel is locked.',
          send: 'openPanel',
          args: ['chat'],
          expect: { panel: 'closed' },
        },
        { say: 'Click Join now.', send: 'join', args: ['Dara Park'], expect: { page: 'joining' } },
        {
          say: 'The call connects with no meeting.',
          send: 'callConnected',
          expect: { page: 'connected' },
        },
        {
          say: 'The connection drops. The page says that it reconnects.',
          send: 'connectionDropped',
          expect: { page: 'reconnecting' },
        },
        { say: 'The call connects again.', send: 'callConnected', expect: { page: 'connected' } },
        {
          say: 'Click Retry in the notice of the relay.',
          send: 'retryMeeting',
          expect: { meeting: 'opening', page: 'connected' },
          emits: ['openMeeting'],
        },
        {
          say: 'The relay gives the meeting.',
          send: 'meetingOpened',
          expect: { meeting: 'ready' },
        },
        {
          say: 'The workspace mode is open now.',
          send: 'showWorkspace',
          expect: { mode: 'workspace', page: 'connected' },
        },
      ],
    },
    {
      name: 'The picture quality',
      steps: [
        { say: 'Start a room.', send: 'startRoom', expect: { page: 'check' } },
        {
          say: 'Choose 1080p on the join screen. The page asks the camera for that size.',
          send: 'chooseQuality',
          args: ['1080'],
          emits: ['applyQuality'],
        },
        { say: 'Join the call.', send: 'join', args: ['Ada'], expect: { page: 'joining' } },
        { say: 'The call connects.', send: 'callConnected', expect: { page: 'connected' } },
        {
          say: 'Choose 360p in the call. The camera changes with no new join.',
          send: 'chooseQuality',
          args: ['360'],
          expect: { page: 'connected' },
          emits: ['applyQuality'],
        },
      ],
    },
    {
      name: 'The light and the dark mode',
      steps: [
        {
          say: 'The system has the light scheme. The page follows it.',
          send: 'schemeIsLight',
          expect: { scheme: 'light' },
        },
        {
          say: 'Click the mode control. The page is dark, and the page saves the choice.',
          send: 'showDark',
          expect: { scheme: 'dark' },
          emits: ['saveScheme'],
        },
        {
          say: 'Click it again. The page is light, and the page saves the choice.',
          send: 'showLight',
          expect: { scheme: 'light' },
          emits: ['saveScheme'],
        },
        {
          say: 'A different tab saved the dark mode. The page follows it and saves nothing.',
          send: 'schemeIsDark',
          expect: { scheme: 'dark' },
        },
      ],
    },
    {
      name: 'The Chat control, the menus and the hand',
      steps: [
        ...INTO_THE_CALL,
        {
          say: 'Click Chat. The panel opens beside the call.',
          send: 'toggleChat',
          expect: { panel: 'open', mode: 'grid' },
        },
        {
          say: 'Click Chat again. The panel closes.',
          send: 'toggleChat',
          expect: { panel: 'closed' },
        },
        {
          say: 'Click the Stage mode. In a wide window the panel opens beside the call.',
          send: 'showStage',
          expect: { mode: 'stage', panel: 'open' },
          emits: ['saveMode'],
        },
        {
          say: 'Click Chat. The panel closes, and the stage has all the room.',
          send: 'toggleChat',
          expect: { panel: 'closed', mode: 'stage' },
        },
        {
          say: 'Click React. The menu of the reactions opens.',
          send: 'toggleReactions',
          expect: { menu: 'reactions' },
        },
        {
          say: 'Click a reaction. The meeting gets it, and the menu stays for the next one.',
          send: 'react',
          args: ['clap'],
          expect: { menu: 'reactions' },
          emits: ['sendReaction'],
        },
        {
          say: 'Click it again. The meeting gets one more.',
          send: 'react',
          args: ['clap'],
          expect: { menu: 'reactions' },
          emits: ['sendReaction'],
        },
        {
          say: 'Click out of the menu. The menu closes, and nothing else changes.',
          send: 'closeMenu',
          expect: { menu: 'closed', panel: 'closed' },
        },
        {
          say: 'Click More. The options of the call show.',
          send: 'toggleMore',
          expect: { menu: 'more' },
        },
        {
          say: 'Click More again. The menu closes.',
          send: 'toggleMore',
          expect: { menu: 'closed' },
        },
        { say: 'Click Chat. The panel opens.', send: 'toggleChat', expect: { panel: 'open' } },
        {
          say: 'Click the Workspace mode, then New document. The start menu opens.',
          send: 'showWorkspace',
          expect: { mode: 'workspace', panel: 'open' },
        },
        { say: 'Click New document.', send: 'toggleStart', expect: { menu: 'start' } },
        {
          say: 'Press Esc. Only the menu closes: it is the top layer.',
          send: 'pressEscape',
          expect: { menu: 'closed', panel: 'open' },
        },
        { say: 'Click New document again.', send: 'toggleStart', expect: { menu: 'start' } },
        {
          say: 'Click React. One menu is open at a time.',
          send: 'toggleReactions',
          expect: { menu: 'reactions' },
        },
        { say: 'Click New document.', send: 'toggleStart', expect: { menu: 'start' } },
        {
          say: 'Click Document. The page makes the document, and the menu closes.',
          send: 'newDocument',
          args: ['text'],
          expect: { document: 'opening', menu: 'closed' },
          emits: ['createDocument'],
        },
        {
          say: 'Click Hand. The meeting gets the raised hand.',
          send: 'toggleHand',
          expect: { page: 'connected' },
          emits: ['flipHand'],
        },
        {
          say: 'The window becomes narrow, and the person closes the panel.',
          send: 'windowResized',
          args: [true],
          expect: { panel: 'open' },
        },
        { say: 'Click Chat.', send: 'toggleChat', expect: { panel: 'closed' } },
        {
          say: 'Click the Stage mode. In a narrow window the panel stays closed.',
          send: 'showStage',
          expect: { mode: 'stage', panel: 'closed' },
        },
        {
          say: 'Click React, then Leave. A menu does not stay open out of the call.',
          send: 'toggleReactions',
          expect: { menu: 'reactions' },
        },
        { say: 'Click Leave.', send: 'leave', expect: { page: 'left', menu: 'closed' } },
      ],
    },
    {
      name: 'A full meeting',
      steps: [
        { say: 'A fifth person opens the link.', send: 'openLink', expect: { page: 'check' } },
        { say: 'Click Join now.', send: 'join', args: ['Eve Tan'], expect: { page: 'joining' } },
        {
          say: 'The call says that the meeting is full. The page leaves the call.',
          send: 'callFull',
          expect: { page: 'full', camera: 'idle' },
          emits: ['leaveCall'],
        },
        {
          say: 'Click Try again. The join screen comes back.',
          send: 'tryAgain',
          expect: { page: 'check' },
          emits: ['askDevices'],
        },
      ],
    },
    {
      name: 'A host presents, and a host asks to mute',
      steps: [
        ...INTO_THE_CALL,
        {
          say: 'Ana presents the Roadmap. The page shows a notice with Follow.',
          send: 'presentationStarted',
          args: ['Ana Ruiz', 'Roadmap'],
          expect: { presenter: 'offered', mode: 'grid' },
        },
        {
          say: 'Press Esc. The notice closes.',
          send: 'pressEscape',
          expect: { presenter: 'none' },
        },
        {
          say: 'Ana presents again.',
          send: 'presentationStarted',
          args: ['Ana Ruiz', 'Roadmap'],
          expect: { presenter: 'offered' },
        },
        {
          say: 'Click Follow. The page goes to the workspace and opens the document.',
          send: 'follow',
          expect: { presenter: 'following', mode: 'workspace' },
          emits: ['openPresented'],
        },
        {
          say: 'Click the Grid mode. Follow stops, and the notice shows again.',
          send: 'showGrid',
          expect: { mode: 'grid', presenter: 'offered' },
        },
        {
          say: 'Ana stops the presentation.',
          send: 'presentationEnded',
          expect: { presenter: 'none' },
        },
        {
          say: 'A host asks this person to mute.',
          send: 'muteRequested',
          expect: { muteRequest: 'asked', microphone: 'on' },
        },
        {
          say: 'Click Mute now.',
          send: 'acceptMuteRequest',
          expect: { muteRequest: 'none', microphone: 'muted' },
          emits: ['resolveMuteRequest', 'setMicrophone'],
        },
      ],
    },
  ],
})
