import { type BufferGeometry, Shape, Vector3 } from 'three';
import { Bench, type Space } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import { lerp, type Paint, rope, smoothstep, softBox } from '../../kit/shapes';
import { DOOR } from './form';
import type { Bar } from './recess-light';
import { forged, lathe, screwHead, slab } from './smith';

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** Places on the leaf, from its middle, in meters. They match the door of the kit. */
export const LATCH = {
  x: DOOR.width / 2 - 0.085,
  z: 0.075,
  reach: DOOR.height * 0.325,
  leverAt: DOOR.height * 0.034,
  leverZ: 0.129,
} as const;

/** Bright where gloves and tools polish it, and dull elsewhere. */
const polished: Paint = shade(PALETTE.steel, 1.35);
const DARK = shade(PALETTE.fitting, 1.12);

/** Paint is gone from the edges that hands pass, down to the metal. */
const rubbed =
  (color: Paint & object, wear: number): Paint =>
  (_position, normal) => {
    // Only the bevel around the face that looks out: its corners would break up the line.
    const flat = Math.abs(normal.z) < 0.25 || Math.abs(normal.z) > 0.95 ? 1 : 0;
    const base = color as ReturnType<typeof shade>;
    return base.clone().lerp(PALETTE.steel, flat < 0.97 ? 0.25 + 0.45 * wear : 0);
  };

/** A pillow block in two halves, bolted through both, with a bushing that the rod turns in. */
function addGuide(bench: Bench, y: number, wear: number): void {
  const { x, z } = LATCH;
  const on = (geometry: BufferGeometry, dz: number): BufferGeometry => geometry.translate(x, y, dz);
  bench.add('hard', on(slab(0.118, 0.066, 0.009, 0.05), 0.0205), rubbed(DARK, wear));
  // The upper half, seen from its end: two wings and an arch over the rod.
  const arch = new Shape();
  arch.moveTo(-0.057, 0);
  arch.lineTo(0.057, 0);
  arch.lineTo(0.057, 0.016);
  arch.lineTo(0.0365, 0.016);
  arch.quadraticCurveTo(0.0315, 0.0165, 0.0295, 0.021);
  arch.absarc(0, 0.004, 0.0335, 0.52, Math.PI - 0.52, false);
  arch.quadraticCurveTo(-0.0315, 0.0165, -0.0365, 0.016);
  arch.lineTo(-0.057, 0.016);
  arch.closePath();
  const cap = forged(arch, 0.058, 0.0028, { curveSegments: 14 });
  // Lay it down: its outline looked up, and now it looks out of the door.
  cap.rotateX(Math.PI / 2).translate(0, 0.029, 0);
  bench.add('hard', on(cap, 0.0725), rubbed(DARK, wear));
  for (const side of [-1, 1]) {
    bench.add(
      'fittings',
      lathe(
        [
          [0.0255, 0],
          [0.0255, 0.0055, 0.0018],
          [0.0175, 0.0055],
        ],
        new Vector3(x, y + side * 0.029, z),
        new Vector3(0, side, 0),
        28,
      ),
      shade(PALETTE.steel, 0.72),
    );
    const { cap: head, hole } = screwHead(
      new Vector3(x + side * 0.0475, y, 0.0885),
      Z,
      0.0075,
      0.0075,
    );
    bench.add('fittings', head, PALETTE.steel);
    bench.add('hard', hole, PALETTE.rubber);
  }
}

/** A dog: a hub pinned to the rod, and a forged arm that thins toward its tip. */
function addDog(bench: Bench, y: number, turn: number): void {
  const { x, z } = LATCH;
  bench.add(
    'fittings',
    lathe(
      [
        [0.018, -0.04],
        [0.031, -0.04, 0.003],
        [0.031, 0.04, 0.003],
        [0.018, 0.04],
      ],
      new Vector3(x, y, z),
      Y,
      28,
    ),
    PALETTE.steel,
  );
  const arm = new Shape();
  arm.moveTo(0, -0.027);
  arm.lineTo(0.05, -0.027);
  arm.quadraticCurveTo(0.08, -0.026, 0.1, -0.019);
  arm.lineTo(0.17, -0.017);
  arm.absarc(0.171, 0, 0.017, -Math.PI / 2, Math.PI / 2, false);
  arm.lineTo(0.1, 0.019);
  arm.quadraticCurveTo(0.08, 0.026, 0.05, 0.027);
  arm.lineTo(0, 0.027);
  arm.closePath();
  // It lies in front of the rod, so that it passes over the frame.
  const plate = forged(arm, 0.024, 0.004, { curveSegments: 6 }).translate(0, 0, 0.022);
  bench.add('fittings', plate.rotateY(turn).translate(x, y, z), (_position, normal) =>
    shade(PALETTE.steel, Math.abs(normal.y) > 0.3 && Math.abs(normal.y) < 0.95 ? 1.35 : 1),
  );
  const out = new Vector3(Math.sin(turn), 0, Math.cos(turn));
  const { cap, hole } = screwHead(
    new Vector3(x, y, z).addScaledVector(out, 0.0455),
    out,
    0.0085,
    0.006,
  );
  bench.add('fittings', cap, PALETTE.steel);
  bench.add('hard', hole, PALETTE.rubber);
}

