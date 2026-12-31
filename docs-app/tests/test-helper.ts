import Application from 'docs-app/app'
import config from 'docs-app/config/environment'
import * as QUnit from 'qunit'
import { setApplication } from '@ember/test-helpers'
import { setup } from 'qunit-dom'
import { configure } from '@harnessed-ts/core'
import { install } from '@harnessed-ts/qunit'
import '@harnessed-ts/should/register'
import { start as qunitStart, setupEmberOnerrorValidation } from 'ember-qunit'
import { inShard } from './shard.ts'

// The harnessed matchers and the `should` assertions, once for all test files.
// `testId('x')` finds `data-test-x`.
install(QUnit)
configure({ testIdAttribute: 'data-test-*' })

// `?shard=1/3` runs one part of the tests. testem.cjs gives it from `GUIDE_SHARD`.
const shard = new URLSearchParams(location.search).get('shard')
if (shard !== null) QUnit.config.testFilter = inShard(shard)

export function start() {
  setApplication(Application.create(config.APP))
  setup(QUnit.assert)
  setupEmberOnerrorValidation()
  qunitStart()
}
