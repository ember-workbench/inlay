import MeetRoom from '../components/demo/meet.gts'
import '../components/demo/hero.css'
import '../components/demo/meet.css'

const FONT =
  'https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap'

/**
 * The meet page: start a room, send its link, and join the call. The server of
 * meet.inlay.ember-workbench.dev sends `/` to this route (docs-app/meet/Caddyfile). The
 * application template shows no guide chrome on this route. The page has the Throughline
 * livery (meet.css), with the Archivo font.
 */
<template>
  <link rel='stylesheet' href={{FONT}} />
  <main class='hero-demo meet-page'>
    <h1>Inlay Meet</h1>
    <MeetRoom />
  </main>
</template>
