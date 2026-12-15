import MeetRoom from '../components/demo/meet.gts'
import '../components/demo/hero.css'

/**
 * The meet page: start a room, send its link, and join the call. The server of
 * meet.inlay.ember-workbench.dev sends `/` to this route (docs-app/meet/Caddyfile). The
 * application template shows no guide chrome on this route.
 */
<template>
  <main class='hero-demo'>
    <h1>Inlay Meet</h1>
    <MeetRoom />
  </main>
</template>
