/** What people threw down when they had enough of those who ruled: their tools, helmets, and a barrow. */

import { Euler, Matrix4, Vector3 } from 'three';
import type { Rgb } from '../../look.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { IRON, RUST, STEEL, SUNK, TEAL, painted, plate, tone } from './parts.ts';

const WORN: Rgb = [0.5, 0.46, 0.39];
const WOOD: Rgb = [0.33, 0.215, 0.115];
const SOOTY: Rgb = [0.035, 0.032, 0.03];
const YELLOW: Rgb = [0.48, 0.28, 0.045];

/** Where a thing stands and how it is turned: takes its own places to those of the whole drawing. */
type Pose = (p: Point) => Point;

/** `pitch` tips its top toward the street, and `roll` tips it to the left. */
function pose(at: Point, yaw = 0, pitch = 0, roll = 0): Pose {
  const matrix = new Matrix4()
    .makeRotationFromEuler(new Euler(pitch, yaw, roll, 'YXZ'))
    .setPosition(...at);
  return (p) => new Vector3(...p).applyMatrix4(matrix).toArray();
}

/** A box with sharp edges that may be tilted. `center` is its middle. */
function block(shape: Shape, own: Pose, [x, y, z]: Point, [w, h, d]: Point): void {
  const [a, b] = [w / 2, h / 2];
  const outline = [
    [x - a, y - b],
    [x + a, y - b],
    [x + a, y + b],
    [x - a, y + b],
  ] as const;
  plate(shape, outline, z - d / 2, z + d / 2, own);
}

const rod = (
  shape: Shape,
  pose: Pose,
  from: Point,
  to: Point,
  radius: number,
  sides = 6,
  end = radius,
): Shape => shape.bar(pose(from), pose(to), radius, sides, end);

export const council: Draw = (shape, random) => {
  const tool = (own: Pose, kind: number, long: number): void => {
    painted(shape, kind % 2 ? WOOD : WORN, 0.2);
    rod(shape, own, [0, 0, 0], [0, long, 0], 0.026);
    if (kind % 3 === 0) {
      // A shovel.
      painted(shape, kind % 2 ? IRON : STEEL, 0.5);
      plate(
        shape,
        [
          [-0.15, long - 0.02],
          [0.15, long - 0.02],
          [0.16, long + 0.22],
          [0, long + 0.38],
          [-0.16, long + 0.22],
        ],
        -0.015,
        0.015,
        own,
      );
    } else if (kind % 3 === 1) {
      // A pick.
      painted(shape, IRON, 0.5);
      const head: Point[] = [
        [-0.4, long - 0.15, 0],
        [-0.16, long - 0.02, 0],
        [0, long, 0],
        [0.16, long - 0.02, 0],
        [0.4, long - 0.15, 0],
      ];
      head
        .slice(1)
        .forEach((to, i) =>
          rod(shape, own, head[i]!, to, i === 0 ? 0.012 : 0.036, 5, i === 3 ? 0.012 : 0.036),
        );
    } else {
      // A hammer.
      painted(shape, IRON, 0.5);
      block(shape, own, [0, long, 0], [0.28, 0.11, 0.11]);
    }
  };
  // Their chests lie below, and what was thrown onto those slid down toward the street.
  for (const [x, y, z, yaw, roll] of [
    [-1.1, 0.02, -0.72, 0.1, 0.04],
    [-0.3, 0.02, -0.7, -0.08, -0.05],
    [-0.75, 0.45, -0.78, 0.15, 0.12],
    [-0.7, -0.06, -0.25, -0.1, 0.02],
  ] as const) {
    painted(shape, y > 0.4 ? tone(RUST, 0.68) : SOOTY);
    // Those on the ground stand in it a little.
    const under = y > 0.4 ? 0 : SUNK;
    block(
      shape,
      pose([x, y + 0.2, z], yaw, 0, roll),
      [0, -under / 2, 0],
      [0.78, 0.46 + under, 0.5],
    );
  }
  const slope = pose([-0.53, 0.5, -0.28], 0, -0.82, 0);
  const rolls = [
    1.3, -1.1, 0.5, -2.2, 2.6, -0.4, 1.9, -1.7, 0.9, 3.0, -0.75, 0.15, 2.2, -2.8, 0.55, -0.3,
  ];
  rolls.forEach((roll, i) => {
    const across = (((i * 0.382) % 1) - 0.5) * 1.1;
    const own = pose(
      [across, random.between(-0.12, 0.12), 0.05 + 0.022 * i],
      0,
      random.between(-0.05, 0.05),
      roll,
    );
    tool((p) => slope(own([p[0], p[1] - 0.66, p[2]])), i, random.between(0.95, 1.1));
  });
  // Helmets on it and around it.
  const helmets: Point[] = [
    [0.62, -0.01, 0.72],
    [-1.3, -0.01, 0.84],
    [-0.05, -0.01, 0.88],
    [-0.75, 0.93, -0.78],
  ];
  for (const [x, y, z] of helmets) {
    shape.at(x, y, z, x * 5);
    painted(shape, YELLOW, 0.5).lathe(
      [
        [0.15, 0],
        [0.145, 0.09],
        [0.1, 0.16],
        [0, 0.185],
      ],
      14,
    );
    shape.box([0, 0, 0.1], [0.24, 0.025, 0.2], 0.01);
  }
  shape.at(0, 0, 0);
  // The barrow was dumped with the rest.
  const barrow = pose([1.18, 0.34, -0.15], -0.5, 0.15, 1.85);
  painted(shape, TEAL, 0.35);
  const [w, l] = [0.34, 0.45];
  const rim: Point[] = [
    [-w, 0.34, -l],
    [w, 0.34, -l],
    [w, 0.34, l],
    [-w, 0.34, l],
  ];
  const base: Point[] = [
    [-w * 0.6, 0, -l * 0.6],
    [w * 0.6, 0, -l * 0.6],
    [w * 0.6, 0, l * 0.6],
    [-w * 0.6, 0, l * 0.6],
  ];
  const both = (points: Point[]): Shape =>
    shape
      .face(points.map(barrow))
      .face(points.toReversed().map((p) => barrow([p[0] * 0.97, p[1] + 0.012, p[2] * 0.97])));
  both(base);
  rim.forEach((_, i) => both([base[i]!, rim[i]!, rim[(i + 1) % 4]!, base[(i + 1) % 4]!]));
  painted(shape, IRON, 0.3);
  for (const x of [-1, 1]) {
    rod(shape, barrow, [x * 0.12, -0.08, 0.72], [x * 0.3, 0.06, -1], 0.024);
    rod(shape, barrow, [x * 0.24, 0, -0.3], [x * 0.26, -0.26, -0.36], 0.02);
  }
  rod(shape, barrow, [-0.05, -0.08, 0.72], [0.05, -0.08, 0.72], 0.2, 16);
  return { width: 3.4, depth: 2.2, height: 1.35 };
};
