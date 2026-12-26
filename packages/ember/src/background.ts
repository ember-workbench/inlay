// The background of the camera: a level of the blur, or an image of the host app.

import type { MeetingTexts } from './meeting.ts'

/** An image that a person can choose as the background. */
export interface BackgroundImage {
  /** The id that the store of the view keeps. */
  id: string
  /** The name in the menus. */
  label: string
  /**
   * The address of the image. The browser draws it in a canvas, so a different origin must allow
   * it (CORS). The address of a file of the person (`URL.createObjectURL`) works too.
   */
  url: string
}

/** The background that a person chose: a level of the blur, or `image:` and the id of an image. */
export type BackgroundChoice = 'light' | 'strong' | `image:${string}`

/** What the engine makes: a level of the blur, or an image at an address. */
export type EffectBackground = 'light' | 'strong' | { image: string }

type Images = readonly BackgroundImage[] | undefined

export const imageChoice = ({ id }: BackgroundImage): BackgroundChoice => `image:${id}`

export const isImageChoice = (value: unknown): value is `image:${string}` =>
  typeof value === 'string' && value.startsWith('image:')

/** `value` as a choice of the form of `BackgroundChoice`, or undefined for the plain camera. */
export const readChoice = (value: unknown): BackgroundChoice | undefined =>
  value === 'light' || value === 'strong' || isImageChoice(value) ? value : undefined

/**
 * `value` as a choice that the view has now, or undefined for the plain camera. An image that the
 * host app does not have now is the strong blur: a person who hid the room never shows it.
 */
export function knownChoice(value: unknown, images: Images): BackgroundChoice | undefined {
  const choice = readChoice(value)
  if (!isImageChoice(choice)) return choice
  return images?.some(image => imageChoice(image) === choice) ? choice : 'strong'
}

/** What the engine makes for `choice`. */
export function backgroundOf(choice: BackgroundChoice, images: Images): EffectBackground {
  if (!isImageChoice(choice)) return choice
  const image = images?.find(image => imageChoice(image) === choice)
  return image ? { image: image.url } : 'strong'
}

/** The texts about the start of `choice`: a blur or an image. */
export function startTexts(
  texts: MeetingTexts,
  choice: BackgroundChoice | undefined,
): { starting: string; failed: string } {
  return isImageChoice(choice)
    ? { starting: texts.imageStarting, failed: texts.imageFailed }
    : { starting: texts.effectStarting, failed: texts.effectFailed }
}
