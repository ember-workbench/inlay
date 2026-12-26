// The icons of the tools of an outline. Each one is a Lucide icon (lucide.dev, ISC License,
// Copyright (c) Lucide Contributors 2022), in the form that the Joinery `<Icon>` takes.
import type { IconNode } from '@ember-joinery/ember/components/icon'

export const INDENT: IconNode = [
  ['polyline', { points: '3 8 7 12 3 16' }],
  ['line', { x1: '21', x2: '11', y1: '12', y2: '12' }],
  ['line', { x1: '21', x2: '11', y1: '6', y2: '6' }],
  ['line', { x1: '21', x2: '11', y1: '18', y2: '18' }],
]
export const OUTDENT: IconNode = [
  ['polyline', { points: '7 8 3 12 7 16' }],
  ['line', { x1: '21', x2: '11', y1: '12', y2: '12' }],
  ['line', { x1: '21', x2: '11', y1: '6', y2: '6' }],
  ['line', { x1: '21', x2: '11', y1: '18', y2: '18' }],
]
