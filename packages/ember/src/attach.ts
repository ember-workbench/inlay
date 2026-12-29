// The modifiers that give an element, or a changed value, to a function.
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

/** The function that gets the new value. */
type Follow = (value: string | undefined) => void
const followValue = (_element: HTMLElement, _value: string | undefined, _follow: Follow) => {}

/**
 * Calls its function when its value changes, after the render, and not for the first value. So a
 * component with its own state can follow a change of an argument.
 */
export const follow = setModifierManager(
  () => ({
    capabilities: capabilities('3.22'),
    createModifier: () => ({ value: undefined as string | undefined }),
    installModifier(
      state: { value: string | undefined },
      _element: HTMLElement,
      args: { positional: [string | undefined, Follow] },
    ) {
      state.value = args.positional[0]
    },
    updateModifier(
      state: { value: string | undefined },
      args: { positional: [string | undefined, Follow] },
    ) {
      const [value, changed] = args.positional
      if (value === state.value) return
      state.value = value
      changed(value)
    },
    destroyModifier() {},
  }),
  followValue,
)
