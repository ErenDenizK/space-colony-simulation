/**
 * Signs, all drawn for this page on the same grid of 20 by 20: one weight of line, round ends, and
 * as few strokes as the meaning needs.
 */

import { svg } from '../dom.ts';

const PATHS = {
  /** Ways of seeing. */
  eyes: 'M2.5 10S5.4 4.8 10 4.8 17.5 10 17.5 10 14.6 15.2 10 15.2 2.5 10 2.5 10ZM10 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6Z',
  /** Stepping in: a finger that touches something. */
  hands:
    'M8.2 11.2V4.6a1.35 1.35 0 0 1 2.7 0v4.6l3.9.8a1.9 1.9 0 0 1 1.5 2.1l-.5 3.3a2.6 2.6 0 0 1-2.6 2.2H9.7a2.6 2.6 0 0 1-2-1L4.4 12.4a1.3 1.3 0 0 1 2-1.6l1.8 1.8',
  /** Two futures: one way that parts. */
  compare: 'M2.8 10h4.4c3.4 0 3.2-5 6.6-5h3.4M7.2 10c3.4 0 3.2 5 6.6 5h3.4',
  /** What happened. */
  story: 'M4.2 5.2h11.6M4.2 10h11.6M4.2 14.8h6.6',
  close: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
  back: 'M12 4.5 6.5 10l5.5 5.5',
  onward: 'M8 4.5 13.5 10 8 15.5',
  follow:
    'M10 17s5.4-4.7 5.4-9a5.4 5.4 0 1 0-10.8 0c0 4.3 5.4 9 5.4 9ZM10 9.8a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z',
  home: 'M3.6 9.6 10 4l6.4 5.6M5.4 8.4v7.4h9.2V8.4',
  break: 'M11.4 2.8 5.2 11h4.2l-1 6.2L14.8 9h-4.2l.8-6.2Z',
  renew: 'M15.6 8.4A6 6 0 0 0 4.7 7.2M4.4 11.6a6 6 0 0 0 10.9 1.2M4.4 3.8v3.6H8M15.6 16.2v-3.6H12',
  storm:
    'M3 7.4h8.6a2.2 2.2 0 1 0-2.1-2.9M3 10.4h12a2.3 2.3 0 1 1-2.2 3M3 13.4h5.4a1.9 1.9 0 1 1-1.8 2.5',
  ship: 'M10 2.8c2.6 2 3.6 4.8 3.6 8L10 13.6 6.4 10.8c0-3.2 1-6 3.6-8ZM6.6 11l-2.4 3.4 3.4-.5M13.4 11l2.4 3.4-3.4-.5M10 13.8v3.4',
  people:
    'M7.4 9.4a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4ZM2.4 16c.3-3 2.3-4.6 5-4.6s4.7 1.6 5 4.6M13 4.3a2.6 2.6 0 0 1 0 4.9M14.8 11.9c1.7.6 2.7 2 2.9 4.1',
  fire: 'M10 17.2c3.2 0 5.2-2.1 5.2-4.9 0-3.8-3.7-5-3.9-9.3-3 1.4-4.1 4-3.7 6.3-1-.3-1.6-1.1-1.8-2-1 1.3-1.4 2.9-1.4 4.6 0 3.2 2.4 5.3 5.6 5.3Z',
  day: 'M10 13.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8ZM10 2.4v1.4M10 16.2v1.4M2.4 10h1.4M16.2 10h1.4M4.6 4.6l1 1M14.4 14.4l1 1M4.6 15.4l1-1M14.4 5.6l1-1',
  heat: 'M7 3.2c-1.6 2.2 1.6 3.6 0 6s1.6 3.8 0 7.6M11.4 3.2c-1.6 2.2 1.6 3.6 0 6s1.6 3.8 0 7.6M15.4 6.4c-.8 1.6.8 2.4 0 4s.8 2.2 0 3.8',
  film: 'M4 3.6v12.8M16 3.6v12.8M4 10h12M4 6.8H2.6M4 13.2H2.6M16 6.8h1.4M16 13.2h1.4',
  /** One step further away, and one step nearer. */
  planet:
    'M10 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM5.4 11.9c-2 1.5-3.2 2.8-2.8 3.4.6.9 4.4-.8 8.5-3.6s6.9-5.7 6.3-6.6c-.4-.6-2-.2-4.2.9',
  system:
    'M10 11.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM10 17.2a7.2 7.2 0 1 1 5.1-2.1M17.3 17.3h.01',
  window: 'M4.2 3.8h11.6v12.4H4.2zM10 3.8v12.4M4.2 10h11.6',
  town: 'M2.8 15.8h14.4M4.4 15.8v-3.6a3 3 0 0 1 6 0v3.6M10.4 10.6a2.6 2.6 0 0 1 5.2.4v4.8',
  land: 'M10 3v9.6M6.2 9 10 12.8 13.8 9M4 16.6h12',
  leave: 'M10 13V3.4M6.2 7.2 10 3.4l3.8 3.8M4 16.6h12',
  /** A value that can be moved. */
  change:
    'M3 6.4h7.4M14.2 6.4H17M3 13.6h2.8M9.6 13.6H17M12.3 8.3a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8ZM7.7 15.5a1.9 1.9 0 1 0 0-3.8 1.9 1.9 0 0 0 0 3.8Z',
  undo: 'M7 4.6 3.6 8 7 11.4M3.8 8h7.6a4.3 4.3 0 0 1 0 8.6H8.2',
  play: 'M7 4.8v10.4L15.2 10 7 4.8Z',
  pause: 'M7.4 5v10M12.6 5v10',
  luck: 'M5.2 3.8h9.6a1.4 1.4 0 0 1 1.4 1.4v9.6a1.4 1.4 0 0 1-1.4 1.4H5.2a1.4 1.4 0 0 1-1.4-1.4V5.2a1.4 1.4 0 0 1 1.4-1.4ZM7.3 7.3h.01M12.7 12.7h.01M10 10h.01',
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, size = 18): SVGSVGElement {
  const node = svg('svg', {
    viewBox: '0 0 20 20',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.5,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  node.append(svg('path', { d: PATHS[name] }));
  return node;
}
