// A relay in memory for the Playwright tests of the meet page: the relay of `relay/`, on a PGlite
// database. It keeps the documents of a room and relays the signals of a call.
import { createRelay } from '../../relay/src/relay.ts'
import { database } from '../../relay/tests/helpers.ts'

const port = Number(process.env['RELAY_PORT'] ?? 5196)
const db = await database()
const relay = await createRelay({ db, listener: db, cronSecret: 'e2e', iceServers: [] })
relay.http.listen(port, '127.0.0.1', () => console.log(`e2e relay: port ${port}`))