/** On the frame: a plate with a ramp, on which the dog climbs and so presses the leaf on its seal. */
function addKeeper(bench: Bench, y: number): void {
  const x = LATCH.x + 0.158;
  bench.add('hard', slab(0.086, 0.132, 0.014, 0.013).translate(x, y, 0.0645), DARK);
  bench.add(
    'fittings',
    softBox([0.062, 0.062, 0.03], [x - 0.004, y, 0.083], 0.0095, [0, -0.13, 0], 3),
    shade(PALETTE.steel, 0.8),
  );
  for (const side of [-1, 1]) {
    const { cap, hole } = screwHead(new Vector3(x, y + side * 0.048, 0.077), Z, 0.0085, 0.007);
    bench.add('fittings', cap, PALETTE.steel);
    bench.add('hard', hole, PALETTE.rubber);
  }
}

/**
 * A hub with a clamp screw on a shaft, an arm, and a grip. Built pointing to -x from the shaft;
 * `turn` swings it down. `out` is 1 on the outside of the leaf and -1 inside.
 */
function addLever(bench: Bench, at: Vector3, turn: number, out: 1 | -1): void {
  const place = (geometry: BufferGeometry): BufferGeometry => {
    if (out < 0) geometry.rotateY(Math.PI).rotateZ(Math.PI);
    return geometry.rotateZ(turn).translate(at.x, at.y, at.z);
  };
  // Seen from the front: an eye around the shaft with a slotted ear below, which the screw closes.
  const eye = new Shape();
  eye.absarc(0, 0, 0.0365, -1.2, Math.PI * 1.5 - 0.42, false);
  eye.lineTo(-0.0145, -0.054);
  eye.lineTo(-0.002, -0.054);
  eye.lineTo(-0.002, -0.026);
  eye.lineTo(0.002, -0.026);
  eye.lineTo(0.002, -0.054);
  eye.lineTo(0.0145, -0.054);
  eye.closePath();
  bench.add(
    'fittings',
    place(forged(eye, 0.03, 0.003, { curveSegments: 26 }).translate(0, 0, -0.015)),
    (_position, normal) =>
      shade(PALETTE.steel, Math.abs(normal.z) > 0.25 && Math.abs(normal.z) < 0.95 ? 1.4 : 0.98),
  );
  bench.add(
    'fittings',
    place(
      lathe(
        [
          [0.0175, 0],
          [0.0175, 0.0065, 0.002],
          [0.0002, 0.0072],
        ],
        new Vector3(0, 0, 0.0135),
        Z,
        28,
      ),
    ),
    shade(PALETTE.steel, 0.7),
  );
  const { cap, hole } = screwHead(new Vector3(0.014, -0.044, 0), X, 0.0068, 0.0085);
  bench.add('fittings', place(cap), PALETTE.steel);
  bench.add('hard', place(hole), PALETTE.rubber);
  const along = (from: number, to: number, steps: number): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => new Vector3(-lerp(from, to, i / steps), 0, 0));
  // The arm flares into the hub, as forged parts do.
  bench.add(
    'fittings',
    place(
      rope(along(0.028, 0.16, 10), (u) => 0.0118 + 0.0085 * (1 - smoothstep(0, 0.42, u)) ** 2, 20),
    ),
    PALETTE.steel,
  );
  for (const [from, to] of [
    [0.147, 0.1575],
    [0.3705, 0.381],
  ] as const)
    bench.add(
      'fittings',
      place(
        lathe(
          [
            [0.011, 0],
            [0.0205, 0, 0.0022],
            [0.0205, to - from, 0.0022],
            [0.0004, to - from],
          ],
          new Vector3(-from, 0, 0),
          X.clone().negate(),
          28,
        ),
      ),
      polished,
    );
  // Rubber with shallow grooves, a little thicker in the middle of the palm.
  const grip = Array.from({ length: 33 }, (_, i) => i / 32);
  bench.add(
    'grip',
    place(
      rope(
        grip.map((u) => new Vector3(-lerp(0.157, 0.371, u), 0, 0)),
        (u) => {
          const groove =
            u > 0.12 && u < 0.88 ? 0.0011 * (0.5 - 0.5 * Math.cos(u * Math.PI * 16)) : 0;
          return 0.0195 + 0.0028 * Math.sin(u * Math.PI) - groove;
        },
        20,
      ),
    ),
    shade(PALETTE.rubber, 1.25),
  );
}

/** How far lever and dogs have turned, from 0 (thrown) to 1 (free). They go before the leaf moves. */
export const releaseOf = (open: number): number => smoothstep(0, 0.12, open);

export interface LatchOptions {
  frame: Bench;
  leaf: Bench;
  open: number;
  wear: number;
}

