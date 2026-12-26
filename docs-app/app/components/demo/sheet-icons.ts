// The icons of the tools of a sheet. Each one is a Lucide icon (lucide.dev, ISC License,
// Copyright (c) Lucide Contributors 2022), in the form that the Joinery `<Icon>` takes.
import type { IconNode } from '@ember-joinery/ember/components/icon'

export const FILL: IconNode = [
  ['path', { d: 'm19 11-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11Z' }],
  ['path', { d: 'm5 2 5 5' }],
  ['path', { d: 'M2 13h15' }],
  ['path', { d: 'M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4Z' }],
]
export const ALIGN_LEFT: IconNode = [
  ['path', { d: 'M15 12H3' }],
  ['path', { d: 'M17 18H3' }],
  ['path', { d: 'M21 6H3' }],
]
export const ALIGN_CENTER: IconNode = [
  ['path', { d: 'M17 12H7' }],
  ['path', { d: 'M19 18H5' }],
  ['path', { d: 'M21 6H3' }],
]
export const ALIGN_RIGHT: IconNode = [
  ['path', { d: 'M21 12H9' }],
  ['path', { d: 'M21 18H7' }],
  ['path', { d: 'M21 6H3' }],
]
