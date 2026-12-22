// Serves docs/site of this checkout on E2E_SITE_PORT (playwright.config.ts).
import { fileURLToPath } from 'node:url'
import { serve } from '../scripts/site-links.mjs'

const port = Number(process.env['E2E_SITE_PORT'])
await serve(fileURLToPath(new URL('../docs/site', import.meta.url)), { port })
