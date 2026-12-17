import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readEnv, readPort } from '../src/env.ts'

describe('readEnv', () => {
  it('refuses to start without DATABASE_URL or DATABASE_LISTEN_URL', () => {
    assert.throws(() => readEnv({}), /DATABASE_URL/)
    assert.throws(() => readEnv({ DATABASE_URL: 'postgres://pool' }), /DATABASE_LISTEN_URL/)
  })

  it('gives the two URLs and the cron secret', () => {
    const env = { DATABASE_URL: 'postgres://pool', DATABASE_LISTEN_URL: 'postgres://direct' }
    assert.deepEqual(readEnv({ ...env, CRON_SECRET: 's' }), {
      url: 'postgres://pool',
      listenUrl: 'postgres://direct',
      cronSecret: 's',
      iceServers: [],
      archiveRetentionMs: 7 * 24 * 60 * 60 * 1000,
      archiveMaxBytes: 200 * 1024 * 1024,
    })
  })
})

describe('readEnv: INLAY_ICE_SERVERS', () => {
  const env = { DATABASE_URL: 'postgres://pool', DATABASE_LISTEN_URL: 'postgres://direct' }

  it('gives no ICE server when the variable is missing or empty', () => {
    assert.deepEqual(readEnv(env).iceServers, [])
    assert.deepEqual(readEnv({ ...env, INLAY_ICE_SERVERS: '' }).iceServers, [])
    assert.deepEqual(readEnv({ ...env, INLAY_ICE_SERVERS: '  ' }).iceServers, [])
  })

  it('reads a JSON list of STUN and TURN servers', () => {
    const servers = [
      { urls: 'stun:stun.example.org:3478' },
      {
        urls: ['turn:turn.example.org:3478?transport=udp', 'turns:turn.example.org:5349'],
        username: 'demo',
        credential: 'secret',
      },
    ]
    assert.deepEqual(
      readEnv({ ...env, INLAY_ICE_SERVERS: JSON.stringify(servers) }).iceServers,
      servers,
    )
  })

  it('keeps only the known fields of each server', () => {
    const value = JSON.stringify([{ urls: 'stun:a.example', other: 1 }])
    assert.deepEqual(readEnv({ ...env, INLAY_ICE_SERVERS: value }).iceServers, [
      { urls: 'stun:a.example' },
    ])
  })

  it('refuses a value that is not a list of ICE servers, with the name of the variable', () => {
    for (const value of [
      'stun:a.example',
      '{"urls":"stun:a.example"}',
      '[1]',
      '[{}]',
      '[{"urls":[]}]',
      '[{"urls":"http://a.example"}]',
      '[{"urls":["stun:a.example", 2]}]',
      '[{"urls":"turn:a.example","username":1}]',
      '[{"urls":"turn:a.example","credential":true}]',
    ]) {
      assert.throws(() => readEnv({ ...env, INLAY_ICE_SERVERS: value }), /INLAY_ICE_SERVERS/, value)
    }
  })
})

describe('readPort', () => {
  it('gives 8080 when PORT is missing or empty', () => {
    assert.equal(readPort({}), 8080)
    assert.equal(readPort({ PORT: '' }), 8080)
  })

  it('gives the port of PORT', () => {
    assert.equal(readPort({ PORT: '3000' }), 3000)
  })

  it('refuses a PORT that is not a port number', () => {
    assert.throws(() => readPort({ PORT: 'abc' }), /PORT/)
    assert.throws(() => readPort({ PORT: '70000' }), /PORT/)
    assert.throws(() => readPort({ PORT: '0' }), /PORT/)
  })
})

describe('readEnv: the archive of the meeting rooms (ADR 0009)', () => {
  const env = { DATABASE_URL: 'postgres://pool', DATABASE_LISTEN_URL: 'postgres://direct' }
  const DAY = 24 * 60 * 60 * 1000

  it('keeps an archive 7 days and all archives to 200 MB by default', () => {
    assert.equal(readEnv(env).archiveRetentionMs, 7 * DAY)
    assert.equal(readEnv(env).archiveMaxBytes, 200 * 1024 * 1024)
  })

  it('reads INLAY_ARCHIVE_RETENTION_DAYS and INLAY_ARCHIVE_MAX_BYTES', () => {
    const read = readEnv({
      ...env,
      INLAY_ARCHIVE_RETENTION_DAYS: '30',
      INLAY_ARCHIVE_MAX_BYTES: '1000000',
    })
    assert.equal(read.archiveRetentionMs, 30 * DAY)
    assert.equal(read.archiveMaxBytes, 1_000_000)
  })

  it('refuses a value that is not a whole number of 0 or more', () => {
    for (const value of ['-1', '1.5', 'seven', '1e3']) {
      assert.throws(() => readEnv({ ...env, INLAY_ARCHIVE_RETENTION_DAYS: value }), /RETENTION/)
      assert.throws(() => readEnv({ ...env, INLAY_ARCHIVE_MAX_BYTES: value }), /MAX_BYTES/)
    }
  })
})
