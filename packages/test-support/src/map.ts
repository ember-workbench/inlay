import { Harness, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/** A harness that reads which of its toggle buttons are on. */
class PressedHarness extends InlayHarness {
  /** The texts of the elements `id` that have the value `true` in `attribute`. */
  protected async pressedTexts(id: string, attribute = 'aria-pressed'): Promise<string[]> {
    const all = this.elementBy(testId(id))
    const texts = await all.texts()
    const pressed: string[] = []
    for (const [index, text] of texts.entries())
      if ((await all.nth(index).attribute(attribute)) === 'true')
        pressed.push(text.replace(/\s+/g, ' ').trim())
    return pressed
  }
}

/** The camera of a map: the centre, the zoom, the bearing and the pitch. */
export interface MapCamera {
  lng: number
  lat: number
  zoom: number
  bearing: number
  pitch: number
}

/** `<Inlay::MapFollow>`: follow mode for a map. `state()` is `idle` or `following`. */
@Harness({ host: testId('inlay-map') })
export class MapHarness extends PressedHarness {
  /** The camera that the component gives to the map. */
  async camera(): Promise<MapCamera | null> {
    const text = await this.self.attribute('data-camera')
    return text ? (JSON.parse(text) as MapCamera) : null
  }

  /** The names of the people that the user can follow. */
  async people(): Promise<string[]> {
    return this.elementBy(testId('inlay-map-person')).texts()
  }

  /** The text of the chip of the person that the user follows, for example `Following Ben`. */
  async pressed(): Promise<string[]> {
    return this.pressedTexts('inlay-map-follow', 'data-followed')
  }

  /** The colour of the frame of the map during follow, or null when there is no frame. */
  async frame(): Promise<string | null> {
    const frame = this.elementBy(testId('inlay-map-frame'))
    return (await frame.count()) ? frame.attribute('data-color') : null
  }

  /** The pointers of the other people that the component yields: the name and the place. */
  async pointers(): Promise<{ name: string; lng: number; lat: number }[]> {
    return JSON.parse((await this.self.attribute('data-pointers')) ?? '[]') as {
      name: string
      lng: number
      lat: number
    }[]
  }

  /** Clicks the chip of the person `name`: it follows the person, or stops follow of that person. */
  async follow(name: string): Promise<void> {
    const index = (await this.people()).indexOf(name)
    if (index === -1) throw new Error(`The map has nobody named "${name}" to follow.`)
    await this.elementBy(testId('inlay-map-follow')).nth(index).click()
  }

  /** Stops follow. */
  async unfollow(): Promise<void> {
    await this.elementBy(testId('inlay-map-unfollow')).click()
  }

  /** The status of follow, for example `You follow Ben`. Empty when idle. */
  async status(): Promise<string> {
    return (await this.elementBy(testId('inlay-map-status')).text()).trim()
  }
}

/** One row of the features card of `<Inlay::MapTools>`. */
export interface MapFeatureRow {
  name: string
  /** `Point`, `Line` or `Area`, then who edits the feature, for example `Area · you edit it`. */
  detail: string
}

/** `<Inlay::MapTools>`: the draw tools and the features card. `state()` is the draw mode. */
@Harness({ host: testId('inlay-map-tools') })
export class MapToolsHarness extends PressedHarness {
  /** The names of the tools. */
  async tools(): Promise<string[]> {
    return (await this.elementBy(testId('inlay-map-tool')).texts()).map(text => text.trim())
  }

  /** The names of the pressed tools. */
  async pressed(): Promise<string[]> {
    return this.pressedTexts('inlay-map-tool')
  }

  /** Clicks the tool `name`. */
  async choose(name: string): Promise<void> {
    const index = (await this.tools()).indexOf(name)
    if (index === -1) throw new Error(`The map has no tool named "${name}".`)
    await this.elementBy(testId('inlay-map-tool')).nth(index).click()
  }

  /** The count of features that the card shows. */
  async total(): Promise<string> {
    return (await this.elementBy(testId('inlay-map-count')).nth(0).text()).trim()
  }

  /** The rows of the features card. */
  async features(): Promise<MapFeatureRow[]> {
    const names = await this.elementBy(testId('inlay-map-feature-name')).texts()
    const details = await this.elementBy(testId('inlay-map-feature-detail')).texts()
    return names.map((name, index) => ({
      name: name.trim(),
      detail: (details[index] ?? '').trim(),
    }))
  }

  /** `true` when the list of the card is open. In a narrow map, a button opens it. */
  async open(): Promise<boolean> {
    const toggle = this.elementBy(testId('inlay-map-features-toggle'))
    return (await toggle.attribute('aria-expanded')) === 'true'
  }

  /** Clicks the button that opens and closes the list of the card. */
  async toggle(): Promise<void> {
    await this.elementBy(testId('inlay-map-features-toggle')).click()
  }
}
