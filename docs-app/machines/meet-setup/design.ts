// Meet setup and Talk: the words and the wiring that the model does not carry.
import { defineDesign } from '@switchyard-ts/cli/design'
import { Agent, Engine, Mic, Reading, Room, SetupMachine, Voice } from './machine'

const REPLY = 'Board review, Friday at ten. Who comes?'
const WORDS = 'Board review on Friday'

/** What the big button says. */
function bigButton(m: SetupMachine): string {
  if (m.matches(Voice.Off) || m.matches(Voice.Failed)) return 'Talk'
  return m.matches(Mic.Muted) ? 'Muted: click to talk again' : 'Live: click to mute'
}

/** What the page shows while it waits. */
function placeholder(m: SetupMachine): string {
  if (m.matches(Agent.Thinking)) return 'The wave moves: the agent thinks'
  if (m.matches(Reading.Speaking)) return 'The bars follow the agent'
  if (m.matches(Room.Opening)) return 'Opening the room…'
  return '—'
}

export default defineDesign<SetupMachine>({
  title: 'Meet setup and Talk',
  summary:
    'The setup page of Inlay Meet: Talk with the agent, type to it, or fill the form by hand, then check the meeting and open its room. The page sends the clicks. The microphone, the speech engine, the agent and the speaker send each result as an event. Mute mutes the whole conversation: the microphone and the voice of the agent.',
  status: 'In review',
  owner: 'Inlay',
  changelog: [
    {
      date: '2026-12-21',
      author: 'Inlay',
      change:
        'First draft. It replaces the flags of SetupVoice (state, muted, readAloud, #answering, #skipped) and of MeetingSetup (mode, step, status).',
    },
    {
      date: '2026-12-21',
      author: 'Inlay',
      change:
        'The page runs this machine (packages/ember/src/setup-machine.ts). The Room region has the open of the room, with a failure. turnEnded ends the turn of the agent. The engine region follows browserHears and siteHears.',
    },
  ],
  machine: SetupMachine,
  links: [{ label: 'The design, live', href: 'https://claude.ai/artifact/QbLyyVzynZLATmUZW37Mb4' }],
  inputs: {},
  create: () => new SetupMachine(),
  events: {
    'The setup page': {
      useHand: { say: 'A click on By hand' },
      useAgent: { say: 'A click on With the agent' },
      review: { say: 'A click on Check the meeting' },
      back: {
        say: 'A click on Back of the bar, or on Back to the conversation, in the check step',
      },
      openRoom: { say: 'A click on Open the room: after the check, or by hand' },
      roomOpened: { say: 'The relay made the room and has the setup' },
      roomFailed: { say: 'The relay made no room' },
    },
    Talk: {
      talk: { say: 'A click on Talk to the agent, also after a failure' },
      hangUp: { say: 'A click on Type instead' },
      mute: { say: 'A click on the big button while it is live' },
      unmute: { say: 'A click on the big button while it is muted' },
      skip: { say: 'A click on Skip the rest, while the agent speaks' },
      readAloudOn: { say: 'The Read replies aloud switch goes on' },
      readAloudOff: { say: 'The Read replies aloud switch goes off' },
      chooseMicrophone: { say: 'A choice in the Microphone menu', args: ['headset'] },
    },
    'The microphone and the speech engine': {
      microphoneReady: { say: 'The browser gave the microphone' },
      microphoneBlocked: { say: 'The browser gave no microphone' },
      browserHears: { say: 'The speech engine of the browser started' },
      siteHears: { say: 'An engine of this site started' },
      wordsHeard: { say: 'The engine gave words, final or not', args: [WORDS] },
      engineDeaf: { say: 'The meter heard speech for 2 s and the browser engine gave no word' },
      engineFailed: { say: 'No engine can start' },
    },
    'The agent and its voice': {
      pauseEnded: { say: 'The person was quiet for the pause after the last word', args: [WORDS] },
      replyStarted: { say: 'The first words of the reply came', args: [REPLY] },
      replyDone: { say: 'The reply is complete, and the agent filled the form' },
      replyFailed: { say: 'The agent gave no reply' },
      speechBegan: { say: 'The speaker plays the first piece of the reply' },
      speechEnded: { say: 'The speaker played the last piece' },
      turnEnded: { say: 'The reply and its voice ended' },
    },
  },
  actions: {
    askMicrophone:
      'The page asks the browser for the chosen microphone. It sends microphoneReady or microphoneBlocked.',
    startEngine:
      'The page starts the first speech engine that works on the track, and sends browserHears or siteHears. The engine sends wordsHeard; the page sends pauseEnded after the pause, engineDeaf, or engineFailed.',
    stopEngine: 'The page stops the speech engine and turns the track off. The track stays open.',
    switchEngine:
      'The page stops the browser engine, starts the next engine on the same track, and says why.',
    askAgent:
      'The page sends the words to the agent and reads the stream. It sends replyStarted, then replyDone or replyFailed, then turnEnded when the voice ended too.',
    acknowledge:
      'The voice says a short word at once ("Okay", "Got it"), loaded when Talk starts, so the host hears that the page heard them. The reply starts after it.',
    speak:
      'The speaker reads the reply piece by piece while it streams. It sends speechBegan and speechEnded.',
    cancelSpeech: 'The speaker stops now and forgets the pieces that wait.',
    muteTrack: 'The page turns the microphone track off. No word goes to the engine or the agent.',
    unmuteTrack: 'The page turns the microphone track on, unless the agent has the turn.',
    switchMicrophone:
      'The page opens the chosen microphone and moves the meter and the engine to it.',
    releaseMicrophone: 'The page stops the track, the meter and the engine.',
    createRoom:
      'The page writes the setup into the meeting of the room. It sends roomOpened or roomFailed.',
  },
  watch: {
    'Big button': bigButton,
    Heard: m => m.hearing || '—',
    Reply: m => m.reply || '—',
    Engine: m => (m.matches(Engine.Browser) ? 'Words while you speak' : 'Words after a pause'),
    Placeholder: placeholder,
  },
  keys: {},
  tours: [
    {
      name: 'Talk, and the agent answers aloud',
      steps: [
        {
          say: 'The setup page shows Talk.',
          expect: { step: 'talk', mode: 'agent', voice: 'off' },
        },
        {
          say: 'Click Talk to the agent. The page asks for the microphone.',
          send: 'talk',
          expect: { voice: 'starting' },
          emits: ['askMicrophone'],
        },
        {
          say: 'The browser gives the microphone. The engine starts.',
          send: 'microphoneReady',
          expect: { voice: 'listening', mic: 'live' },
          emits: ['startEngine'],
        },
        {
          say: 'The speech engine of the browser hears.',
          send: 'browserHears',
          expect: { engine: 'browser' },
        },
        {
          say: 'The person speaks. The words show while the person speaks.',
          send: 'wordsHeard',
          args: [WORDS],
          expect: { voice: 'hearing' },
        },
        {
          say: 'The pause ends. The words go to the agent, and the engine stops, so the agent does not hear itself. The wave moves.',
          send: 'pauseEnded',
          args: [WORDS],
          expect: { agent: 'thinking', voice: 'waiting' },
          emits: ['askAgent', 'acknowledge', 'stopEngine'],
        },
        {
          say: 'The first words come. The speaker reads them now.',
          send: 'replyStarted',
          args: [REPLY],
          expect: { agent: 'answering' },
          emits: ['speak'],
        },
        {
          say: 'The speaker plays. The bars follow the agent.',
          send: 'speechBegan',
          expect: { reading: 'speaking' },
        },
        {
          say: 'The reply is complete.',
          send: 'replyDone',
          expect: { agent: 'idle', voice: 'waiting' },
        },
        { say: 'The speaker ends.', send: 'speechEnded', expect: { reading: 'quiet' } },
        {
          say: 'The turn ends. The page listens again.',
          send: 'turnEnded',
          expect: { voice: 'listening' },
          emits: ['startEngine'],
        },
      ],
    },
    {
      name: 'The big button mutes the conversation in each state',
      steps: [
        { say: 'Click Talk to the agent.', send: 'talk', expect: { voice: 'starting' } },
        {
          say: 'Click the big button while the page waits for the microphone.',
          send: 'mute',
          expect: { mic: 'muted' },
          emits: ['muteTrack'],
        },
        {
          say: 'The browser gives the microphone. The track stays off, so no engine starts.',
          send: 'microphoneReady',
          expect: { voice: 'listening', mic: 'muted' },
        },
        {
          say: 'Click the big button. The page hears the person again.',
          send: 'unmute',
          expect: { mic: 'live' },
          emits: ['unmuteTrack', 'startEngine'],
        },
        {
          say: 'The person speaks.',
          send: 'wordsHeard',
          args: ['Board review'],
          expect: { voice: 'hearing' },
        },
        {
          say: 'The pause ends. The words go to the agent.',
          send: 'pauseEnded',
          args: ['Board review'],
          expect: { voice: 'waiting', agent: 'thinking' },
        },
        {
          say: 'The reply comes.',
          send: 'replyStarted',
          args: [REPLY],
          expect: { agent: 'answering' },
        },
        { say: 'The agent speaks.', send: 'speechBegan', expect: { reading: 'speaking' } },
        {
          say: 'Click the big button while the agent speaks. The agent stops, and the microphone is off.',
          send: 'mute',
          expect: { mic: 'muted', reading: 'quiet' },
          emits: ['muteTrack', 'cancelSpeech'],
        },
        { say: 'The reply ends.', send: 'replyDone', expect: { agent: 'idle' } },
        {
          say: 'The turn ends. The page waits, muted, with no engine.',
          send: 'turnEnded',
          expect: { voice: 'listening', mic: 'muted' },
        },
      ],
    },
    {
      name: 'Stop the voice of the agent',
      steps: [
        { say: 'Click Talk to the agent.', send: 'talk' },
        { say: 'The microphone is ready.', send: 'microphoneReady' },
        { say: 'The person speaks.', send: 'wordsHeard', args: ['Hello'] },
        { say: 'The pause ends. The words go to the agent.', send: 'pauseEnded', args: ['Hello'] },
        { say: 'The reply comes.', send: 'replyStarted', args: [REPLY] },
        { say: 'The agent speaks.', send: 'speechBegan', expect: { reading: 'speaking' } },
        {
          say: 'Click Skip the rest. The voice stops. The text of the reply stays.',
          send: 'skip',
          expect: { reading: 'skipped', agent: 'answering', mic: 'live' },
          emits: ['cancelSpeech'],
        },
        {
          say: 'The reply ends. The next reply is read again.',
          send: 'replyDone',
          expect: { reading: 'quiet' },
        },
        {
          say: 'The turn ends. The page listens again.',
          send: 'turnEnded',
          expect: { voice: 'listening' },
          emits: ['startEngine'],
        },
      ],
    },
    {
      name: 'The browser engine hears nothing, so this site hears the person',
      steps: [
        { say: 'Click Talk to the agent.', send: 'talk' },
        { say: 'The microphone is ready.', send: 'microphoneReady' },
        { say: 'The browser engine hears.', send: 'browserHears', expect: { engine: 'browser' } },
        {
          say: 'The meter hears speech, but the browser engine gives no word for 2 s.',
          send: 'engineDeaf',
          expect: { engine: 'server', voice: 'listening' },
          emits: ['switchEngine'],
        },
        {
          say: 'The engine of the site gives the words.',
          send: 'wordsHeard',
          args: ['Friday'],
          expect: { voice: 'hearing' },
        },
      ],
    },
    {
      name: 'No microphone, then try again',
      steps: [
        { say: 'Click Talk to the agent.', send: 'talk' },
        {
          say: 'The browser gives no microphone.',
          send: 'microphoneBlocked',
          expect: { voice: 'failed' },
        },
        {
          say: 'Click Talk to the agent again.',
          send: 'talk',
          expect: { voice: 'starting' },
          emits: ['askMicrophone'],
        },
      ],
    },
    {
      name: 'The check comes before the room, and Back of the check step keeps the setup',
      steps: [
        {
          say: 'In the interview the bar has no Open the room. An open sends nothing.',
          send: 'openRoom',
          expect: { step: 'talk', room: 'draft' },
        },
        { say: 'Click Check the meeting.', send: 'review', expect: { step: 'check' } },
        {
          say: 'Click Back in the bar. The interview comes back with the same setup.',
          send: 'back',
          expect: { step: 'talk', room: 'draft' },
        },
        { say: 'Click Check the meeting again.', send: 'review', expect: { step: 'check' } },
        {
          say: 'Click Open the room.',
          send: 'openRoom',
          expect: { room: 'opening' },
          emits: ['createRoom'],
        },
      ],
    },
    {
      name: 'Check the meeting and open its room',
      steps: [
        { say: 'Click Talk to the agent.', send: 'talk' },
        {
          say: 'The microphone is ready.',
          send: 'microphoneReady',
          expect: { voice: 'listening' },
        },
        {
          say: 'Click Check the meeting. Talk stops and the microphone goes.',
          send: 'review',
          expect: { step: 'check', voice: 'off' },
          emits: ['releaseMicrophone'],
        },
        {
          say: 'Click Back to the conversation.',
          send: 'back',
          expect: { step: 'talk', voice: 'off' },
        },
        { say: 'Click Check the meeting again.', send: 'review', expect: { step: 'check' } },
        {
          say: 'Click Open the room.',
          send: 'openRoom',
          expect: { room: 'opening' },
          emits: ['createRoom'],
        },
        {
          say: 'The relay made no room. The page says so.',
          send: 'roomFailed',
          expect: { room: 'failed' },
        },
        { say: 'Click Open the room again.', send: 'openRoom', expect: { room: 'opening' } },
        { say: 'The relay made the room.', send: 'roomOpened', expect: { room: 'open' } },
      ],
    },
  ],
})
