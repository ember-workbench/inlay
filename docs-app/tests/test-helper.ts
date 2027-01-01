import Application from 'docs-app/app'
import config from 'docs-app/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { setup } from 'qunit-dom'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'
import { inShard, missed } from './shard.ts'

// The harnessed matchers and the `should` assertions, once for all test files.
// `testId('x')` finds `data-test-x`.
install(QUnit)
configure({ testIdAttribute: 'data-test-*' })

// `?shard=1/3` runs one part of the tests. testem.cjs gives it from `GUIDE_SHARD`.
const shard = new URLSearchParams(location.search).get('shard')
/** The tests that QUnit asked the shard for. */
const asked = new Set<string>()
if (shard !== null) {
  const inThis = inShard(shard)
  QUnit.config.testFilter = test => {
    asked.add(test.testId)
    return inThis(test)
  }
}

export function start() {
  setApplication(Application.create(config.APP))
  setup(QUnit.assert)
  setupEmberOnerrorValidation()
  if (shard !== null) {
    const wrong = missed(QUnit.config.modules, asked)
    // A failed test, because testem does not report a global error of QUnit.
    if (wrong.length > 0) {
      QUnit.config.testFilter = null
      QUnit.module('the shards of the guide tests')
      QUnit.test('each test is in one shard', assert => assert.deepEqual(wrong, []))
    }
  }
  qunitStart()
}
