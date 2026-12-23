// The modifier that gives an element to a function.
import { capabilities, setModifierManager } from '@ember/modifier'

export type Attach = (element: HTMLElement) => (() => void) | undefined

/** The state of one `attach` modifier: the function that stops what `attach` made. */
interface AttachState {
  stop?: (() => void) | undefined
}

/** Gives the element to the function of the modifier, and keeps the stop function that it gives. */
const attachTo = (element: HTMLElement, mount: Attach) => mount(element)

/**
 * Calls the function of its argument with the element one time, and the function that it gives
 * when the element goes. The package has no `ember-modifier`, so it uses the manager API of Ember.
 * The definition is a plain function, so Glint types the modifier from its signature.
 */
export const attach = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: (
      definition: typeof attachTo,
    ): AttachState & { definition: typeof attachTo } => ({
      definition,
    }),
    installModifier(
      state: AttachState & { definition: typeof attachTo },
      element: HTMLElement,
      args: { positional: [Attach] },
    ) {
      state.stop = state.definition(element, args.positional[0])
    },
    updateModifier() {},
    destroyModifier(state: AttachState) {
      state.stop?.()
    },
  }),
  attachTo,
)
