import { Harness, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * The versions panel of the storage demo of the guide: "Add a note", "Save version", and one row
 * for each saved version, the newest first. Each row that is not the newest has "Restore".
 */
@Harness({ host: role('region', { name: 'Versions' }) })
export class VersionsHarness extends InlayHarness {
  /** The name of each version, the newest first, for example `Version 2`. */
  async versions(): Promise<string[]> {
    return (await this.elementBy(testId('demo-version-name')).texts()).map(name =>
      name.replace(/\s+/g, ' ').trim(),
    )
  }

  /** The detail of each version, the newest first, for example `11 items`. */
  async details(): Promise<string[]> {
    return (await this.elementBy(testId('demo-version-detail')).texts()).map(text =>
      text.replace(/\s+/g, ' ').trim(),
    )
  }

  /** The text of the status line, for example `Saved: version 2`. */
  async status(): Promise<string> {
    return (await this.elementBy(testId('demo-versions-status')).text()).replace(/\s+/g, ' ').trim()
  }

  /** Adds a sticky note to the whiteboard. */
  async addNote(): Promise<void> {
    await this.elementBy(role('button', { name: 'Add a note' })).click()
  }

  /** Saves the whiteboard as a new version. */
  async save(): Promise<void> {
    await this.elementBy(role('button', { name: 'Save version' })).click()
  }

  /** Restores the version `n`: the storage saves it again as the newest version. */
  async restore(n: number): Promise<void> {
    await this.elementBy(role('button', { name: `Restore version ${n}` })).click()
  }
}
