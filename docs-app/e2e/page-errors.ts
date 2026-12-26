// Each test of the meet page fails when a page of it throws an error that nothing catches. The gate
// runs the tests on a development build, where Ember checks the page more: an update of a value
// that the same render already read is an error there, and the page then shows nothing. A production
// build does not check it.
import { expect, test } from '@playwright/test'
import type { BrowserContext } from '@playwright/test'

let errors: string[] = []

/** The errors that the pages of the running test threw until now. */
export const pageErrors = (): readonly string[] => errors

const watch = (context: BrowserContext) =>
  context.on('weberror', error => errors.push(error.error().message))

/** Call it one time at the top of a file of tests. It is for each test of the file. */
export function failOnPageErrors(): void {
  let restore = () => {}

  test.beforeEach(({ browser, context }) => {
    errors = []
    watch(context)
    // A second person of a test has a context of their own.
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async options => {
      const made = await newContext(options)
      watch(made)
      return made
    }
    restore = () => (browser.newContext = newContext)
  })

  test.afterEach(() => {
    restore()
    expect(errors, 'errors that nothing catches in a page').toEqual([])
  })
}
