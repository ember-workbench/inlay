// The side panel of a meeting: a chat with three messages, two raised hands, a reaction and an
// agenda.
import { MeetingPanel } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { memoryMeeting } from './meeting-fakes.ts'

const NOW = 1_800_000_000_000
const now = () => NOW
const meeting = memoryMeeting()
meeting.say({ id: 'm1', user: 'ben', name: 'Ben Okafor', text: 'Hello all.', at: NOW - 60_000 })
meeting.say({ id: 'm2', user: 'ana', name: 'Ana Lima', text: 'Hi Ben.', at: NOW - 50_000 })
meeting.say({ id: 'm3', user: 'chi', name: 'Chi Nguyen', text: 'I am here.', at: NOW - 40_000 })
meeting.raiseHand({ user: 'chi', name: 'Chi Nguyen', at: NOW - 30_000 })
meeting.raiseHand({ user: 'ben', name: 'Ben Okafor', at: NOW - 20_000 })
meeting.react({ user: 'ben', name: 'Ben Okafor', reaction: 'clap', at: NOW - 1000 })
meeting.addAgendaItem({ id: 'news', title: 'News' })
meeting.addAgendaItem({ id: 'plans', title: 'Plans for January' })
meeting.setAgendaDone('news', true)

export const story = { name: 'Inlay/Meeting/Panel' }

export const template = <template>
  <Surface @title="The panel of Ana: chat, hands, reactions and agenda.">
    <MeetingPanel @meeting={{meeting}} @user="ana" @name="Ana Lima" @now={{now}} />
  </Surface>
</template>
