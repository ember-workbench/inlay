// The demos that a frame of the landing page can show (the embed route).
import { DocsDemo } from './docs.gts'
import { MeetingDemo, ShowcaseMeetingDemo } from './meeting.gts'
import { BoardDemo, MapDemo } from './rich.gts'
import { SheetDemo } from './sheet.gts'
import { CodeDemo, FormDemo, OutlineDemo, PollDemo } from './simple.gts'
import { SlidesDemo } from './slides.gts'
import { VersionsDemo } from './versions.gts'
import { WhiteboardDemo } from './whiteboard.gts'

/** The demos, by the name in `guide/#demo=<name>`. */
const DEMOS = {
  meeting: MeetingDemo,
  showcase: ShowcaseMeetingDemo,
  docs: DocsDemo,
  sheet: SheetDemo,
  slides: SlidesDemo,
  board: BoardDemo,
  outline: OutlineDemo,
  code: CodeDemo,
  whiteboard: WhiteboardDemo,
  map: MapDemo,
  poll: PollDemo,
  form: FormDemo,
  versions: VersionsDemo,
} as const

/** True when `name` is a demo that a frame can show. */
export const isEmbed = (name: string): name is keyof typeof DEMOS => Object.hasOwn(DEMOS, name)

/** The component of the demo `name`, or undefined. */
export const demoOf = (name: string) => (isEmbed(name) ? DEMOS[name] : undefined)
