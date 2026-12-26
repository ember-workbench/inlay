import {
  setupApplicationTest as upstreamSetupApplicationTest,
  setupRenderingTest as upstreamSetupRenderingTest,
  setupTest as upstreamSetupTest,
  type SetupTestOptions,
} from 'ember-qunit'
import { SCHEME_ATTRIBUTE } from 'docs-app/color-scheme'
import type { Scheme } from 'docs-app/color-scheme'
import { setMapService } from '../../app/components/demo/map-service.ts'

// No test asks a map service: a map shows the plain land.
setMapService(() => undefined)

/**
 * Sets the scheme of the guide for each test of `hooks`: `data-scheme` on `<html>` (see
 * app/color-scheme.ts). Without it, a local browser can follow the dark scheme of the system.
 */
function useScheme(hooks: NestedHooks, scheme: Scheme) {
  hooks.beforeEach(() => document.documentElement.setAttribute(SCHEME_ATTRIBUTE, scheme))
  hooks.afterEach(() => document.documentElement.removeAttribute(SCHEME_ATTRIBUTE))
}

/**
 * The tests audit the light colours by default, as CI does. A module that calls
 * `useScheme(hooks, 'dark')` after this audits the dark colours.
 */
function setupApplicationTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupApplicationTest(hooks, options)
  useScheme(hooks, 'light')
}

function setupRenderingTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupRenderingTest(hooks, options)
  useScheme(hooks, 'light')
}

function setupTest(hooks: NestedHooks, options?: SetupTestOptions) {
  upstreamSetupTest(hooks, options)
}

export { setupApplicationTest, setupRenderingTest, setupTest, useScheme }
