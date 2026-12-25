/**
 * The pulpit of the watch: a round step outside of the railing, on which one person can stand and see
 * past everything. Its own railing is low and thin, because whoever reads the clouds looks over it for
 * hours. What people leave there tells of them: a coil of line, a mug, a small lantern for the night, and
 * a tuft of wool on the stay, by which sailors read the wind.
 */

import type { ObjectMesh } from './model.ts';
import { FINISH } from './model.ts';
import { Shape, type Point } from './shape.ts';
import type { StandIn } from './stand-in.ts';

/** From its middle to the railing, in meters. */
export const PULPIT_RADIUS = 1.6;
/** Height of the railing, in meters. */
const RAIL = 1.1;
/** Posts, as angles to the left of whoever stands there. One comes to lie at the edge of the view. */
const POSTS = [131, 77, 23, -31, -85, -139].map((degrees) => (degrees * Math.PI) / 180);
/** Where the left stay ends, on the plate that gathers the straps of the envelope. */
const PLATE: Point = [1.55, 8.9, -1.35];

/** Left of the view is +x, and the view goes along +z. */
const around = (angle: number, height: number, radius = PULPIT_RADIUS): Point => [
  Math.sin(angle) * radius,
  height,
  Math.cos(angle) * radius,
];

/** A tube through points, as short bars. */
function tube(shape: Shape, points: readonly Point[], radius: number, segments = 7): void {
  for (let i = 1; i < points.length; i += 1)
    shape.bar(points[i - 1]!, points[i]!, radius, segments);
}

const steps = (count: number): number[] => Array.from({ length: count + 1 }, (_, i) => i / count);

/** Strength of the lantern as in the designs of objects, and lengths of its hook and itself, in meters. */
const LANTERN = { strength: 2.6, hook: 0.07, height: 0.14 } as const;

