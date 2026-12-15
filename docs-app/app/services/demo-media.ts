// The camera and the microphone of the meeting demo. The tests register a different one with a
// fake camera, because a test browser has no camera.
import Service from '@ember/service'
import type { MeetingDevices } from '@inlay-ts/ember'

export default class DemoMediaService extends Service {
  get devices(): MeetingDevices | undefined {
    return typeof navigator === 'undefined' ? undefined : navigator.mediaDevices
  }
}

declare module '@ember/service' {
  interface Registry {
    'demo-media': DemoMediaService
  }
}
