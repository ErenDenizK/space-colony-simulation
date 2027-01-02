/** What a flare of the star left: a machine that burst, and the hole behind bags of soil in which people sat it out. */

import type { Point } from '../shape.ts';
import type { Draw } from './kinds.ts';
import {
  CHAR,
  CLOTH,
  IRON,
  LINEN,
  PALE,
  RUST,
  SOOT,
  SUNK,
  beam,
  cast,
  painted,
  tone,
} from './parts.ts';

export const flare: Draw = (shape, random) => {
  shape.at(0, 0, 0.25);
  const x = -1;
  cast(shape);
  for (const dx of [-0.32, 0.32]) shape.box([x + dx, -SUNK, -0.55], [0.62, SUNK + 0.3, 0.86], 0.04);
  // A pale case, black inside, with soot above its mouth.
  painted(shape, PALE, 0.3);
  const [y, w, h, z, d] = [0.3, 1.0, 1.72, -0.58, 0.6];
  shape.box([x, y, z - d / 2 + 0.03], [w, h, 0.06], 0.01);
  for (const side of [-1, 1]) shape.box([x + side * (w / 2 - 0.04), y, z], [0.08, h, d], 0.015);
  shape.box([x, y, z], [w, 0.12, d], 0.015).box([x, y + h - 0.2, z], [w, 0.2, d], 0.015);
  painted(shape, SOOT, 0.05).box([x, y + 0.1, z - 0.1], [w - 0.15, h - 0.28, 0.36], 0);
  const front = z + d / 2 + 0.006;
  shape.face([
    [x - 0.42, y + h - 0.2, front],
    [x + 0.42, y + h - 0.2, front],
    [x + 0.3, y + h - 0.02, front],
    [x + 0.05, y + h - 0.07, front],
    [x - 0.25, y + h, front],
  ]);
  // Coils of which one has burst, and cables that hang out.
  for (const [i, cy] of [0.58, 0.98, 1.38].entries()) {
    painted(shape, i === 2 ? RUST : CHAR, 0.4);
    for (const dx of [-0.2, 0.2])
      if (i !== 1 || dx < 0)
        shape.bar([x + dx, cy, z + 0.14], [x + dx, cy + 0.26, z + 0.14], 0.12, 10);
  }
  painted(shape, CHAR);
  for (const [dx, low, out] of [
    [0.1, 0.34, 0.34],
    [0.22, 0.5, 0.4],
    [0.3, 0.25, 0.28],
  ] as const)
    shape.cord(
      [
        [x + dx, 1.2, z + 0.06],
        [x + dx, 1.16, z + 0.28],
        [x + dx + 0.04, 0.9, z + out + 0.04],
        [x + dx + 0.02, low, z + out + 0.06],
      ],
      0.024,
      5,
    );
  // Its door hangs open to the street.
  painted(shape, PALE, 0.3);
  beam(
    shape,
    [x - 0.5, y + 0.84, front + 0.02],
    [x - 0.64, y + 0.78, front + 0.74],
    [1.46, 0.05],
    [0, 1, 0],
  );
  // What struck out of it has blackened the door as well.
  painted(shape, SOOT, 0.05);
  beam(
    shape,
    [x - 0.49, y + 0.95, front + 0.1],
    [x - 0.58, y + 0.9, front + 0.6],
    [1, 0.07],
    [0, 1, 0],
  );
  // The shelter: three walls of bags under boards, with more bags on top, and a seat inside.
  const bag = (at: Point, size: Point): void => {
    const light = random.between(0.8, 1.15);
    painted(shape, tone(CLOTH, light), 0.05).box(at, size, 0.055);
  };
  const courses = 7;
  for (let i = 0; i < courses; i += 1) {
    const top = i * 0.195 + 0.155;
    // The lowest ones stand in the ground.
    const low = i === 0 ? -SUNK : top - 0.215;
    for (const side of [0.16, 1.47]) {
      const shift = i % 2 ? 0.1 : -0.02;
      for (const dz of [-0.72, -0.08])
        bag([side + random.between(-0.02, 0.02), low, dz + shift], [0.34, top - low, 0.64]);
    }
  }
  painted(shape, SOOT, 0.05).box([0.83, -SUNK, -0.95], [1.1, SUNK + 1.3, 0.1], 0);
  painted(shape, IRON).box([0.83, 1.31, -0.4], [1.72, 0.07, 1.25], 0.01);
  for (const [cx, cy, dz] of [
    [0.25, 1.37, 0],
    [0.83, 1.37, 0],
    [1.38, 1.37, 0],
    [0.5, 1.57, -0.05],
    [1.12, 1.57, -0.05],
  ] as const)
    for (const back of [0, -0.45]) bag([cx, cy, dz + back], [0.6, 0.225, 0.46]);
  painted(shape, PALE).box([0.83, 0.38, -0.5], [0.98, 0.07, 0.42], 0.01);
  for (const dx of [-0.35, 0.35])
    shape.box([0.83 + dx, -SUNK, -0.5], [0.08, SUNK + 0.39, 0.36], 0.01);
  painted(shape, LINEN, 0.05).box([0.62, 0.45, -0.5], [0.36, 0.13, 0.32], 0.04);
  return { width: 3.35, depth: 1.6, height: 2.05 };
};
