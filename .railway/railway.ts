// The Railway project of the Inlay meeting: the meet page, its setup agent, the relay and the
// transcription. `railway config plan` shows the changes, `railway config apply` makes them.
// Each service deploys from main after CI passes. Secret values stay in Railway (`preserve()`).
import {
  bucket,
  defineRailway,
  github,
  postgres,
  preserve,
  project,
  service,
  volume,
} from 'railway/iac'

const REPO = 'ember-workbench/inlay'

/** A service built from one Dockerfile of the repo, deployed from main when its files change. */
const dockerService = (name: string, dockerfile: string, watch: string[], rest: object) =>
  service(name, {
    // `checkSuites` is "Wait for CI": a commit with a failed workflow does not deploy.
    source: github(REPO, { branch: 'main', checkSuites: true }),
    build: {
      builder: 'DOCKERFILE',
      dockerfilePath: dockerfile,
      watchPatterns: [...watch, 'pnpm-lock.yaml'],
    },
    replicas: { iad: 1 },
    ...rest,
  })

export default defineRailway(() => {
  const Postgres = postgres('Postgres', {
    region: 'iad',
    volume: { allowOnlineResize: true, region: 'iad', sizeMB: 50000 },
  })
  Postgres.deploy = { multiRegionConfig: { iad: { numReplicas: 1 } } }
  Postgres.networking = { privateNetworkEndpoint: 'postgres' }
  const postgresVolume = volume('postgres-volume', {
    alerts: { usage: { '100': {}, '80': {}, '95': {} } },
    allowOnlineResize: true,
    region: 'iad',
    sizeMB: 50000,
  })

  // The archives of the meeting rooms (ADR 0003). A bucket of Railway is always private. Its region
  // cannot change after it is made.
  const archives = bucket('inlay-archives', { region: 'iad' })

  const relay = dockerService('inlay-relay', 'relay/Dockerfile', ['relay/**', 'packages/**'], {
    deploy: { healthcheckPath: '/healthz' },
    domains: ['inlay-relay.ember-workbench.dev'],
    env: {
      PORT: '8080',
      DATABASE_URL: '${{Postgres.DATABASE_URL}}',
      DATABASE_LISTEN_URL: '${{Postgres.DATABASE_URL}}',
      CRON_SECRET: preserve(),
      INLAY_ICE_SERVERS: preserve(),
      // Railway gives the values of the bucket, the credentials too, when the relay starts.
      INLAY_ARCHIVE_BUCKET: '${{inlay-archives.BUCKET}}',
      INLAY_ARCHIVE_REGION: '${{inlay-archives.REGION}}',
      INLAY_ARCHIVE_ENDPOINT: '${{inlay-archives.ENDPOINT}}',
      INLAY_ARCHIVE_ACCESS_KEY_ID: '${{inlay-archives.ACCESS_KEY_ID}}',
      INLAY_ARCHIVE_SECRET_ACCESS_KEY: '${{inlay-archives.SECRET_ACCESS_KEY}}',
      // A new bucket of Railway refuses an address with the bucket in the path.
      INLAY_ARCHIVE_URL_STYLE: 'virtual',
      // The page of a share link is the index.html of the meet page, with the card of the
      // meeting in its head (relay/src/share.ts).
      MEET_INDEX_URL: 'http://inlay-meet.railway.internal:8080/index.html',
    },
  })

  // Calls the purge of the old rooms once a day, as Vercel Cron did, over the private network.
  const relayPurge = dockerService('inlay-relay-purge', 'relay/Dockerfile', ['relay/src/**'], {
    deploy: {
      cronSchedule: '17 3 * * *',
      restartPolicyType: 'NEVER',
      startCommand:
        "node -e \"fetch('http://inlay-relay.railway.internal:8080/api/cron/purge',{headers:{authorization:'Bearer '+process.env.CRON_SECRET}}).then(async r=>{console.log(r.status,await r.text());process.exit(r.ok?0:1)})\"",
    },
    env: { CRON_SECRET: '${{inlay-relay.CRON_SECRET}}' },
  })

  const agent = dockerService(
    'meet-agent',
    'meet-agent/Dockerfile',
    ['meet-agent/**', 'packages/core/**', 'relay/src/origin.ts'],
    {
      deploy: { healthcheckPath: '/health' },
      // Low effort: the same meetings in 5 timed turns, and about 0.5 to 1 s sooner.
      env: { PORT: '8080', ANTHROPIC_API_KEY: preserve(), MEET_AGENT_EFFORT: 'low' },
    },
  )

  const transcribe = dockerService(
    'inlay-transcribe',
    'transcribe/Dockerfile',
    ['transcribe/**', 'relay/src/origin.ts'],
    {
      // The key of AssemblyAI: set in Railway, never in the repo.
      env: { ASSEMBLYAI_API_KEY: preserve() },
    },
  )

  // The VITE_ values are build arguments: Vite writes them into the page.
  const meet = dockerService(
    'inlay-meet',
    'docs-app/meet/Dockerfile',
    ['docs-app/**', 'packages/**', 'test-app/**'],
    {
      domains: ['meet.inlay.ember-workbench.dev'],
      env: {
        PORT: preserve(),
        VITE_INLAY_RELAY: 'wss://inlay-relay.ember-workbench.dev',
        VITE_MEET_AGENT: 'https://${{meet-agent.RAILWAY_PUBLIC_DOMAIN}}',
        VITE_MEET_TRANSCRIBE: preserve(),
        // The transcript server sends English to AssemblyAI: the page says that a third party hears it.
        VITE_MEET_TRANSCRIBE_THIRD_PARTY: 'true',
        // Caddy sends a share link and its card picture to the relay (docs-app/meet/Caddyfile).
        INLAY_RELAY_HTTP: 'http://inlay-relay.railway.internal:8080',
      },
    },
  )

  return project('workbench', {
    variables: { managed: true },
    resources: [Postgres, postgresVolume, archives, relay, relayPurge, agent, transcribe, meet],
  })
})
