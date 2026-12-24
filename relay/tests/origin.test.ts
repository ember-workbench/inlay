import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { allowedOrigin } from '../src/origin.ts'

describe('allowedOrigin', () => {
  it('allows the two Workbench sites, the meet page and localhost on any port', () => {
    for (const origin of [
      'https://joegaudet.com',
      'https://ember-workbench.dev',
      'https://meet.inlay.ember-workbench.dev',
      'http://localhost',
      'http://localhost:4200',
    ]) {
      assert.ok(allowedOrigin(origin), origin)
    }
  })

  it('refuses every other origin', () => {
    for (const origin of [
      undefined,
      '',
      'null',
      'http://joegaudet.com',
      'https://evil.ember-workbench.dev',
      'https://ember-workbench.dev.evil.com',
      'https://ember-workbench.dev:8443',
      'http://127.0.0.1:4200',
      'https://localhost:4200',
      'http://localhost.evil.com',
      'http://localhost:4200/path',
    ]) {
      assert.equal(allowedOrigin(origin), false, String(origin))
    }
  })
})
