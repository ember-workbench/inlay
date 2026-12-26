import { Harness, label, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * The app window of a demo page of the guide: a title bar with the name of the app, the name of
 * the file and the people in the document, a toolbar, a body and a status bar. Each pane of a
 * demo has one window. Use `AppWindowHarness.at(env, host, [role('group', { name })])` for the
 * window of one pane.
 */
@Harness({ host: testId('demo-app-window') })
export class AppWindowHarness extends InlayHarness {
  /** The name of the app, for example `Docs`. */
  async app(): Promise<string> {
    return (await this.elementBy(testId('demo-app-name')).text()).trim()
  }

  /** The name of the file. */
  async title(): Promise<string> {
    return this.elementBy(label('File name')).inputValue()
  }

  /** Types `name` as the name of the file, in place of the name. */
  async rename(name: string): Promise<void> {
    await this.elementBy(label('File name')).fill(name)
  }

  /** The names of the people in the document, the person of the window first. */
  async people(): Promise<string[]> {
    return (await this.elementBy(testId('demo-app-person')).texts()).map(name => name.trim())
  }

  /** The text of the status bar, on one line. */
  async status(): Promise<string> {
    return (await this.elementBy(testId('demo-app-status')).text()).replace(/\s+/g, ' ').trim()
  }

  /** The value of the field with the label `name` in the window, for example `Slide title`. */
  async field(name: string): Promise<string> {
    return this.elementBy(label(name)).inputValue()
  }

  /** Types `value` in the field with the label `name`, in place of its value. */
  async fill(name: string, value: string): Promise<void> {
    await this.elementBy(label(name)).fill(value)
  }

  /** Types `value` in the field with the label `name`, and presses Enter: for example a new tag. */
  async enter(name: string, value: string): Promise<void> {
    await this.fill(name, value)
    await this.elementBy(label(name)).press('Enter')
  }

  /** Presses `key` in the field with the label `name`. */
  async key(name: string, key: string): Promise<void> {
    await this.elementBy(label(name)).press(key)
  }

  /** Chooses the option `option` of the select with the label `name`, for example `Lane`. */
  async choose(name: string, option: string): Promise<void> {
    await this.elementBy(label(name)).selectOption(option)
  }

  /** Clicks the checkbox with the accessible name `name`. */
  async toggle(name: string): Promise<void> {
    await this.elementBy(role('checkbox', { name })).click()
  }

  /** True when the checkbox with the accessible name `name` is checked. */
  async isChecked(name: string): Promise<boolean> {
    return (await this.elementBy(role('checkbox', { name })).attribute('aria-checked')) === 'true'
  }

  /** Clicks the button with the accessible name `name`, for example `New slide`. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }
}
