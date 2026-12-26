// The `test` of the meet page: each test fails when a page of it throws an error that nothing
// catches. The gate runs the tests on a development build, where Ember checks the page more: an
// update of a value that the same render already read is an error there, and the page then shows
// nothing. A production build does not check it.
import { expect, test as base } from '@playwright/test'
import type { BrowserContext } from '@playwright/test'

export { expect }

export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: [
    async ({ browser, context }, use) => {
      const errors: string[] = []
      const watch = (one: BrowserContext) =>
        one.on('weberror', error => errors.push(error.error().message))
      watch(context)
      // A second person of a test has a context of their own.
      const newContext = browser.newContext.bind(browser)
      browser.newContext = async options => {
        const made = await newContext(options)
        watch(made)
        return made
      }
      await use(errors)
      browser.newContext = newContext
      expect(errors, 'errors that nothing catches in a page').toEqual([])
    },
    { auto: true },
  ],
})
