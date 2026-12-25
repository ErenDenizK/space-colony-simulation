/**
 * Plain figures, so that every scene has a human scale. Stand-ins, not the final people.
 *
 * A figure is an object like any other. It stands on its origin, is about
 * 1.7 m tall, and faces +z. The lamp of the room where it stands lights it.
 */

import type { Rgb } from '../look.ts';
import { FINISH } from './model.ts';
import type { StandIn } from './stand-in.ts';
import { Shape, type Paint, type Point } from './shape.ts';

const HAIR_STYLES = ['bun', 'short', 'long'] as const;
/** The last one is for hard times: arms wrapped around a coat. */
const POSES = ['watering', 'cup', 'book', 'working', 'talking', 'cold'] as const;
export type Pose = (typeof POSES)[number];

const SKINS: readonly Rgb[] = [
  [0.44, 0.25, 0.16],
  [0.6, 0.38, 0.26],
  [0.2, 0.1, 0.06],
  [0.33, 0.18, 0.105],
];
const HAIRS: readonly Rgb[] = [
  [0.022, 0.016, 0.014],
  [0.07, 0.035, 0.02],
  [0.16, 0.075, 0.03],
  [0.03, 0.02, 0.016],
];
/** Deep colors. Rooms are pale, and nobody could tell a pale sweater from the wall behind it. */
const TOPS: readonly Rgb[] = [
  [0.3, 0.13, 0.025],
  [0.045, 0.1, 0.17],
  [0.33, 0.05, 0.022],
  [0.05, 0.11, 0.065],
  [0.17, 0.19, 0.21],
  [0.15, 0.045, 0.085],
];
const COATS: readonly Rgb[] = [
  [0.11, 0.12, 0.1],
  [0.2, 0.12, 0.06],
  [0.07, 0.09, 0.13],
];

/** What can be told about a person from across the street. */
export interface Appearance {
  /** Any whole number. The same person always gets the same one. */
  key: number;
  female: boolean;
  ageYears: number;
}

const SIZES = [
  POSES.length,
  HAIR_STYLES.length,
  TOPS.length,
  SKINS.length,
  HAIRS.length + 1,
  2,
] as const;
export const PERSON_VARIANTS = SIZES.reduce((product, size) => product * size, 1);

/** The version of the figure that fits a person, and how tall they stand. */
export function figureOf(
  person: Appearance,
  pose: Pose,
  seated: boolean,
): { variant: number; scale: number } {
  const { key, female, ageYears } = person;
  const style = female ? (key % 3 === 1 ? 2 : key % 7 === 3 ? 1 : 0) : 1;
  const hair = ageYears > 57 ? HAIRS.length : (key * 5 + (key >> 3)) % HAIRS.length;
  const choices = [
    POSES.indexOf(pose),
    style,
    (key * 7 + (key >> 2)) % TOPS.length,
    (key * 3 + (key >> 4)) % SKINS.length,
    hair,
    seated ? 1 : 0,
  ];
  let variant = 0;
  for (let i = SIZES.length - 1; i >= 0; i -= 1) variant = variant * SIZES[i]! + choices[i]!;
  const grown = Math.min(1, Math.max(0, (ageYears - 1) / 15));
  const height = 0.5 + 0.5 * Math.pow(grown, 0.8);
  return { variant, scale: height * (female ? 0.97 : 1.03) };
}

/** How far someone of full height sinks when they sit down, in meters. */
const SEAT_DROP = 0.4;

