import MeetRoom from '../components/demo/meet.gts'
import '../components/demo/meet.css'

/**
 * The meet page: start a room, send its link, and join the call. The server of
 * meet.inlay.ember-workbench.dev sends `/` to this route (docs-app/meet/Caddyfile). The
 * application template shows no guide chrome on this route. The page is in the Joinery
 * `AppShell`, so it has the layout of the device: a desktop, a phone or the iPhone Duo. The page has the Inlay
 * colours of the guide (meet.css), in the light and the dark scheme.
 */
<template>
  <div class='meet-page'>
    <MeetRoom />
  </div>
</template>
