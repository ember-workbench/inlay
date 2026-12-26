// The icons of the app windows of the demos. Each one is a Lucide icon (lucide.dev, ISC License,
// Copyright (c) Lucide Contributors 2022), in the form that the Joinery `<Icon>` takes.
import type { IconNode } from '@ember-joinery/ember/components/icon'

export const BOLD: IconNode = [
  ['path', { d: 'M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8' }],
]
export const ITALIC: IconNode = [
  ['line', { x1: '19', x2: '10', y1: '4', y2: '4' }],
  ['line', { x1: '14', x2: '5', y1: '20', y2: '20' }],
  ['line', { x1: '15', x2: '9', y1: '4', y2: '20' }],
]
export const STRIKE: IconNode = [
  ['path', { d: 'M16 4H9a3 3 0 0 0-2.83 4' }],
  ['path', { d: 'M14 12a4 4 0 0 1 0 8H6' }],
  ['line', { x1: '4', x2: '20', y1: '12', y2: '12' }],
]
export const BULLETS: IconNode = [
  ['path', { d: 'M3 12h.01' }],
  ['path', { d: 'M3 18h.01' }],
  ['path', { d: 'M3 6h.01' }],
  ['path', { d: 'M8 12h13' }],
  ['path', { d: 'M8 18h13' }],
  ['path', { d: 'M8 6h13' }],
]
export const NUMBERS: IconNode = [
  ['path', { d: 'M10 12h11' }],
  ['path', { d: 'M10 18h11' }],
  ['path', { d: 'M10 6h11' }],
  ['path', { d: 'M4 10h2' }],
  ['path', { d: 'M4 6h1v4' }],
  ['path', { d: 'M6 18H4c0-1 2-2 2-3s-1-1.5-2-1' }],
]
export const QUOTE: IconNode = [
  ['path', { d: 'M17 6H3' }],
  ['path', { d: 'M21 12H8' }],
  ['path', { d: 'M21 18H8' }],
  ['path', { d: 'M3 12v6' }],
]
export const UNDO: IconNode = [
  ['path', { d: 'M9 14 4 9l5-5' }],
  ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11' }],
]
export const REDO: IconNode = [
  ['path', { d: 'm15 14 5-5-5-5' }],
  ['path', { d: 'M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13' }],
]
export const DOCS: IconNode = [
  ['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }],
  ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }],
  ['path', { d: 'M10 9H8' }],
  ['path', { d: 'M16 13H8' }],
  ['path', { d: 'M16 17H8' }],
]
export const SHEETS: IconNode = [
  ['rect', { width: '18', height: '18', x: '3', y: '3', rx: '2', ry: '2' }],
  ['line', { x1: '3', x2: '21', y1: '9', y2: '9' }],
  ['line', { x1: '3', x2: '21', y1: '15', y2: '15' }],
  ['line', { x1: '9', x2: '9', y1: '9', y2: '21' }],
  ['line', { x1: '15', x2: '15', y1: '9', y2: '21' }],
]
export const SLIDES: IconNode = [
  ['path', { d: 'M2 3h20' }],
  ['path', { d: 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3' }],
  ['path', { d: 'm7 21 5-5 5 5' }],
]
export const BOARD: IconNode = [
  ['path', { d: 'M6 5v11' }],
  ['path', { d: 'M12 5v6' }],
  ['path', { d: 'M18 5v14' }],
]
export const PLUS: IconNode = [
  ['path', { d: 'M5 12h14' }],
  ['path', { d: 'M12 5v14' }],
]
export const EXPAND: IconNode = [
  ['polyline', { points: '15 3 21 3 21 9' }],
  ['polyline', { points: '9 21 3 21 3 15' }],
  ['line', { x1: '21', x2: '14', y1: '3', y2: '10' }],
  ['line', { x1: '3', x2: '10', y1: '21', y2: '14' }],
]
export const COLLAPSE: IconNode = [
  ['polyline', { points: '4 14 10 14 10 20' }],
  ['polyline', { points: '20 10 14 10 14 4' }],
  ['line', { x1: '14', x2: '21', y1: '10', y2: '3' }],
  ['line', { x1: '3', x2: '10', y1: '21', y2: '14' }],
]
export const PENCIL: IconNode = [
  [
    'path',
    {
      d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
    },
  ],
  ['path', { d: 'm15 5 4 4' }],
]
export const OUTLINE: IconNode = [
  ['path', { d: 'M21 12h-8' }],
  ['path', { d: 'M21 6H8' }],
  ['path', { d: 'M21 18h-8' }],
  ['path', { d: 'M3 6v4c0 1.1.9 2 2 2h3' }],
  ['path', { d: 'M3 10v6c0 1.1.9 2 2 2h3' }],
]
export const POLL: IconNode = [
  ['path', { d: 'M3 3v16a2 2 0 0 0 2 2h16' }],
  ['path', { d: 'M7 16h8' }],
  ['path', { d: 'M7 11h12' }],
  ['path', { d: 'M7 6h3' }],
]
export const FORM: IconNode = [
  ['rect', { width: '8', height: '4', x: '8', y: '2', rx: '1' }],
  ['path', { d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2' }],
  ['path', { d: 'M12 11h4' }],
  ['path', { d: 'M12 16h4' }],
  ['path', { d: 'M8 11h.01' }],
  ['path', { d: 'M8 16h.01' }],
]
export const WHITEBOARD: IconNode = [
  ['path', { d: 'M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8Z' }],
  ['path', { d: 'M15 3v4a2 2 0 0 0 2 2h4' }],
]
export const CODE: IconNode = [
  ['polyline', { points: '16 18 22 12 16 6' }],
  ['polyline', { points: '8 6 2 12 8 18' }],
]
export const MAP: IconNode = [
  [
    'path',
    {
      d: 'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0',
    },
  ],
  ['circle', { cx: '12', cy: '10', r: '3' }],
]
export const MEETING: IconNode = [
  ['path', { d: 'm16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5' }],
  ['rect', { x: '2', y: '6', width: '14', height: '12', rx: '2' }],
]
export const TRASH: IconNode = [
  ['path', { d: 'M3 6h18' }],
  ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
  ['path', { d: 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' }],
]
export const CLOSE: IconNode = [
  ['path', { d: 'M18 6 6 18' }],
  ['path', { d: 'm6 6 12 12' }],
]
export const CHEVRON_DOWN: IconNode = [['path', { d: 'm6 9 6 6 6-6' }]]
export const ARROW_UP: IconNode = [
  ['path', { d: 'm5 12 7-7 7 7' }],
  ['path', { d: 'M12 19V5' }],
]
export const ARROW_DOWN: IconNode = [
  ['path', { d: 'M12 5v14' }],
  ['path', { d: 'm19 12-7 7-7-7' }],
]
export const WHITEBOARD_NODES: IconNode = [['path', { d: 'M3 4h8v7H3zM13 13h8v7h-8zM7 11v5h6' }]]
export const COMMENT: IconNode = [
  ['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }],
]
/** The four corners of a view: Fit shows all of a whiteboard. */
export const EXPAND_VIEW: IconNode = [
  ['path', { d: 'M8 4H4v4' }],
  ['path', { d: 'M16 4h4v4' }],
  ['path', { d: 'M8 20H4v-4' }],
  ['path', { d: 'M16 20h4v-4' }],
]
