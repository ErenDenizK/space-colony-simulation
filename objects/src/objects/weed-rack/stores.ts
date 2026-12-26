/** What stands on the deck beside the rack: the basket in which weed comes, and the sacks in which it goes. */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { SEA, smooth, tube } from '../../kit/sea';
import {
  gridSurface,
  lerp,
  loftLoops,
  type Paint,
  type PartBin,
  smoothstep,
} from '../../kit/shapes';
import { knot, v3 } from './frame';
import { blade, holdfast, weedTone } from './kelp';

type Random = () => number;

const ring = (
  center: Vector3,
  radius: number,
  sides: number,
  bump: (k: number) => number = () => 0,
): Vector3[] =>
  Array.from({ length: sides }, (_, k) => {
    const angle = (k / sides) * Math.PI * 2;
    const r = radius + bump(k);
    return center.clone().add(v3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
  });

/** Split cane, woven. Water runs out of it on the way up from the boat. */
export function basket(parts: PartBin, at: Vector3, { radius = 0.33, height = 0.36 } = {}): void {
  const [sides, rows] = [18, 6];
  const wide = (share: number): number => radius * lerp(0.78, 1, Math.sin(share * 1.7));
  const skin = (inset: number, bump: number, count = rows): Vector3[][] =>
    Array.from({ length: count + 1 }, (_, i) =>
      ring(at.clone().add(v3(0, (i / count) * height, 0)), wide(i / count) - inset, sides, (k) =>
        (i + k) % 2 === 0 ? bump : -bump,
      ),
    );
  const tone = blend(SEA.bamboo, SEA.oldBamboo, 0.9);
  parts.add('wood', gridSurface(skin(0, 0.008), { closed: true, flip: true }), (_p, _n, index) =>
    shade(tone, (Math.floor(index / sides) + (index % sides)) % 2 === 0 ? 1.08 : 0.55),
  );
  parts.add('wood', gridSurface(skin(0.02, 0, 2), { closed: true }), shade(tone, 0.6));
  const turn = Array.from({ length: 21 }, (_, i) => {
    const angle = (i / 20) * Math.PI * 2;
    return at
      .clone()
      .add(
        v3(
          Math.cos(angle) * (wide(1) - 0.008),
          height + 0.004,
          Math.sin(angle) * (wide(1) - 0.008),
        ),
      );
  });
  parts.add('wood', tube(turn, 0.019, 6), blend(SEA.bamboo, SEA.oldBamboo, 0.5));
  for (const side of [1, -1]) {
    const r = wide(1) - 0.004;
    const grip = smooth(
      [
        v3(side * r, height - 0.02, -0.09),
        v3(side * (r + 0.03), height + 0.075, -0.055),
        v3(side * (r + 0.03), height + 0.075, 0.055),
        v3(side * r, height - 0.02, 0.09),
      ].map((p) => p.add(at)),
      4,
    );
    parts.add('rope', tube(grip, 0.0135, 6), SEA.rope);
  }
}

/** Weed in a heap, inside of something round. */
export function heapOfWeed(
  weed: PartBin,
  at: Vector3,
  shape: { radius: number; high: number; dry: number; count: number },
  random: Random,
): void {
  const { radius, high, dry, count } = shape;
  const lift = (r: number): number => high * (1 - (r / radius) ** 2);
  const rows = [1, 0.72, 0.4, 0.02].map((share) =>
    ring(
      at.clone().add(v3(0, lift(share * radius) - 0.015, 0)),
      radius * share,
      14,
      (k) => 0.012 * Math.sin(k * 2.3),
    ),
  );
  weed.add('weed', gridSurface(rows, { closed: true, flip: true }), shade(weedTone(dry), 0.85));
  // Blades from the middle outward, the lowest first. None cuts through another, or both turn black.
  for (let i = 0; i < count; i += 1) {
    const turn = i * 2.4;
    const layer = i / count;
    const path = Array.from({ length: 6 }, (_, k) => {
      const share = k / 5;
      const r = lerp(0.04, lerp(0.96, 0.62, layer), share) * radius;
      const angle = turn + 0.9 * share;
      const y = lift(r) + 0.008 + 0.034 * layer + 0.012 * Math.sin(Math.PI * share);
      return at.clone().add(v3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    });
    const width = lerp(0.055, 0.085, random());
    blade(weed, { path, facing: v3(0, 1, 0), width, dry, ruffle: 0.008 }, random);
  }
  // The claw with which one of them held on to a hull lies on top.
  const claw = at.clone().add(v3(radius * 0.2, lift(radius * 0.25) + 0.07, radius * 0.15));
  holdfast(weed, claw, v3(0.5, 1, 0.3), 0.055, shade(weedTone(dry, 0.9), 0.9));
}

/** Cloth pressed from weed: it was white once, and salt and hands have made it gray. */
const CLOTH = blend(PALETTE.canvas, PALETTE.webbing, 0.5);
const STAIN = blend(PALETTE.webbing, SEA.weed, 0.35);

/** It stands on a wet deck, and water climbs in it as in a wick. */
const stained =
  (tone: Color): Paint =>
  ({ x, y, z }, n) => {
    const line = 0.085 + 0.022 * Math.sin(x * 21 + z * 9) + 0.012 * Math.sin(z * 37);
    const dry = smoothstep(line - 0.03, line + 0.02, y);
    const rim = Math.exp(-(((y - line - 0.025) / 0.018) ** 2));
    return blend(STAIN, shade(tone, 0.9 + 0.14 * Math.max(0, n.y)), dry - 0.35 * rim);
  };

interface FullSack {
  at: Vector3;
  height: number;
  radius: number;
  /** Which way it has sunk, as an angle from +x toward +z, and how far, from 0 to 1. */
  toward: number;
  sunk: number;
  /** Turned over so far, in radians, and lying on its side. */
  fallen?: number;
  /** Holds it back where it leans on something. */
  pressed?: (at: Vector3) => Vector3;
}

/** Height, girth, and how far the cloth is drawn into folds, from the foot to the end above the cord. */
const FULL: readonly (readonly [number, number, number])[] = [
  [0, 0.78, 0],
  [0.05, 1, 0],
  [0.19, 1.13, 0.16],
  [0.34, 1.08, 0.36],
  [0.46, 0.95, 0.6],
  [0.58, 0.9, 0.8],
  [0.7, 0.68, 0.85],
  [0.79, 0.36, 1],
  [0.84, 0.2, 0.5],
  [0.9, 0.34, 1],
  [1, 0.44, 1],
];
/** Where the cord has gathered folds, as angles. No hand spaces them evenly. */
const FOLDS = [0.3, 1.15, 2.4, 3.05, 4.3, 5.35];

/** A full sack is light. It sinks into itself, creases on that side, and its tied end falls over. */
function fullSack(parts: PartBin, shape: FullSack): void {
  const { at, height, radius, toward, sunk, fallen = 0, pressed = (p) => p } = shape;
  const way = v3(Math.cos(toward), 0, Math.sin(toward));
  const over = v3(0, 1, 0).cross(way).normalize();
  const place = (p: Vector3): Vector3 => {
    if (fallen > 0) p.applyAxisAngle(over, fallen).add(v3(0, radius * 0.86, 0));
    return pressed(p.setY(Math.max(0.002, p.y)).add(at));
  };
  const middle = (share: number): Vector3 => {
    const flop = Math.max(0, share - 0.84) * height;
    const lean = sunk * height * 0.34 * share ** 1.6 + flop * 1.5;
    return way
      .clone()
      .multiplyScalar(lean)
      .setY(share * height * (1 - 0.12 * sunk) - flop * 1.1);
  };
  const sides = 20;
  const rows = FULL.map(([share, girth, drawn]) => {
    const center = middle(share);
    return Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      const fold = FOLDS.reduce((sum, one) => {
        const off = Math.abs(((angle - one + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        return sum + Math.exp(-((off / 0.21) ** 2));
      }, 0);
      const inward = Math.max(0, Math.cos(angle - toward));
      // On the side to which it sinks, the belly hangs over a crease.
      const crease =
        sunk * inward * (0.3 * bump(share, 0.46, 0.07) - 0.16 * bump(share, 0.26, 0.12));
      const oval = 1 + 0.1 * Math.cos(2 * (angle - toward) + 0.8);
      const r = radius * girth * oval * (1 - 0.24 * drawn * fold - crease);
      return place(center.clone().add(v3(Math.cos(angle) * r, 0, Math.sin(angle) * r)));
    });
  });
  const paint = stained(CLOTH);
  parts.add('cloth', loftSmooth(rows), (p, n, index) => {
    const tone = typeof paint === 'function' ? paint(p, n, index) : paint;
    return shade(tone, Math.floor(index / sides) === 8 ? 0.6 : 1);
  });
  const top = rows.at(-1)!;
  const dip = place(middle(0.9));
  parts.add(
    'cloth',
    gridSurface([top.map((p) => p.clone()), top.map(() => dip.clone())], {
      closed: true,
      flip: true,
    }),
    shade(CLOTH, 0.55),
  );
  const [below, above] = [place(middle(0.8)), place(middle(0.88))];
  knot(parts, place(middle(0.84)), above.sub(below).normalize(), radius * 0.25, 0.042, SEA.oldRope);
}

const bump = (share: number, at: number, wide: number): number =>
  Math.exp(-(((share - at) / wide) ** 2));

/** Three full sacks, put down in a hurry: two lean on each other, and one has fallen over before them. */
export function fullSacks(parts: PartBin): void {
  // Soft things that lean on each other are flat where they meet.
  const between = { x: 2.72, z: 0.115 };
  fullSack(parts, {
    at: v3(2.98, 0, -0.2),
    height: 0.74,
    radius: 0.25,
    toward: 2.5,
    sunk: 0.45,
    pressed: (p) => p.set(Math.max(p.x, between.x + 0.003), p.y, Math.min(p.z, between.z)),
  });
  fullSack(parts, {
    at: v3(2.46, 0, -0.24),
    height: 0.7,
    radius: 0.24,
    toward: 0.15,
    sunk: 1,
    pressed: (p) => p.set(Math.min(p.x, between.x - 0.003), p.y, Math.min(p.z, between.z)),
  });
  fullSack(parts, {
    at: v3(2.42, 0, 0.4),
    height: 0.72,
    radius: 0.22,
    toward: 0.12,
    sunk: 0.75,
    fallen: 1.42,
    pressed: (p) => p.setZ(Math.max(p.z, between.z + 0.004)),
  });
}

export interface OpenSack {
  at: Vector3;
  height: number;
  radius: number;
}

/** A sack that somebody is still filling. Its edge is rolled down, so that a hand can reach in. */
export function openSack(
  parts: PartBin,
  weed: PartBin,
  { at, height, radius }: OpenSack,
  random: Random,
): void {
  const sides = 16;
  const phase = random() * 6;
  const middle = (share: number): Vector3 =>
    at.clone().add(v3(0.05 * share * share, share * height, 0.03 * share * share));
  const round = ([share, girth, fold]: readonly [number, number, number]): Vector3[] =>
    ring(middle(share), radius * girth, sides, (k) => {
      const angle = (k / sides) * Math.PI * 2;
      const slack = fold * Math.sin(5 * angle + phase) + 0.07 * Math.cos(2 * angle + phase);
      return radius * girth * slack;
    });
  parts.add('cloth', loftSmooth(HALF_FULL.map(round)), stained(CLOTH));
  // Its edge is rolled outward, so there the inner side of the cloth shows.
  parts.add('cloth', gridSurface(ROLL.map(round), { closed: true }), shade(CLOTH, 1.08));
  heapOfWeed(weed, middle(0.76), { radius: radius * 0.9, high: 0.1, dry: 0.95, count: 9 }, random);
}

const HALF_FULL: readonly (readonly [number, number, number])[] = [
  [0, 0.76, 0],
  [0.05, 0.98, 0],
  [0.2, 1.12, 0.02],
  [0.4, 1.02, 0.05],
  [0.52, 0.93, 0.07],
  [0.66, 0.97, 0.05],
  [0.84, 0.9, 0.03],
];

/** The rolled edge of an open sack, from its inside over the top to the hem. */
const ROLL: readonly (readonly [number, number, number])[] = [
  [0.72, 0.86, 0.03],
  [0.9, 0.95, 0.03],
  [0.93, 1.03, 0.03],
  [0.89, 1.11, 0.03],
  [0.8, 1.12, 0.03],
  [0.74, 0.92, 0.03],
];

const loftSmooth = (rows: Vector3[][]): ReturnType<typeof gridSurface> =>
  gridSurface(rows, { closed: true, flip: true });

/** An empty sack, folded over something. */
export function foldedSack(parts: PartBin, at: Vector3, turn: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  for (const [i, tone] of [0.8, 1, 0.92].entries()) {
    const [a, b] = [0.17 - 0.006 * i, 0.105 - 0.005 * i];
    const loop = (y: number, inset: number): Vector3[] =>
      [
        [-1, -0.8],
        [-0.9, -1],
        [0.9, -1],
        [1, -0.8],
        [1, 0.8],
        [0.9, 1],
        [-0.9, 1],
        [-1, 0.8],
      ].map(([u, w]) => {
        const [x, z] = [u! * (a - inset), w! * (b - inset)];
        return at.clone().add(v3(x * c + z * s, y, -x * s + z * c));
      });
    const y = i * 0.019;
    parts.add(
      'cloth',
      loftLoops([loop(y, 0.008), loop(y + 0.009, 0), loop(y + 0.0195, 0.009)], {
        capStart: true,
        capEnd: true,
      }),
      shade(CLOTH, tone),
    );
  }
}
