import { type Color, PlaneGeometry, Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, place, profileRing, softBox } from '../../kit/shapes';
import { Nook } from '../../../../buildings/hall-parts/nook';
import { around, frontAt, outward, SIGHT, type TankSize } from './form';

/** A window from the foot of the tank to its shoulder, with a lamp behind the water. */
export function addSight(parts: PartBin, size: TankSize, level: number): void {
  const { x, y, width, height, front, back, radius } = SIGHT;
  const wall = 0.12;
  const shape = { width, height, radius, cornerSteps: 3 };
  const at = (a: number, b: number, c: number): Vector3 => new Vector3(x + a, y + b, front + c);
  // The crate of the window: a lip that catches light, the reveal, and the frame in it.
  const ring = (
    group: string,
    paint: Color,
    profile: readonly (readonly [out: number, z: number])[],
  ): void => {
    parts.add(group, profileRing(shape, profile, at, { orient: false }), paint);
  };
  ring('hard', PALETTE.shellDark, [
    [0, frontAt(size, x, y).point.z - front],
    [0, -0.12],
    [0.028, -0.1],
    [0.02, 0],
    [-wall + 0.02, 0],
    [-wall, -0.1],
    [-wall - 0.07, -0.2],
  ]);
  // The lip hides the corners of the box behind it, so they need not be round.
  const [a, b] = [width / 2 - wall, height / 2 - wall];
  const corners = [
    [a, b],
    [-a, b],
    [-a, -b],
    [a, -b],
  ] as const;
  corners.forEach((from, i) => {
    const sides = [from, corners[(i + 1) % 4]!];
    parts.add(
      'sight',
      gridSurface([-0.18, back - front].map((z) => sides.map(([p, q]) => at(p, q, z)))),
      PALETTE.shellInside,
    );
  });
  parts.add(
    'glass',
    place(new PlaneGeometry(width - wall * 2 - 0.12, height - wall * 2 - 0.12), at(0, 0, -0.16)),
    PALETTE.linen,
  );
  // A bolted bar grips the coat all around the window.
  const middle = frontAt(size, x, y).point.z;
  parts.add(
    'hard',
    profileRing(
      { width: width + 0.1, height: height + 0.1, radius: radius + 0.05, cornerSteps: 2 },
      [
        [0.1, -0.02],
        [0.07, 0.16],
        [-0.02, 0.17],
      ],
      (a, b, c) => new Vector3(x + a, y + b, middle + c),
      { orient: false },
    ),
    PALETTE.fitting,
  );
  const low = y - height / 2 + 0.13;
  const tall = height - 0.26;
  const top = low + tall * level;
  const wide = width - 0.27;
  const pane = (group: string, from: number, to: number, z: number): void => {
    const row = (b: number): Vector3[] =>
      [-wide / 2, wide / 2].map((a) => new Vector3(x + a, b, back + z));
    parts.add(group, gridSurface([row(from), row(to)]), PALETTE.linen);
  };
  pane('water', low, top, 0.32);
  pane('air', top, low + tall, 0.22);
  // A float rides on the water, and bars tell the days that it lasts.
  const inside = new Nook(parts, 'sight', [x, 0, back + 0.44]);
  inside.lathe(
    [
      [0.06, -0.12],
      [0.19, -0.06],
      [0.2, 0.05],
      [0.07, 0.13],
    ],
    [0.02, top + 0.02, 0],
    PALETTE.accent,
    18,
  );
  const marks = 9;
  const bar = (at: number, long: number, paint: Color): void => {
    inside.box([long, 0.03, 0.03], [-wide / 2 + long / 2, at, 0.08], paint);
  };
  for (let i = 1; i < marks; i += 1)
    bar(low + (tall * i) / marks, i % 3 === 0 ? 0.3 : 0.16, shade(PALETTE.fitting, 0.8));
}

/**
 * The window looks to the front only. Whoever brings the ice reads the same water in a slim glass
 * above the roofs of the crates.
 */
export function addGauge(parts: PartBin, size: TankSize, t: number, level: number): void {
  const [low, high] = [2.92, 4.72];
  const r = size.radius + 0.5;
  const turn: [number, number, number] = [0, (t + 0.5) * Math.PI * 2, 0];
  const at = (out: number, y: number, aside = 0): Vector3 =>
    around(size, t, r + out, y).addScaledVector(outward(t + 0.25), aside);
  const box = (dims: [number, number, number], out: number, y: number, paint: Color): void => {
    parts.add('hard', softBox(dims, at(out, y).toArray(), 0, turn), paint);
  };
  box([0.4, high - low, 0.08], 0, (low + high) / 2, PALETTE.shellDark);
  for (const y of [low, high]) {
    box([0.46, 0.14, 0.22], 0.03, y, PALETTE.fitting);
    box([0.1, 0.1, 0.5], -0.26, y, PALETTE.fitting);
  }
  const top = lerp(low + 0.07, high - 0.07, level);
  const pane = (group: string, from: number, to: number): void => {
    const row = (y: number): Vector3[] => [0.1, -0.1].map((aside) => at(0.05, y, aside));
    parts.add(group, gridSurface([row(from), row(to)]), PALETTE.linen);
  };
  pane('water', low + 0.07, top);
  pane('air', top, high - 0.07);
  for (const y of [low + 0.6, low + 1.2]) box([0.3, 0.035, 0.05], 0.05, y, PALETTE.fitting);
}