export function pulpit(): StandIn {
  const top = around(POSTS[2]!, RAIL);
  const onStay = (share: number): Point => [
    top[0] + (PLATE[0] - top[0]) * share,
    top[1] + (PLATE[1] - top[1]) * share,
    top[2] + (PLATE[2] - top[2]) * share,
  ];
  const hook = onStay(0.041);
  const foot: Point = [hook[0], hook[1] - LANTERN.hook - LANTERN.height, hook[2]];
  const flame: Point = [foot[0], foot[1] + 0.055, foot[2]];
  const shape = new Shape().litBy(flame, LANTERN.strength);
  // The step: a ring, a floor of slats, and two struts back to the deck.
  shape.use({ color: [0.2, 0.21, 0.2], gloss: 0.3 });
  const ring = steps(40).map((share) => around(share * Math.PI * 2, -0.05, 1.68));
  tube(shape, ring, 0.035);
  for (const x of [-0.9, 0.9]) shape.bar([x, -0.05, -1.4], [x * 0.7, -1.5, -1.9], 0.03);
  shape.use({ color: [0.36, 0.29, 0.21], gloss: 0.12 });
  for (let z = -1.5; z <= 1.51; z += 0.2) {
    const half = Math.sqrt(1.68 ** 2 - z * z);
    shape.box([0, -0.045, z], [2 * half, 0.035, 0.165], 0.01);
  }

  const [first, last] = [POSTS[0]!, POSTS.at(-1)!];
  shape.use({ color: [0.34, 0.33, 0.3], gloss: 0.62 });
  for (const angle of POSTS) shape.bar(around(angle, -0.05), around(angle, RAIL), 0.013);
  tube(
    shape,
    steps(48).map((share) => around(first + (last - first) * share, RAIL)),
    0.012,
    9,
  );
  // A rope in two rows, which hangs through between the posts.
  shape.use({ color: [0.5, 0.43, 0.31], gloss: 0.05 });
  for (const height of [0.76, 0.42])
    for (let i = 1; i < POSTS.length; i += 1) {
      const [from, to] = [POSTS[i - 1]!, POSTS[i]!];
      tube(
        shape,
        steps(12).map((share) =>
          around(from + (to - from) * share, height - 0.3 * share * (1 - share)),
        ),
        0.009,
        6,
      );
    }

  // A coil of line, hung over the end of the post at the left.
  const [, , corner, right] = POSTS as [number, number, number, number];
  shape.use({ color: [0.56, 0.47, 0.32], gloss: 0.04 });
  for (let turn = 0; turn < 5; turn += 1) {
    const away = PULPIT_RADIUS - 0.03 - 0.011 * (turn % 3);
    const wide = 0.115 + 0.012 * ((turn * 2) % 3);
    const deep = 0.21 + 0.017 * ((turn * 3) % 4);
    tube(
      shape,
      steps(22).map((share) => {
        const angle = share * Math.PI * 2;
        const down = RAIL + 0.012 - deep * (1 - Math.cos(angle));
        return around(corner + (Math.sin(angle) * wide) / away + 0.012 * (turn - 2), down, away);
      }),
      0.0085,
      6,
    );
  }

  // A board on the railing, as wide as a hand, with a mug on it.
  const mug = right + 0.3;
  const board = around(mug, RAIL + 0.014, PULPIT_RADIUS - 0.035);
  shape.use({ color: [0.36, 0.29, 0.21], gloss: 0.15 });
  shape.at(...board, mug).box([0, 0, 0], [0.24, 0.018, 0.12], 0.008);
  shape.use({ color: [0.62, 0.6, 0.53], gloss: 0.5 }).at(board[0], board[1] + 0.018, board[2], mug);
  shape.lathe(
    [
      [0, 0.006],
      [0.032, 0.006],
      [0.036, 0],
      [0.0385, 0.012],
      [0.0395, 0.086],
      [0.041, 0.09],
      [0.0375, 0.088],
      [0.0355, 0.02],
      [0, 0.016],
    ],
    20,
  );
  tube(
    shape,
    steps(8).map((share): Point => {
      const angle = (share - 0.5) * 2.7;
      return [0.036 + 0.026 * Math.cos(angle), 0.047 + 0.028 * Math.sin(angle), 0];
    }),
    0.0045,
    6,
  );

  // Stays up to the envelope, and a tuft of wool on the left one.
  shape.at(0, 0, 0).use({ color: [0.27, 0.27, 0.26], gloss: 0.4 });
  shape.bar(top, PLATE, 0.0045, 6);
  shape.bar(around(POSTS[4]!, RAIL), [-6.2, 8.9, -1.1], 0.0045, 6);
  shape.use({ color: [0.5, 0.13, 0.07], gloss: 0 });
  const wool = onStay(0.055);
  tube(
    shape,
    steps(6).map(
      (share): Point => [
        wool[0] - 0.13 * share,
        wool[1] - 0.17 * share ** 1.5 + 0.012 * Math.sin(share * 7),
        wool[2] + 0.02 * Math.sin(share * 5),
      ],
    ),
    0.0035,
    5,
  );

  // The lantern: a foot, a glass, and a lid that hangs by a hook.
  const metal = { color: [0.2, 0.19, 0.16], gloss: 0.45 } as const;
  shape.use(metal).lathe(
    [
      [0, 0],
      [0.036, 0],
      [0.038, 0.006],
      [0.032, 0.02],
      [0, 0.02],
    ],
    16,
    foot,
  );
  shape.use({ color: [1, 0.72, 0.38], gloss: 0.5, finish: FINISH.lamp, slot: 0 }).lathe(
    [
      [0.022, 0.02],
      [0.031, 0.036],
      [0.031, 0.07],
      [0.022, 0.09],
    ],
    16,
    foot,
  );
  shape.use(metal).lathe(
    [
      [0.03, 0.088],
      [0.04, 0.092],
      [0.034, 0.104],
      [0.012, 0.122],
      [0.009, 0.138],
      [0, LANTERN.height],
    ],
    16,
    foot,
  );
  shape.bar([foot[0], foot[1] + LANTERN.height - 0.004, foot[2]], hook, 0.0022, 6);

  const mesh: ObjectMesh = shape.build();
  const glass = { center: flame, lamp: flame, heading: 0, width: 0.07, height: 0.07 };
  return { mesh, width: 3.4, depth: 3.8, height: RAIL, windows: [glass], outside: 0 };
}