/**
 * The lever turns a shaft through the leaf. A small gear case leads that turn into the rod, and the
 * rod swings two dogs off their keepers and back over the leaf, clear of the frame.
 */
export function addLatch({ frame, leaf, open, wear }: LatchOptions): void {
  const { x, z, reach, leverAt, leverZ } = LATCH;
  const release = releaseOf(open);
  leaf.add(
    'fittings',
    lathe(
      [
        [0.0004, -reach - 0.078],
        [0.017, -reach - 0.078, 0.004],
        [0.017, reach + 0.078, 0.004],
        [0.0004, reach + 0.078],
      ],
      new Vector3(x, 0, z),
      Y,
      28,
    ),
    PALETTE.steel,
  );
  for (const side of [-1, 1]) {
    addGuide(leaf, side * (reach - 0.17), wear);
    addDog(leaf, side * reach, -release * 2.75);
    addKeeper(frame, side * reach);
  }
  // The gear case: a cast box around the rod, with a cover and a boss for the shaft.
  const on = (geometry: BufferGeometry, dz: number): BufferGeometry =>
    geometry.translate(x, leverAt, dz);
  leaf.add('hard', on(slab(0.104, 0.142, 0.022, 0.014, 0.003, 10), 0.0205), rubbed(DARK, wear));
  leaf.add('hard', on(slab(0.078, 0.116, 0.02, 0.074, 0.006, 10), 0.03), rubbed(DARK, wear));
  for (const end of [-1, 1])
    leaf.add(
      'fittings',
      lathe(
        [
          [0.0265, 0],
          [0.0265, 0.008, 0.002],
          [0.0175, 0.008],
        ],
        new Vector3(x, leverAt + end * 0.0575, z),
        new Vector3(0, end, 0),
        28,
      ),
      shade(PALETTE.steel, 0.72),
    );
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const { cap, hole } = screwHead(
      new Vector3(x + sx * 0.027, leverAt + sy * 0.0465, 0.1035),
      Z,
      0.0048,
      0.0036,
    );
    leaf.add('fittings', cap, PALETTE.steel);
    leaf.add('hard', hole, PALETTE.rubber);
  }
  leaf.add(
    'fittings',
    lathe(
      [
        [0.026, 0],
        [0.026, 0.0115, 0.002],
        [0.012, 0.0115],
      ],
      new Vector3(x, leverAt, 0.103),
      Z,
      28,
    ),
    shade(PALETTE.steel, 0.85),
  );
  addLever(leaf, new Vector3(x, leverAt, leverZ), release * 1.35, 1);
  if (open <= 0) return;
  // The same shaft comes out inside, with a second lever for the way out.
  leaf.add(
    'fittings',
    lathe(
      [
        [0.05, 0],
        [0.05, 0.01, 0.004],
        [0.026, 0.012, 0.004],
        [0.026, 0.05, 0.002],
        [0.01, 0.05],
      ],
      new Vector3(x - 0.045, leverAt, -0.112),
      Z.clone().negate(),
      28,
    ),
    PALETTE.steel,
  );
  addLever(leaf, new Vector3(x - 0.045, leverAt, -0.176), release * 1.35, -1);
}

/** The parts of the latch that are large enough to throw a shadow, on the shut or open leaf. */
export function latchBars(frame: Space, leaf: Space, open: number): Bar[] {
  const { x, z, reach, leverAt, leverZ } = LATCH;
  const release = releaseOf(open);
  const swing = release * 1.35;
  const lever = (share: number): Vector3 =>
    leaf(x - Math.cos(swing) * share, leverAt - Math.sin(swing) * share, leverZ);
  const bars: Bar[] = [
    { from: leaf(x, -reach - 0.078, z), to: leaf(x, reach + 0.078, z), radius: 0.017 },
    { from: lever(0.03), to: lever(0.15), radius: 0.013 },
    { from: lever(0.155), to: lever(0.375), radius: 0.021 },
    { from: leaf(x, leverAt - 0.04, 0.07), to: leaf(x, leverAt + 0.04, 0.07), radius: 0.037 },
  ];
  for (const side of [-1, 1]) {
    const y = side * reach;
    const turn = -release * 2.75;
    const tip = (share: number): Vector3 =>
      leaf(
        x + Math.cos(turn) * share + Math.sin(turn) * 0.034,
        y,
        z - Math.sin(turn) * share + Math.cos(turn) * 0.034,
      );
    bars.push({ from: tip(0), to: tip(0.17), radius: 0.02 });
    bars.push({
      from: leaf(x - 0.02, side * (reach - 0.17), 0.075),
      to: leaf(x + 0.02, side * (reach - 0.17), 0.075),
      radius: 0.031,
    });
    bars.push({
      from: frame(x + 0.15, y - 0.03, 0.08),
      to: frame(x + 0.15, y + 0.03, 0.08),
      radius: 0.02,
    });
  }
  return bars;
}
