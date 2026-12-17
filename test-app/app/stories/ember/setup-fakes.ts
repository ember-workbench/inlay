// The setup page of the stories and the tests: the draft after the four typed answers of the
// design, with the scripted agent. No model and no network.
import { DESIGN_ANSWERS, SAMPLE_DROPS, ScriptedSetupAgent, SetupDraft } from '@inlay-ts/ember'
import type { LibraryDocument } from '@inlay-ts/ember'

/** The Inlay documents that the sample meeting can link. */
export const SETUP_LIBRARY: readonly LibraryDocument[] = [
  { doc: 'sheet-q4', kind: 'sheet', title: 'Q4 numbers' },
  { doc: 'slides-hiring', kind: 'slides', title: 'Hiring plan' },
]

/**
 * A new draft and agent, with the answers of the design, and the sample drop `sample`. The
 * scripted agent fills the draft before its promise settles, so the draft is full at once.
 */
export function designSetup(sample: string | undefined): {
  draft: SetupDraft
  agent: ScriptedSetupAgent
} {
  const draft = new SetupDraft()
  const agent = new ScriptedSetupAgent({ library: SETUP_LIBRARY, today: '2026-12-17' })
  for (const answer of DESIGN_ANSWERS) void agent.answer(answer, draft)
  const drop = SAMPLE_DROPS.find(entry => entry.id === sample)
  if (drop) void agent.drop(drop.colours, draft, drop.livery)
  return { draft, agent }
}
