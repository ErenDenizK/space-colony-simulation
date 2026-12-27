/** Lines of a floating town: those that tie its rafts together, and those that hang down into the clouds. */

import { FINISH } from './model.ts';
import { Shape, type Point } from './shape.ts';
import type { StandIn, StandInWindow } from './stand-in.ts';

/** Length of a mooring line, measured over the ground plan, in meters. Copies are scaled to fit. */
export const MOORING_LENGTH = 45;
/** Difference in height between two versions of a mooring line, as a share of its length. */
const RISE_STEP = 0.2;
const RISES = 9;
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
/** Where the net begins and ends, as heights above the lower end, and half its width. */
const NET = { from: 10, to: 170, half: 3 } as const;

/**
 * The line of a water plant. It hangs into the clouds, with its lower end at the origin, and a long net
 * on it combs droplets out of them. Air down there is slower and pulls it back, so its upper end lies
 * behind the lower one. Lanterns show pilots where it is.
 */
export function plumbLine(): StandIn {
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
    0.055,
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
  for (let i = 0; i < 7; i += 1) {
    const lamp = at(PLUMB_LENGTH - 90 - i * 128);
    shape.use({ color: [0.9, 0.8, 0.6], finish: FINISH.lamp, slot: i });
    shape.ball(lamp, 0.22, 8);
    windows.push({ center: lamp, heading: 0, width: 0.4, height: 0.4, lamp });
  }
  return { mesh: shape.build(), width: 60, depth: 2 * PLUMB_LAG, height: PLUMB_LENGTH, windows };
}

/** What else hangs from the decks, and how far below them, in meters. */
export const HANGING = [
  { what: 'basket', length: 19 },
  { what: 'basket', length: 43 },
  { what: 'weight', length: 31 },
  { what: 'weight', length: 64 },
  { what: 'drain', length: 14 },
  { what: 'drain', length: 27 },
  { what: 'sampler', length: 118 },
] as const;
export type Hanging = (typeof HANGING)[number]['what'];

/** A basket on its bridle, wide enough for a crate, in which things go from deck to deck. */
function basket(shape: Shape): void {
  shape.use({ color: [0.43, 0.32, 0.18], gloss: 0.08 });
  const wall = [
    [0.4, 0.02],
    [0.52, 0.12],
    [0.6, 0.86],
    [0.66, 0.92],
    [0.62, 0.96],
    [0.54, 0.86],
    [0.46, 0.14],
    [0, 0.1],
  ] as const;
  shape.lathe([[0, 0], ...wall], 14);
  // Somebody has filled it.
  shape.use({ color: [0.5, 0.47, 0.38], gloss: 0.1 }).ball([0.05, 0.72, 0], [0.5, 0.36, 0.48], 12);
  shape.use(ROPE);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2;
    shape.bar([Math.sin(angle) * 0.63, 0.93, Math.cos(angle) * 0.63], [0, 2.4, 0], 0.016, 5);
  }
}

/** A lead weight, which keeps a deck from swinging when people walk about on it. */
function weight(shape: Shape): void {
  shape.use({ color: [0.17, 0.18, 0.18], gloss: 0.45 });
  const body = [
    [0, 0],
    [0.34, 0.08],
    [0.62, 0.42],
    [0.66, 0.74],
    [0.5, 1.2],
    [0.2, 1.62],
    [0.1, 1.9],
    [0, 1.95],
  ] as const;
  shape.lathe(body, 18);
  shape.use({ color: [0.56, 0.17, 0.09], gloss: 0.2 }).lathe(
    [
      [0.645, 0.58],
      [0.675, 0.62],
      [0.675, 0.8],
      [0.635, 0.84],
    ],
    18,
  );
}

/** The mouth of a hose, by which works let go of what they cannot use. */
function drain(shape: Shape): void {
  shape.use({ color: [0.24, 0.24, 0.22], gloss: 0.3 }).lathe(
    [
      [0.1, 0.5],
      [0.29, 0.02],
      [0.31, 0],
      [0.33, 0.03],
      [0.16, 0.62],
      [0.14, 1.1],
    ],
    14,
  );
}

/** A lantern of slats with instruments in it, as on every weather station. */
function sampler(shape: Shape, height: number): void {
  shape.use({ color: [0.78, 0.76, 0.7], gloss: 0.25 });
  for (let i = 0; i < 6; i += 1)
    shape.lathe(
      [
        [0.05, height + i * 0.16],
        [0.34, height + i * 0.16 - 0.04],
        [0.35, height + i * 0.16 - 0.01],
        [0.05, height + i * 0.16 + 0.07],
      ],
      12,
    );
}

/** One of `HANGING` on its line. The lower end is at the origin. */
export function hanging(variant: number): StandIn {
  const { what, length } = HANGING[variant]!;
  const shape = new Shape();
  if (what === 'basket') basket(shape);
  else if (what === 'weight') weight(shape);
  else if (what === 'drain') drain(shape);
  else for (const height of [0.1, 24, 51, 83]) sampler(shape, height);
  const [from, radius] = { basket: [2.4, 0.02], weight: [1.9, 0.03], drain: [1, 0.13], sampler: [0, 0.018] }[
    what
  ] as [number, number];
  shape.use(what === 'drain' ? { color: [0.24, 0.24, 0.22], gloss: 0.3 } : ROPE);
  hang(
    shape,
    [0, 0.5, 1].map((share): Point => [0, from + (length - from) * share, 0]),
    radius,
  );
  return { mesh: shape.build(), width: 1.4, depth: 1.4, height: length, windows: [] };
}
