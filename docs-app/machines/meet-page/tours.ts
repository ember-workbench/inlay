// Meet page: the walkthroughs of the design. `design.ts` shows them, and the test
// `docs-app/tests/unit/meet-tours-test.ts` runs each one as a check of the machine.
import { DEFAULT_LIVERY } from '@inlay-ts/core'

/** One step of a walkthrough: what occurs, the event, and what the machine must do. */
export interface TourStep {
  /** What the person does, or what the call, the relay or the browser gives. */
  say: string
  /** The event of the machine. A step with no event only checks the states. */
  send?: string
  args?: unknown[]
  /** The state value of each named region after the event. */
  expect?: Record<string, string>
  /** The work that the machine emits in this step, in order. */
  emits?: string[]
}

/** One walkthrough. */
export interface Tour {
  name: string
  steps: TourStep[]
}

const SLIDES = { id: 'd-slides', title: 'Slides' }
const BOARD = { id: 'd-board', title: 'Board' }

/** The steps that bring a person with a link into the call, with the meeting, a camera and a microphone. */
const INTO_THE_CALL: TourStep[] = [
  { say: 'A person opens the link of a room.', send: 'openLink' },
  { say: 'The page has the room of the link.', send: 'roomChanged' },
  { say: 'The relay gives the meeting of the room.', send: 'meetingOpened' },
  { say: 'The browser gives the microphone.', send: 'microphoneReady' },
  { say: 'The browser gives the camera.', send: 'cameraReady' },
  { say: 'Click Join.', send: 'join', args: ['Dara Park'] },
  {
    say: 'The call connects. The page is in the grid mode.',
    send: 'callConnected',
    expect: { page: 'connected', mode: 'grid' },
  },
]

/** The steps that bring a person into the workspace, with the Slides document open. */
const IN_THE_WORKSPACE: TourStep[] = [
  ...INTO_THE_CALL,
  {
    say: 'Click the Workspace mode. The panel opens beside the call.',
    send: 'showWorkspace',
    expect: { mode: 'workspace', panel: 'open' },
  },
  { say: 'Click the Slides tab.', send: 'openDocument', args: [SLIDES] },
  {
    say: 'The relay gives Slides.',
    send: 'documentOpened',
    args: [SLIDES],
    expect: { document: 'open' },
  },
]

