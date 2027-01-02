/** What is left of a home where all have died: its door is boarded up, and their chairs wait before it. */

import type { Rgb } from '../../look.ts';
import type { Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { beam, boots, cast, LINEN, OCHER, painted, PALE, RUST, SUNK, TEAL } from './parts.ts';

const DOOR: Rgb = [0.05, 0.13, 0.105];

/** How high the seat of an ordinary chair is, in meters. Boots and cups grow with it. */
const SEAT = 0.46;

interface Seat {
  high: number;
  color: Rgb;
}

/** The chairs of a home, of which the first ones are taken. No two beside each other look the same. */
const LARGE: readonly Seat[] = [
  { high: SEAT, color: PALE },
  { high: SEAT, color: RUST },
  { high: 0.44, color: TEAL },
  { high: 0.47, color: DOOR },
];
const SMALL: readonly Seat[] = [
  { high: 0.28, color: OCHER },
  { high: 0.31, color: TEAL },
  { high: 0.25, color: RUST },
];

/** A chair around the origin that looks toward +z. */
function chair(shape: Shape, { high, color }: Seat): void {
  const [w, d, back] = [high * 0.98, high * 0.92, high * 2.05];
  painted(shape, color).box([0, high - 0.05, 0], [w, 0.06, d], 0.015);
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - 0.03);
    shape.bar([x, -SUNK, d / 2 - 0.03], [x, high - 0.03, d / 2 - 0.03], 0.026, 6);
    shape.bar([x, -SUNK, 0.02 - d / 2], [x, back, -0.05 - d / 2], 0.026, 6);
  }
  for (const share of [0.68, 0.9]) {
    const [y, z] = [back * share, 0.03 - d / 2 - 0.08 * share];
    beam(shape, [-w / 2, y, z], [w / 2, y, z], [back * 0.13, 0.035], [0, 1, 0]);
  }
}

export const emptied: Draw = (shape, _random, who) => {
  cast(shape);
  for (const x of [-0.66, 0.66]) shape.box([x, -SUNK, -0.86], [0.34, SUNK + 2.05, 0.42], 0.06);
  shape.box([0, 1.95, -0.86], [1.66, 0.34, 0.44], 0.08);
  painted(shape, DOOR, 0.3).box([0, -SUNK, -0.86], [1, SUNK + 1.97, 0.12], 0.02);
  painted(shape, PALE);
  beam(shape, [-0.62, 1.5, -0.62], [0.62, 1.34, -0.62], [0.17, 0.05], [0, 1, 0]);
  // The children sit between the grown ones.
  const first = Math.ceil(who.grown / 2);
  const seats = [
    ...LARGE.slice(0, first),
    ...SMALL.slice(0, who.small),
    ...LARGE.slice(first, who.grown),
  ];
  const room = ({ high }: Seat): number => high + 0.21;
  const row = seats.reduce((sum, seat) => sum + room(seat), 0);
  let x = -row / 2;
  for (const seat of seats) {
    x += room(seat) / 2;
    // They stand in an arc, as around somebody who tells a story.
    shape.at(x, 0, 0.38 - 0.24 * x * x, -0.42 * x + 0.06);
    x += room(seat) / 2;
    chair(shape, seat);
    const size = seat.high / SEAT;
    boots(shape, [0, 0, seat.high * 0.46 + 0.17], size);
    painted(shape, LINEN, 0.4).lathe(
      [
        [0, 0],
        [0.055 * size, 0],
        [0.06 * size, 0.13 * size],
        [0.045 * size, 0.13 * size],
        [0.04 * size, 0.05],
      ],
      10,
      [0.06, seat.high + 0.01, 0.02],
    );
  }
  shape.at(0, 0, 0);
  return { width: Math.max(1.7, row), depth: 2.15, height: 2.3 };
};
