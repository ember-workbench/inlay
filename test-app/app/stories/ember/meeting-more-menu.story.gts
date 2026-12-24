// The More menu of the call for an app with its own controls. The media is fake (NFR-B1).
import { Button } from '@ember-joinery/ember'
import { MeetingCall, MeetingMoreMenu } from '@inlay-ts/ember'
import Surface from './surface.gts'
import { fakeAudio, FakeCall, fakeVideo, memoryMeeting, nameOf } from './meeting-fakes.ts'

const call = new FakeCall()
call.publish('video', fakeVideo('Ana'))
call.publish('audio', fakeAudio())
call.join()
call.addPeer('ben', { colour: '#581c87' })
const meeting = memoryMeeting()

export const story = { name: 'Inlay/Meeting/Call, the More menu of an app' }

export const template = <template>
  <Surface @title="The app has one button of its own. The menu has the options of the call.">
    <MeetingCall
      @call={{call}}
      @name="Ana Lima"
      @nameOf={{nameOf}}
      @meeting={{meeting}}
      @user="ana"
    >
      <:controls as |controls|>
        <MeetingMoreMenu @controls={{controls}} as |trigger|>
          <Button {{trigger}}>Options of the call</Button>
        </MeetingMoreMenu>
      </:controls>
    </MeetingCall>
  </Surface>
</template>
