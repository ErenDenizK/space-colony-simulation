/** What stands on the deck beside the rack: the basket in which weed comes, and the sacks in which it goes. */
import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { SEA, smooth, tube } from '../../kit/sea';
import { gridSurface, lerp, loftLoops, type PartBin, smoothstep } from '../../kit/shapes';
import { knot, v3 } from './frame';
import { blade, weedTone } from './kelp';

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
  const tone = blend(SEA.bamboo, SEA.oldBamboo, 0.35);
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
  parts.add('wood', tube(turn, 0.019, 6), SEA.bamboo);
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
    const width = lerp(0.1, 0.14, random());
    blade(weed, { path, facing: v3(0, 1, 0), width, dry, ruffle: 0.008 }, random);
  }
}

export interface SackShape {
  at: Vector3;
  height?: number;
  radius?: number;
  /** How far its top leans over, in meters. */
  lean?: readonly [x: number, z: number];
  isOpen?: boolean;
  tone?: Color;
}

/** Dry weed weighs little, so a full sack is as round as a pillow and leans on whatever is near. */
export function sack(parts: PartBin, weed: PartBin, shape: SackShape, random: Random): void {
  const { at, height = 0.66, radius = 0.24, lean = [0, 0], isOpen = false } = shape;
  const tone = shape.tone ?? PALETTE.canvas;
  const sides = 16;
  const phase = random() * 6;
  // Height, girth, and depth of the folds below the cord.
  const outline: [number, number, number][] = isOpen
    ? [
        [0, 0.72, 0],
        [0.03, 0.9, 0],
        [0.16, 1.04, 0.01],
        [0.36, 1.02, 0.015],
        [0.6, 0.94, 0.03],
        [0.84, 0.94, 0.03],
      ]
    : [
        [0, 0.72, 0],
        [0.03, 0.9, 0],
        [0.18, 1.04, 0.01],
        [0.4, 1.0, 0.02],
        [0.6, 0.84, 0.05],
        [0.74, 0.55, 0.12],
        [0.82, 0.24, 0.16],
        [0.86, 0.17, 0.1],
        [0.93, 0.36, 0.3],
        [1, 0.52, 0.34],
      ];
  const middle = (share: number): Vector3 =>
    at.clone().add(v3(lean[0] * share * share, share * height, lean[1] * share * share));
  const round = ([share, girth, fold]: [number, number, number]): Vector3[] =>
    ring(
      middle(share),
      radius * girth,
      sides,
      (k) =>
        radius * girth * fold * Math.sin(k * ((Math.PI * 2 * 5) / sides) + phase) +
        0.008 * Math.sin(k * 0.8 + phase),
    );
  const rows = outline.map(round);
  const paint = (p: Vector3, n: Vector3): Color =>
    shade(tone, lerp(0.72, 1.05, smoothstep(0, 0.2, p.y - at.y)) * (0.9 + 0.12 * Math.max(0, n.y)));
  parts.add('cloth', loftSmooth(rows), paint);
  if (!isOpen) {
    const top = rows.at(-1)!.map((p) => p.clone());
    const dip = middle(0.9);
    parts.add(
      'cloth',
      gridSurface([top, top.map(() => dip.clone())], { closed: true, flip: true }),
      shade(tone, 0.6),
    );
    const axis = middle(0.9).sub(middle(0.8)).normalize();
    knot(parts, middle(0.855), axis, radius * 0.24, 0.045, SEA.rope);
    return;
  }
  // Its edge is rolled outward, so there the inner side of the cloth shows.
  parts.add('cloth', gridSurface(ROLL.map(round), { closed: true }), shade(tone, 0.96));
  heapOfWeed(weed, middle(0.76), { radius: radius * 0.93, high: 0.1, dry: 0.95, count: 9 }, random);
}

/** The rolled edge of an open sack, from its inside over the top to the hem. */
const ROLL: [number, number, number][] = [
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
      shade(PALETTE.canvas, tone),
    );
  }
}
