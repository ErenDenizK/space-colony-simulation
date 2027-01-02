/** What a storm left of the awning under which people worked: bent poles, rags, and a drift over it. */

import type { RandomStream } from '../../../core/random.ts';
import type { Rgb } from '../../look.ts';
import { BROWN_LOAM, FINISH } from '../model.ts';
import type { Point, Shape } from '../shape.ts';
import type { Draw } from './kinds.ts';
import { along, painted, PALE, plate, sheet, STEEL, SUNK, tone } from './parts.ts';

/** A blue that no ground has, because the same rags have to be seen on every planet. */
const AWNING: Rgb = [0.06, 0.15, 0.25];
/**
 * Where the three pairs of poles stand, how high each pair still is, and how far the tips of its back
 * and its front pole have come down, as shares of that height. The wind came from -x.
 */
const PAIRS = [
  { x: -1.55, high: 2.1, drops: [0.1, 0.42] },
  { x: -0.65, high: 1.85, drops: [0.5, 0.16] },
  { x: 0.15, high: 1.45, drops: [0.2, 0.5] },
] as const;
const [BACK, FRONT] = [-0.8, 0.3];
/** How far the wind has bent the tip of a pole, in meters. */
const BENT = 1.05;
/** The share of a pole at which it gave way. */
const KINK = 0.58;

const smooth = (share: number): number => {
  const t = Math.min(1, Math.max(0, share));
  return t * t * (3 - 2 * t);
};

/** The height of the sand. It climbs slowly with the wind, and falls off steeply on the lee side. */
function sandAt(x: number, z: number): number {
  const crest = 0.62 + 0.22 * Math.cos(z * 1.7 + 0.6);
  const rise = smooth((x + 1.7) / (crest + 1.7)) ** 1.2;
  const fall = 1 - smooth((x - crest) / 0.5);
  const sides = smooth((z + 1.5) / 0.7) * (1 - smooth((z - 0.1) / 0.85));
  const share = rise * fall * sides;
  return 0.85 * share - SUNK * (1 - share) ** 9;
}

/** A place on a pole, at a share of its length above the ground. */
function onPole({ x, high, drops }: (typeof PAIRS)[number], z: number, share: number): Point {
  // Below it only leans. Above it points with the wind, and its tip hangs down.
  const over = Math.max(0, share - KINK) / (1 - KINK);
  const drop = along(drops[0], drops[1], (z - BACK) / (FRONT - BACK));
  const lean = 0.42 * Math.min(1, share / KINK);
  const y = Math.min(1, share / KINK) * 0.95 - drop * over ** 1.3;
  return [x + lean + (BENT - 0.42) * over, high * y, z];
}

/** What is left of the cloth over one pair of poles: strips that still lie on it and hang from its end. */
function rags(
  shape: Shape,
  random: RandomStream,
  pair: (typeof PAIRS)[number],
  count: number,
): void {
  const wide = (FRONT - BACK) / count;
  /** The share of a strip that lies on the poles. The rest hangs. */
  const lying = 0.35;
  for (let i = 0; i < count; i += 1) {
    const middle = BACK + (i + 0.5) * wide;
    const long = [0.5, 1.15, 0.75, 1.3][i % 4]! * random.between(0.85, 1.1);
    const start = random.between(KINK, 0.85);
    const twist = random.between(-0.1, 0.1);
    painted(shape, tone(AWNING, random.between(0.75, 1.25)), 0.05);
    sheet(shape, [3, 9], (u, v) => {
      const down = 1 - v;
      const hung = Math.max(0, down - lying) / (1 - lying);
      // It is frayed to a point that lies to one side.
      const half = wide * (0.46 - 0.3 * hung ** 3);
      const z = middle + (u - 0.5) * 2 * half + twist * hung;
      const [x, top] = onPole(pair, z, along(start, 1, Math.min(1, down / lying)));
      const out = x + 0.34 * long * hung ** 0.7 + 0.05 * hung * Math.sin(hung * 7 + i * 2);
      const sand = Math.max(0.05, sandAt(out, z) - 0.03);
      return [Math.min(1.68, out), Math.max(top + 0.04 - long * hung ** 1.2, sand), z];
    });
  }
}

/** A shovel whose blade is stuck in the sand. `lean` moves its grip to the side, in meters. */
function shovel(shape: Shape, [x, z]: readonly [number, number], lean: number): void {
  const y = Math.max(0, sandAt(x, z));
  painted(shape, PALE);
  const grip: Point = [x + lean, y + 1.15, z - 0.14];
  shape.bar([x, y + 0.1, z], grip, 0.026, 6);
  shape.bar([grip[0] - 0.11, grip[1], grip[2]], [grip[0] + 0.11, grip[1], grip[2]], 0.026, 6);
  painted(shape, STEEL, 0.4);
  const blade = [
    [-0.1, -0.3],
    [0.1, -0.3],
    [0.14, -0.1],
    [0.14, 0.17],
    [0.04, 0.23],
    [-0.04, 0.23],
    [-0.14, 0.17],
    [-0.14, -0.1],
  ] as const;
  plate(shape, blade, -0.015, 0.015, ([a, b, c]) => [
    x + a + (lean * b) / 1.15,
    y + b,
    z + c - 0.12 * b,
  ]);
}

export const storm: Draw = (shape, random) => {
  shape.use({ color: BROWN_LOAM, finish: FINISH.soil, gloss: 0.05 });
  sheet(
    shape,
    [26, 14],
    (u, v) => {
      const [x, z] = [along(-1.7, 1.2, u), along(0.98, -1.08, v)];
      return [x, sandAt(x, z), z];
    },
    false,
  );
  for (const pair of PAIRS) {
    painted(shape, STEEL, 0.35);
    for (const z of [BACK, FRONT]) {
      const bend = [0, KINK / 2, KINK - 0.02, KINK + 0.03, 0.74, 0.87, 1].map((share) =>
        onPole(pair, z, share),
      );
      shape.cord([[pair.x, -SUNK, z], ...bend], 0.038, 7);
    }
    shape.bar(onPole(pair, BACK - 0.06, 1), onPole(pair, FRONT + 0.06, 1), 0.03, 6);
  }
  for (const pair of PAIRS) rags(shape, random, pair, 4);
  // The largest piece lies under the sand, and only a part of it comes out on the lee side.
  painted(shape, AWNING, 0.05);
  sheet(shape, [12, 5], (u, v) => {
    const z = along(0.72, 0.02, u);
    const x = along(1.5 + 0.13 * Math.sin(u * 23), 0.98, v);
    return [
      x,
      Math.max(0, sandAt(x, z)) +
        0.035 +
        0.03 * Math.sin(u * 15 + v * 4) -
        SUNK * Math.max(0, 1 - v) ** 9,
      z,
    ];
  });
  shovel(shape, [-0.72, 0.7], -0.16);
  shovel(shape, [-0.22, 0.78], 0.12);
  return { width: 3.4, depth: 2.15, height: 2 };
};
