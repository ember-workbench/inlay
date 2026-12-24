// The entry of the Vercel Function (ADR 0003). Vercel calls the HTTP server that this module
// exports, for each request and each WebSocket. The Postgres bus joins the instances.
import { readEnv } from '../src/env.ts'
import { startRelay } from '../src/start.ts'

const { relay } = await startRelay(readEnv(process.env))

export default relay.http