/** The walkthroughs of the meet page. */
export const TOURS: Tour[] = [
  {
    name: 'Start now, join, leave and join again',
    steps: [
      { say: 'The page has no room.', expect: { page: 'home', meeting: 'closed' } },
      {
        say: 'Click Start now. The page makes a room and asks for the camera.',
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
        say: 'Click Join. The page joins the call.',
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
      { say: 'Click Join.', send: 'join', args: ['Dara Park'], expect: { page: 'joining' } },
      { say: 'The call connects.', send: 'callConnected', expect: { page: 'connected' } },
    ],
  },
  {
    name: 'Plan one, then open its room',
    steps: [
      {
        say: 'Click Plan one. The setup page shows, with no camera.',
        send: 'setUp',
        expect: { page: 'setup', camera: 'idle', meeting: 'closed' },
      },
      { say: 'Click Back.', send: 'closeSetup', expect: { page: 'home' } },
      { say: 'Click Plan one again.', send: 'setUp', expect: { page: 'setup' } },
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
      {
        say: 'The relay gives the board.',
        send: 'documentOpened',
        args: [BOARD],
        expect: { document: 'open' },
      },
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
        say: 'The person closes the question of the browser. The page says that the screen was not shared.',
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
      { say: 'Click Join.', send: 'join', args: ['Dara Park'], expect: { page: 'joining' } },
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
      { say: 'Start now.', send: 'startRoom', expect: { page: 'check' } },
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
        say: 'Click Devices and background, on a phone. The devices replace the More menu.',
        send: 'toggleDevices',
        expect: { menu: 'devices' },
      },
      {
        say: 'Click out of the menu. The menu closes.',
        send: 'closeMenu',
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
    name: 'Close a document tab, and open it again',
    steps: [
      ...IN_THE_WORKSPACE,
      {
        say: 'Click Close. Only this person closes Slides: the meeting keeps it.',
        send: 'closeTab',
        expect: { document: 'none' },
        emits: [],
      },
      {
        say: 'Click Slides in "Closed documents".',
        send: 'openDocument',
        args: [SLIDES],
        expect: { document: 'opening' },
        emits: ['loadDocument'],
      },
      {
        say: 'The relay gives Slides.',
        send: 'documentOpened',
        args: [SLIDES],
        expect: { document: 'open' },
      },
      {
        say: 'Present Slides. The control Close is disabled now.',
        send: 'present',
        args: [SLIDES],
        expect: { presentation: 'mine', document: 'open' },
      },
      {
        say: 'Click "Stop presenting".',
        send: 'stopPresenting',
        expect: { presentation: 'none' },
      },
      { say: 'Click Close.', send: 'closeTab', expect: { document: 'none' } },
    ],
  },
  {
    name: 'A newer click wins while a document opens',
    steps: [
      ...IN_THE_WORKSPACE,
      {
        say: 'Click the Board tab.',
        send: 'openDocument',
        args: [BOARD],
        expect: { document: 'opening' },
        emits: ['loadDocument'],
      },
      {
        say: 'Click the Slides tab before the relay gives Board.',
        send: 'openDocument',
        args: [SLIDES],
        expect: { document: 'opening' },
        emits: ['loadDocument'],
      },
      {
        say: 'The relay gives Slides.',
        send: 'documentOpened',
        args: [SLIDES],
        expect: { document: 'open' },
      },
    ],
  },
  {
    name: 'A full meeting',
    steps: [
      { say: 'A fifth person opens the link.', send: 'openLink', expect: { page: 'check' } },
      { say: 'Click Join.', send: 'join', args: ['Eve Tan'], expect: { page: 'joining' } },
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
    name: 'A person presents a document, opens a second tab, and stops',
    steps: [
      ...IN_THE_WORKSPACE,
      {
        say: 'Click Present. The menu "Present to the meeting" opens.',
        send: 'togglePresent',
        expect: { menu: 'present' },
      },
      {
        say: 'Choose Slides. The menu closes.',
        send: 'closeMenu',
        expect: { menu: 'closed' },
      },
      {
        say: 'The page writes the presentation. The bar says "You present Slides."',
        send: 'present',
        args: [SLIDES],
        expect: { presentation: 'mine', mode: 'workspace' },
        emits: ['writePresentation'],
      },
      {
        say: 'Click the Board tab.',
        send: 'openDocument',
        args: [BOARD],
        expect: { document: 'opening', presentation: 'mine' },
        emits: ['loadDocument'],
      },
      {
        say: 'The relay gives Board. The stage of the others still shows Slides. The bar offers "Present this document".',
        send: 'documentOpened',
        args: [BOARD],
        expect: { presentation: 'mineAway' },
      },
      {
        say: 'Click "Present this document". The others see Board.',
        send: 'presentThis',
        expect: { presentation: 'mine' },
        emits: ['writePresentation'],
      },
      {
        say: 'Click "Stop presenting".',
        send: 'stopPresenting',
        expect: { presentation: 'none' },
        emits: ['clearPresentation'],
      },
    ],
  },
  {
    name: 'Look around while a different person presents, and come back',
    steps: [
      ...INTO_THE_CALL,
      {
        say: 'Ana presents Slides. The page goes to the stage.',
        send: 'presentationStarted',
        args: ['Ana Lima', SLIDES],
        expect: { presentation: 'theirs', mode: 'workspace' },
      },
      {
        say: 'Click Look around. The page has the view of before, and the modes are there again.',
        send: 'lookAround',
        expect: { presentation: 'lookingAround', mode: 'grid', stageDocument: 'idle' },
      },
      {
        say: 'Ana presents Board. The person stays where they are.',
        send: 'presentationStarted',
        args: ['Ana Lima', BOARD],
        expect: { presentation: 'lookingAround', mode: 'grid', stageDocument: 'idle' },
      },
      {
        say: 'Click "Back to the presentation". The stage asks the relay for Board.',
        send: 'comeBack',
        expect: { presentation: 'theirs', mode: 'workspace', stageDocument: 'opening' },
      },
    ],
  },
  {
    name: 'A different person presents: the stage, and the view of before',
    steps: [
      ...INTO_THE_CALL,
      {
        say: 'Ana presents Slides. The page goes to the stage and asks the relay for the document.',
        send: 'presentationStarted',
        args: ['Ana Lima', SLIDES],
        expect: {
          presentation: 'theirs',
          mode: 'workspace',
          stageDocument: 'opening',
          panel: 'open',
        },
        emits: ['openStageDocument'],
      },
      {
        say: 'The relay gives the document. The stage shows it, read-only.',
        send: 'stageDocumentOpened',
        expect: { stageDocument: 'shown' },
      },
      {
        say: 'Click the Grid mode. The mode tabs are disabled on the stage, so nothing changes.',
        send: 'showGrid',
        expect: { mode: 'workspace', presentation: 'theirs' },
      },
      {
        say: 'Ana uses "Present this document" for Board. The stage opens Board.',
        send: 'presentationStarted',
        args: ['Ana Lima', BOARD],
        expect: { presentation: 'theirs', stageDocument: 'opening' },
        emits: ['openStageDocument'],
      },
      {
        say: 'The relay does not give Board. The stage says so, with Retry.',
        send: 'stageDocumentFailed',
        expect: { stageDocument: 'failed', presentation: 'theirs' },
      },
      {
        say: 'Click Retry.',
        send: 'retryStageDocument',
        expect: { stageDocument: 'opening' },
        emits: ['openStageDocument'],
      },
      {
        say: 'The relay gives Board.',
        send: 'stageDocumentOpened',
        expect: { stageDocument: 'shown' },
      },
      {
        say: 'Ana stops. The page is in the grid again, with the panel closed, as before.',
        send: 'presentationEnded',
        expect: { presentation: 'none', mode: 'grid', stageDocument: 'idle', panel: 'closed' },
        emits: ['restoreView'],
      },
    ],
  },
  {
    name: 'Take over the presentation',
    steps: [
      ...IN_THE_WORKSPACE,
      {
        say: 'Ana presents Slides. The page goes to the stage.',
        send: 'presentationStarted',
        args: ['Ana Lima', SLIDES],
        expect: { presentation: 'theirs', stageDocument: 'opening' },
      },
      { say: 'The relay gives the document.', send: 'stageDocumentOpened' },
      { say: 'Click Present.', send: 'togglePresent', expect: { menu: 'present' } },
      { say: 'Choose Board. The menu closes.', send: 'closeMenu', expect: { menu: 'closed' } },
      {
        say: 'The question "Ana Lima presents now" shows above the stage.',
        send: 'askTakeOver',
        args: [BOARD],
        expect: { presentation: 'takeOverAsked' },
      },
      {
        say: 'Press Esc. The question closes, and the person stays on the stage.',
        send: 'pressEscape',
        expect: { presentation: 'theirs', mode: 'workspace' },
      },
      {
        say: 'Choose Board again.',
        send: 'askTakeOver',
        args: [BOARD],
        expect: { presentation: 'takeOverAsked' },
      },
      {
        say: 'Click Cancel.',
        send: 'cancelTakeOver',
        expect: { presentation: 'theirs' },
      },
      {
        say: 'Choose Board one more time.',
        send: 'askTakeOver',
        args: [BOARD],
        expect: { presentation: 'takeOverAsked' },
      },
      {
        say: 'Click "Present Board". This person presents, and the workspace opens Board.',
        send: 'confirmTakeOver',
        expect: { presentation: 'mine', stageDocument: 'idle', document: 'opening' },
        emits: ['writePresentation', 'restoreView', 'loadDocument'],
      },
      {
        say: 'The relay gives Board.',
        send: 'documentOpened',
        args: [BOARD],
        expect: { presentation: 'mine', document: 'open' },
      },
      {
        say: 'Ana takes the presentation back with Slides. This page goes to the stage.',
        send: 'presentationStarted',
        args: ['Ana Lima', SLIDES],
        expect: { presentation: 'theirs', stageDocument: 'opening' },
        emits: ['openStageDocument'],
      },
      {
        say: 'Choose Slides in the Present menu. The question shows.',
        send: 'askTakeOver',
        args: [SLIDES],
        expect: { presentation: 'takeOverAsked' },
      },
      {
        say: 'Ana stops while the question shows. The question closes.',
        send: 'presentationEnded',
        expect: { presentation: 'none', mode: 'workspace' },
      },
    ],
  },
  {
    name: 'The end of a presentation: the presenter leaves, and a screen share',
    steps: [
      ...IN_THE_WORKSPACE,
      {
        say: 'Ana presents Slides.',
        send: 'presentationStarted',
        args: ['Ana Lima', SLIDES],
        expect: { presentation: 'theirs' },
      },
      {
        say: 'The browser of Ana closed: Ana is not among the people of the call. The page clears the presentation.',
        send: 'presenterLeft',
        expect: { presentation: 'none', stageDocument: 'idle', mode: 'workspace' },
        emits: ['clearPresentation', 'restoreView'],
      },
      {
        say: 'This person presents Slides.',
        send: 'present',
        args: [SLIDES],
        expect: { presentation: 'mine' },
        emits: ['writePresentation'],
      },
      {
        say: 'Click Present, then "Your screen or a window". The browser asks which screen.',
        send: 'shareScreen',
        expect: { screen: 'asking', presentation: 'mine' },
        emits: ['askScreen'],
      },
      {
        say: 'The person chooses a screen. A person has one shared thing at a time, so the presentation stops.',
        send: 'screenGranted',
        expect: { screen: 'mine', presentation: 'none' },
        emits: ['clearPresentation'],
      },
      {
        say: 'The person presents Slides again. The screen share stops.',
        send: 'present',
        args: [SLIDES],
        expect: { presentation: 'mine', screen: 'none' },
        emits: ['writePresentation', 'stopScreen'],
      },
      {
        say: 'Click Leave. The presentation of a person who is not in the call stops.',
        send: 'leave',
        expect: { page: 'left', presentation: 'none' },
        emits: ['leaveCall', 'clearPresentation'],
      },
    ],
  },
  {
    name: 'A host asks to mute',
    steps: [
      ...INTO_THE_CALL,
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
]
