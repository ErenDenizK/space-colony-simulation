/** Lines of a floating town: those that tie its rafts together, and those that hang down into the clouds. */

import { FINISH } from './model.ts';
import { Shape, type Point } from './shape.ts';
import type { StandIn, StandInWindow } from './stand-in.ts';

/** Length of a mooring line, measured over the ground plan, in meters. Copies are scaled to fit. */
export const MOORING_LENGTH = 45;
/** Difference in height between two versions of a mooring line, as a share of its length. */
const RISE_STEP = 0.12;
const RISES = 15;
export const MOORING_VARIANTS = RISES;

/** How much a version of a mooring line rises, as a share of its length. */
export const mooringRise = (variant: number): number => (variant - (RISES - 1) / 2) * RISE_STEP;

/** The version of a mooring line that comes closest to this rise. */
export const mooringFor = (rise: number): number =>
  Math.min(RISES - 1, Math.max(0, Math.round(rise / RISE_STEP + (RISES - 1) / 2)));

const ROPE = { color: [0.33, 0.29, 0.22], gloss: 0.08 } as const;
/** Cloth that has hung in the sun for years. */
const CLOTHS = [
  [0.5, 0.16, 0.09],
  [0.62, 0.56, 0.44],
  [0.58, 0.38, 0.13],
] as const;

function hang(shape: Shape, points: readonly Point[], radius: number): void {
  for (let i = 1; i < points.length; i += 1) shape.bar(points[i - 1]!, points[i]!, radius, 5);
}

/** A piece of cloth that one sees from both sides. */
function cloth(shape: Shape, corners: readonly Point[]): void {
  shape.face(corners).face([...corners].reverse());
}

/**
 * A rope that begins at the origin and ends ahead of it, and below it a slack hose with water. Small
 * cloths on the rope show pilots where it runs.
 */
export function mooring(variant: number): StandIn {
  const shape = new Shape();
  const rise = mooringRise(variant) * MOORING_LENGTH;
  const at = (share: number, sag: number, down = 0): Point => [
    0,
    rise * share - down - 4 * sag * share * (1 - share),
    MOORING_LENGTH * share,
  ];
  const along = (count: number, sag: number, down: number): Point[] =>
    Array.from({ length: count + 1 }, (_, i) => at(i / count, sag, down));
  shape.use(ROPE);
  hang(shape, along(12, 2.6, 0), 0.032);
  shape.use({ color: [0.2, 0.2, 0.19], gloss: 0.35 });
  hang(shape, along(12, 5.2, 0.9), 0.045);
  // Never at even distances, because people tie them on where one is missing.
  [0.13, 0.24, 0.41, 0.52, 0.66, 0.83].forEach((share, i) => {
    if ((i + variant) % 4 === 3) return;
    const [, y, z] = at(share, 2.6);
    const long = 0.75 + 0.3 * ((i * 7 + variant) % 3);
    shape.use({ color: CLOTHS[(i * 2 + variant) % CLOTHS.length]!, gloss: 0 });
    cloth(shape, [
      [0, y, z - 0.21],
      [0.1, y - long, z + 0.05],
      [0, y, z + 0.21],
    ]);
  });
  return {
    mesh: shape.build(),
    width: 0.5,
    depth: MOORING_LENGTH * 2,
    height: Math.max(8, Math.abs(rise)),
    windows: [],
  };
}

/** From the upper end of the long line to its lower one, in meters. */
export const PLUMB_LENGTH = 1130;
/** How far slower air below pulls the lower end back, in meters. */
export const PLUMB_LAG = 270;
/** Where the net begins and ends, as heights above the lower end. */
const NET = { from: 10, to: 170, half: 3 } as const;

/**
 * A line that hangs from a raft into the clouds, with its lower end at the origin. A long net on it
 * combs droplets out of the cloud, and the air down there, which is slower, holds the town by it. Its
 * upper end lies behind the lower one. Variant 1 carries lanterns.
 */
export function plumbLine(variant: number): StandIn {
  const shape = new Shape();
  const windows: StandInWindow[] = [];
  const at = (height: number, aside = 0): Point => {
    const down = 1 - height / PLUMB_LENGTH;
    return [aside, height, -PLUMB_LAG * (1 - down ** 1.8)];
  };
  shape.use(ROPE);
  hang(
    shape,
    Array.from({ length: 21 }, (_, i) => at((i / 20) * PLUMB_LENGTH)),
    0.045,
  );
  // Spreaders keep the net open.
  const rows = 6;
  const height = (i: number): number => NET.from + ((NET.to - NET.from) * i) / rows;
  shape.use({ color: [0.45, 0.43, 0.38], gloss: 0.3 });
  for (let i = 0; i <= rows; i += 1)
    shape.bar(at(height(i), -NET.half), at(height(i), NET.half), 0.09, 5);
  shape.use({ color: [0.72, 0.68, 0.58], gloss: 0.1 });
  for (let i = 0; i < rows; i += 1) {
    const [a, b] = [height(i) + 1.2, height(i + 1) - 1.2];
    cloth(shape, [
      at(a, -NET.half),
      at(a, NET.half),
      at(b, NET.half * 0.94),
      at(b, -NET.half * 0.94),
    ]);
  }
  if (variant === 1)
    for (let i = 0; i < 7; i += 1) {
      const lamp = at(PLUMB_LENGTH - 90 - i * 128);
      shape.use({ color: [0.9, 0.8, 0.6], finish: FINISH.lamp, slot: i });
      shape.ball(lamp, 0.22, 8);
      windows.push({ center: lamp, heading: 0, width: 0.4, height: 0.4, lamp });
    }
  return { mesh: shape.build(), width: 60, depth: 2 * PLUMB_LAG, height: PLUMB_LENGTH, windows };
}
