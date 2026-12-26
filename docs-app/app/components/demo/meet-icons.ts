// The icons of the meet page.
import type { IconNode } from '@ember-joinery/ember'

/** A square of the icon grid of `lucide` (24 units), for the icons of the modes. */
const rect = (attrs: Record<string, number>) => ['rect', attrs] as const
const box = (x: number, y: number, width: number, height: number) =>
  rect({ x, y, width, height, rx: 1 })
const path = (d: string) => ['path', { d }] as const
const SLASH = path('M2 2l20 20')

// The rail of the iPhone Duo shows the icon of a control only. The icons have the shapes of
// `lucide`, drawn here because the docs app does not depend on it.
const MICROPHONE: IconNode = [
  path('M12 19v3'),
  path('M19 10v2a7 7 0 0 1-14 0v-2'),
  rect({ x: 9, y: 2, width: 6, height: 13, rx: 3 }),
]
const CAMERA: IconNode = [
  path('m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5'),
  rect({ x: 2, y: 6, width: 14, height: 12, rx: 2 }),
]
export const ICONS = {
  chevronDown: [path('m6 9 6 6 6-6')],
  video: CAMERA,
  calendar: [
    rect({ x: 3, y: 5, width: 18, height: 16, rx: 2 }),
    path('M3 10h18'),
    path('M8 3v4'),
    path('M16 3v4'),
  ],
  send: [path('M5 12h14'), path('m13 6 6 6-6 6')],
  microphone: MICROPHONE,
  microphoneOff: [...MICROPHONE, SLASH],
  more: [
    ['circle', { cx: 5, cy: 12, r: 1.4, fill: 'currentColor' }],
    ['circle', { cx: 12, cy: 12, r: 1.4, fill: 'currentColor' }],
    ['circle', { cx: 19, cy: 12, r: 1.4, fill: 'currentColor' }],
  ],
  eyeOff: [
    path('M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z'),
    ['circle', { cx: 12, cy: 12, r: 2.5 }],
    path('M4 4l16 16'),
  ],
  camera: CAMERA,
  cameraOff: [...CAMERA, SLASH],
  share: [
    rect({ x: 2, y: 3, width: 20, height: 14, rx: 2 }),
    path('M8 21h8'),
    path('M12 17v4'),
    path('m9 10 3-3 3 3'),
    path('M12 13V7'),
  ],
  page: [path('M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z'), path('M14 2v6h6')],
  look: [
    path('M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z'),
    ['circle', { cx: 12, cy: 12, r: 3 }],
  ],
  devices: [
    path('M4 7h9'),
    path('M17 7h3'),
    path('M4 17h3'),
    path('M11 17h9'),
    ['circle', { cx: 15, cy: 7, r: 2.5 }],
    ['circle', { cx: 9, cy: 17, r: 2.5 }],
  ],
  list: [path('M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01')],
  invite: [
    path('M15 20c0-3-2.7-5-6-5s-6 2-6 5'),
    ['circle', { cx: 9, cy: 8, r: 4 }],
    path('M19 8v6'),
    path('M16 11h6'),
  ],
  link: [
    path('M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'),
    path('M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'),
  ],
  chat: [path('M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z')],
  copy: [
    rect({ x: 8, y: 8, width: 14, height: 14, rx: 2 }),
    path('M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2'),
  ],
  check: [path('M20 6 9 17l-5-5')],
  hand: [
    path('M18 11V6a2 2 0 0 0-4 0'),
    path('M14 10V4a2 2 0 0 0-4 0v2'),
    path('M10 10.5V6a2 2 0 0 0-4 0v8'),
    path(
      'M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-6-2.3l-3.6-3.6a2 2 0 0 1 2.8-2.8L7 15',
    ),
  ],
  sun: [
    ['circle', { cx: 12, cy: 12, r: 4 }] as const,
    path('M12 2v2'),
    path('M12 20v2'),
    path('m4.93 4.93 1.41 1.41'),
    path('m17.66 17.66 1.41 1.41'),
    path('M2 12h2'),
    path('M20 12h2'),
    path('m6.34 17.66-1.41 1.41'),
    path('m19.07 4.93-1.41 1.41'),
  ],
  moon: [path('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z')],
  react: [
    ['circle', { cx: 12, cy: 12, r: 10 }] as const,
    path('M8 14s1.5 2 4 2 4-2 4-2'),
    path('M9 9h.01'),
    path('M15 9h.01'),
  ],
  leave: [
    path('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'),
    path('m16 17 5-5-5-5'),
    path('M21 12H9'),
  ],
} satisfies Record<string, IconNode>

// Each icon of a mode is a drawing of its layout.
export const MODES: readonly { id: string; label: string; icon: IconNode }[] = [
  {
    id: 'grid',
    label: 'Grid',
    icon: [box(3, 3, 8, 8), box(13, 3, 8, 8), box(3, 13, 8, 8), box(13, 13, 8, 8)],
  },
  { id: 'stage', label: 'Stage', icon: [box(3, 3, 12, 18), box(17, 3, 4, 18)] },
  {
    id: 'workspace',
    label: 'Workspace',
    icon: [box(3, 3, 12, 18), box(17, 3, 4, 8), box(17, 13, 4, 8)],
  },
]
