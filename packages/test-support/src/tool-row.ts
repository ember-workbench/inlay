import { Harness, role } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * A row of tools of a demo: buttons with a name. Use
 * `ToolRowHarness.at(env, role('toolbar'), [pane])` for the row of one person.
 */
@Harness({ host: role('toolbar') })
export class ToolRowHarness extends InlayHarness {
  /** Clicks the tool `name`. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** The names of the tools that are on, for example `Bold`. */
  async pressed(): Promise<string[]> {
    return this.#names(async tool => (await tool.attribute('aria-pressed')) === 'true')
  }

  /** The names of the tools that a person cannot use now. */
  async off(): Promise<string[]> {
    return this.#names(async tool => (await tool.attribute('disabled')) !== null)
  }

  async #names(
    test: (tool: { attribute(name: string): Promise<string | null> }) => Promise<boolean>,
  ): Promise<string[]> {
    const tools = await this.elementBy(role('button')).filter(test)
    return Promise.all(tools.map(async tool => (await tool.attribute('aria-label')) ?? ''))
  }
}