export function person(variant: number): StandIn {
  let rest = variant;
  const [poseAt, hairAt, topAt, skinAt, hairColor, seat] = SIZES.map((size) => {
    const choice = rest % size;
    rest = Math.floor(rest / size);
    return choice;
  }) as [number, number, number, number, number, number];
  const pose = POSES[poseAt]!;
  const hair = HAIR_STYLES[hairAt]!;
  const skin = SKINS[skinAt]!;
  const coat = pose === 'cold';
  const top = coat ? COATS[topAt % COATS.length]! : TOPS[topAt]!;
  const drop = seat === 1 ? SEAT_DROP : 0;
  const shape = new Shape();
  const base = { finish: FINISH.room, slot: 0, gloss: 0.05 } as const;
  // Limbs are written for a figure that faces +x and turned to +z here.
  const place = ([x, y, z]: Point): Point => [-z, y - drop, x];
  const bar = (a: Point, b: Point, r: number, end = r): void => {
    shape.bar(place(a), place(b), r, 10, end);
  };
  const ball = (at: Point, [x, y, z]: Point, segments: number): void => {
    shape.ball(place(at), [z, y, x], segments);
  };
  const use = (color: Rgb, more: Partial<Paint> = {}): void => {
    shape.use({ ...base, color, ...more });
  };

  if (seat === 1) {
    use([0.055, 0.065, 0.1]);
    for (const side of [0.1, -0.1]) {
      bar([0, 0.88, side], [0.42, 0.88, side], 0.085, 0.066);
      bar([0.42, 0.88, side], [0.4, 0.46, side], 0.06, 0.05);
      use([0.05, 0.045, 0.04]);
      bar([0.36, 0.44, side], [0.56, 0.44, side], 0.045, 0.038);
      use([0.055, 0.065, 0.1]);
    }
  } else {
    use([0.055, 0.065, 0.1]);
    bar([0.02, 0.08, 0.09], [0, 0.86, 0.1], 0.062, 0.088);
    bar([-0.02, 0.08, -0.09], [0, 0.86, -0.1], 0.062, 0.088);
    use([0.05, 0.045, 0.04]);
    bar([-0.06, 0.045, 0.09], [0.16, 0.045, 0.09], 0.048, 0.04);
    bar([-0.09, 0.045, -0.09], [0.13, 0.045, -0.09], 0.048, 0.04);
  }
  const thick = coat ? 1.2 : 1;
  /** Skin over a stack of ovals: height, half its depth, half its width, how far it leans ahead. */
  const hull = (rows: readonly (readonly [number, number, number, number])[]): void => {
    const around = 18;
    const rings = rows.map(([y, deep, wide, ahead], row) => {
      const [low, high] = [rows[Math.max(row - 1, 0)]!, rows[Math.min(row + 1, rows.length - 1)]!];
      const lean = -(high[2] - low[2]) / Math.max(high[0] - low[0], 1e-3);
      return Array.from({ length: around + 1 }, (_, i) => {
        const angle = (i / around) * 2 * Math.PI;
        const [s, c] = [Math.sin(angle), Math.cos(angle)];
        const n = [s / wide, c / deep] as const;
        const size = Math.hypot(...n);
        const flat = Math.hypot(1, lean);
        return shape.vertex(
          [s * wide, y - drop, c * deep + ahead],
          [n[0] / size / flat, lean / flat, n[1] / size / flat],
        );
      });
    });
    for (let row = 0; row + 1 < rings.length; row += 1)
      for (let i = 0; i < around; i += 1) {
        const [a, b] = [rings[row]![i]!, rings[row]![i + 1]!];
        const [c, d] = [rings[row + 1]![i]!, rings[row + 1]![i + 1]!];
        shape.triangle(a, b, d).triangle(a, d, c);
      }
  };
  use([0.055, 0.065, 0.1]);
  hull([
    [0.8, 0.09, 0.15, 0],
    [0.87, 0.115, 0.172, 0],
    [0.95, 0.11, 0.165, 0],
  ]);
  use(top);
  hull(
    [
      [coat ? 0.68 : 0.915, 0.121, 0.176, 0],
      [coat ? 0.7 : 0.93, 0.13, 0.186, 0],
      [0.98, 0.122, 0.176, 0.004],
      [1.08, 0.112, 0.162, 0.008],
      [1.2, 0.122, 0.178, 0.012],
      [1.31, 0.116, 0.198, 0.006],
      [1.37, 0.094, 0.186, 0],
      [1.41, 0.072, 0.125, 0],
      [1.44, 0.058, 0.068, 0.004],
    ].map(([y, deep, wide, ahead]) => [y!, deep! * thick, wide! * thick, ahead!] as const),
  );
  for (const side of [1, -1]) ball([0, 1.335, 0.18 * side], [0.062 * thick, 0.06, 0.058], 12);
  // A scarf up to the chin.
  if (coat) {
    use(TOPS[topAt]!);
    ball([0.01, 1.45, 0], [0.1, 0.06, 0.1], 12);
  }
  const arms: Record<Pose, readonly [Point, Point][]> = {
    watering: [
      [[0.2, 1.1, 0.2], [0.44, 1.14, 0.1]],
      [[0.16, 1.12, -0.2], [0.36, 1.24, -0.12]],
    ],
    cup: [
      [[0.12, 1.08, 0.24], [0.27, 1.28, 0.1]],
      [[-0.02, 1.07, -0.26], [0.04, 0.84, -0.23]],
    ],
    book: [
      [[0.1, 1.07, 0.24], [0.31, 1.17, 0.1]],
      [[0.1, 1.07, -0.24], [0.31, 1.17, -0.1]],
    ],
    working: [
      [[0.12, 1.08, 0.23], [0.4, 1.04, 0.13]],
      [[0.14, 1.09, -0.23], [0.42, 1.1, -0.1]],
    ],
    talking: [
      [[0.08, 1.08, 0.25], [0.34, 1.21, 0.24]],
      [[-0.02, 1.07, -0.24], [0.16, 0.95, -0.12]],
    ],
    cold: [
      [[0.12, 1.1, 0.26], [0.19, 1.16, -0.09]],
      [[0.13, 1.06, -0.26], [0.2, 1.08, 0.1]],
    ],
  };
  arms[pose].forEach(([elbow, hand], i) => {
    const side = i === 0 ? 1 : -1;
    use(top);
    bar([0, 1.34, 0.18 * side], elbow, 0.055 * thick, 0.045 * thick);
    bar(elbow, hand, 0.043 * thick, 0.034 * thick);
    use(skin);
    ball(hand, [0.04, 0.04, 0.04], 10);
  });
  use(skin);
  bar([0.005, 1.4, 0], [0.02, 1.5, 0], 0.048, 0.045);
  ball([0.025, 1.59, 0], [0.09, 0.115, 0.078], 18);
  ball([0.114, 1.572, 0], [0.018, 0.024, 0.013], 8);
  for (const side of [1, -1]) ball([0.012, 1.58, 0.078 * side], [0.018, 0.028, 0.01], 8);
  // From a few steps away, a face is two eyes under brows and a mouth.
  const shade = (by: number): Rgb => [skin[0] * by, skin[1] * by, skin[2] * by];
  use(shade(0.45));
  ball([0.103, 1.533, 0], [0.009, 0.005, 0.022], 8);
  use([0.012, 0.01, 0.01]);
  for (const side of [1, -1]) ball([0.1, 1.602, 0.031 * side], [0.01, 0.008, 0.012], 8);
  const own = HAIRS[hairColor] ?? [0.36, 0.36, 0.37];
  use(own);
  for (const side of [1, -1]) ball([0.1, 1.626, 0.033 * side], [0.01, 0.005, 0.02], 8);
  ball([-0.016, 1.632, 0], [0.098, 0.1, 0.09], 18);
  ball([0.03, 1.672, 0], [0.074, 0.05, 0.078], 14);
  if (hair === 'bun') ball([-0.075, 1.72, 0], [0.05, 0.048, 0.05], 12);
  if (hair === 'long') ball([-0.055, 1.5, 0], [0.065, 0.17, 0.09], 14);

  if (pose === 'watering') {
    use([0.33, 0.12, 0.06], { gloss: 0.5 });
    shape.lathe(
      [
        [0.001, 0],
        [0.088, 0],
        [0.095, 0.02],
        [0.075, 0.17],
        [0.06, 0.18],
      ],
      14,
      place([0.55, 1.03, 0.06]),
    );
    bar([0.62, 1.07, 0.05], [0.83, 1.17, 0.02], 0.018, 0.012);
    bar([0.47, 1.18, 0.07], [0.55, 1.23, 0.06], 0.012);
  } else if (pose === 'cup') {
    use([0.6, 0.56, 0.48], { gloss: 0.4 });
    bar([0.3, 1.25, 0.08], [0.3, 1.34, 0.08], 0.037, 0.042);
  } else if (pose === 'book') {
    use([0.36, 0.1, 0.06]);
    shape.at(0, 1.18 - drop, 0.37, 0).box([0, 0, 0], [0.3, 0.02, 0.2], 0.005);
    use([0.7, 0.67, 0.58]);
    shape.box([0, 0.022, 0], [0.27, 0.02, 0.18], 0.005);
    shape.at(0, 0, 0);
  }
  return {
    mesh: shape.build(),
    width: 0.5,
    depth: 0.4,
    height: 1.75,
    windows: [],
    hosted: true,
  };
}
