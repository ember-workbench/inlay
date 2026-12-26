// The icons of the controls of the call. Each one is a Lucide icon (lucide.dev, ISC License,
// Copyright (c) Lucide Contributors 2022), in the form that the Joinery `<Icon>` takes.
import type { IconNode } from '@ember-joinery/ember/components/icon'

export const MICROPHONE: IconNode = [
  ['path', { d: 'M12 19v3' }],
  ['path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2' }],
  ['rect', { x: '9', y: '2', width: '6', height: '13', rx: '3' }],
]
export const CAMERA: IconNode = [
  ['path', { d: 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5' }],
  ['rect', { x: '2', y: '6', width: '14', height: '12', rx: '2' }],
]
export const SCREEN: IconNode = [
  ['path', { d: 'm9 10 3-3 3 3' }],
  ['path', { d: 'M12 13V7' }],
  ['rect', { x: '2', y: '3', width: '20', height: '14', rx: '2' }],
  ['path', { d: 'M12 17v4' }],
  ['path', { d: 'M8 21h8' }],
]
export const SPEAKER_VIEW: IconNode = [
  ['rect', { x: '3', y: '3', width: '18', height: '7', rx: '1' }],
  ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1' }],
  ['rect', { x: '14', y: '14', width: '7', height: '7', rx: '1' }],
]
export const LEAVE: IconNode = [
  ['path', { d: 'm16 17 5-5-5-5' }],
  ['path', { d: 'M21 12H9' }],
  ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
]

// The marks of a tile. Inlay draws these icons; they are not Lucide icons.
/** A microphone with a line through it: the microphone of the person is off. */
export const MICROPHONE_OFF: IconNode = [...MICROPHONE, ['path', { d: 'M4 3l16 18' }]]
/** Level bars: the person speaks. */
export const LEVELS: IconNode = [
  ['path', { d: 'M6 10v4' }],
  ['path', { d: 'M10 7v10' }],
  ['path', { d: 'M14 9v6' }],
  ['path', { d: 'M18 11v2' }],
]

// The icons of the menus of the call. Inlay draws these icons too.
/** Three dots in a column: the menu of a tile. */
export const MORE_VERTICAL: IconNode = [
  ['circle', { cx: '12', cy: '5', r: '1.4', fill: 'currentColor' }],
  ['circle', { cx: '12', cy: '12', r: '1.4', fill: 'currentColor' }],
  ['circle', { cx: '12', cy: '19', r: '1.4', fill: 'currentColor' }],
]
/** Three dots in a row: the More menu of the controls. */
export const MORE: IconNode = [
  ['circle', { cx: '5', cy: '12', r: '1.4', fill: 'currentColor' }],
  ['circle', { cx: '12', cy: '12', r: '1.4', fill: 'currentColor' }],
  ['circle', { cx: '19', cy: '12', r: '1.4', fill: 'currentColor' }],
]
/** A pin: the tile stays the large tile. */
export const PIN: IconNode = [
  ['path', { d: 'M9 4h6l-1 6 3 3H7l3-3z' }],
  ['path', { d: 'M12 13v7' }],
]
/** An eye with a line through it: the own tile is hidden. */
export const EYE_OFF: IconNode = [
  ['path', { d: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z' }],
  ['circle', { cx: '12', cy: '12', r: '2.5' }],
  ['path', { d: 'M4 4l16 16' }],
]
/** An arrow up: the devices of a control. */
/** An arrow that points up: send. */
export const ARROW_UP: IconNode = [
  ['path', { d: 'M12 19V5' }],
  ['path', { d: 'm6 11 6-6 6 6' }],
]
/** A plus: a new item. */
export const PLUS: IconNode = [
  ['path', { d: 'M12 5v14' }],
  ['path', { d: 'M5 12h14' }],
]
export const CHEVRON_UP: IconNode = [['path', { d: 'M6 15l6-6 6 6' }]]
/** A screen with lines of text: the captions. */
export const CAPTIONS: IconNode = [
  ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }],
  ['path', { d: 'M7 11h2M13 11h4M7 15h4M15 15h2' }],
]
/** Four corners: full screen. */
export const FULL_SCREEN: IconNode = [
  [
    'path',
    {
      d: 'M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3',
    },
  ],
]
/** A small window on a screen: picture-in-picture. */
export const FLOATING: IconNode = [
  ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }],
  ['rect', { x: '12', y: '12', width: '6', height: '4', rx: '1' }],
]
/** A person: the background has no effect. */
export const PERSON: IconNode = [
  ['circle', { cx: '12', cy: '9', r: '3.5' }],
  ['path', { d: 'M5.5 20a6.5 6.5 0 0 1 13 0' }],
]
const PERSON_SMALL: IconNode = [
  ['circle', { cx: '12', cy: '10', r: '3' }],
  ['path', { d: 'M6.5 20a5.5 5.5 0 0 1 11 0' }],
]
/** A person with some dots around: the light blur. */
export const BLUR_LIGHT: IconNode = [
  ...PERSON_SMALL,
  ['path', { d: 'M5 5.5v.01M19 5.5v.01M4 12v.01M20 12v.01', 'stroke-width': '2.4' }],
]
/** A person with many dots around: the background, and the strong blur. */
export const BACKGROUND: IconNode = [
  ...PERSON_SMALL,
  [
    'path',
    {
      d: 'M4 5v.01M8 3.5v.01M16 3.5v.01M20 5v.01M3.5 10v.01M20.5 10v.01M3.5 15v.01M20.5 15v.01',
      'stroke-width': '2.4',
    },
  ],
]
