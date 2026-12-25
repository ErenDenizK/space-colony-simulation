import { type Color, type Vector3 } from 'three';
import { sandbag } from '../../../../buildings/hall-parts/ground';
import { TrimmingBin } from '../../../../buildings/hall-parts/trim';
import type { Footing } from '../../contract';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import { circleLoop, contactShade } from '../../kit/soft-parts';
import {
  around,
  type Cloth,
  type Course,
  onCourse,
  outward,
  type Solid,
  type TankSize,
  v,
} from './form';

/** Cloth that is laid double where sand flies and where ropes pull. */
export const doubled = (color: Color): Color => color.clone().lerp(PALETTE.canvasSoil, 0.62);

export interface CoatOptions {
  /** The cloth of the tank, and the color that says what water is inside. */
  color: Color;
  sign: Color;
  /** Windows and crates that stand in the coat. */
  against?: readonly Solid[];
  /** Angles, as shares of a turn from behind, where bags lie at the foot. */
  bags: readonly number[];
  /** A bay that got new cloth, by its number from behind. */
  mended: number;
  /** Straps that carry a board. The cloth beside them lies in its shade. */
  boards?: readonly number[];
}

/**
 * From the ground up: a doubled skirt, the coat, and the shoulder up to the neck. The band that
 * tells what water is inside is a course of its own, or on a small tank the foot of the shoulder.
 */
function coursesOf({ radius: r, throat }: TankSize, hasBand: boolean): Course[] {
  const h = throat.y;
  const out = 0.05 * r + 0.1;
  const dome = [
    [r * 0.985 + 0.06, h * 0.74],
    [r * 0.86, h * 0.832],
    [r * 0.6, h * 0.912],
    [r * 0.34, h * 0.978],
    [throat.radius, h],
  ] as const;
  const skirt: Course = {
    line: [
      [r + out * 0.8, -0.02],
      [r + 0.07, h * 0.215],
    ],
    swell: 0.05,
    rows: [
      [0, 'double'],
      [0.5, 'double'],
      [1, 'double'],
    ],
    held: [0],
  };
  // Tape quilts the coat once, halfway up.
  const wall: Course = {
    line: [
      [r + out, h * 0.198],
      [r + out * 0.62, h * 0.36],
      [r + 0.07, h * 0.52],
    ],
    swell: 0.16,
    cushions: 2,
    rows: [
      [0, 'plain'],
      [0.12, 'plain'],
      [0.3, 'plain'],
      [0.465, 'plain'],
      [0.47, 'tape'],
      [0.53, 'tape'],
      [0.535, 'plain'],
      [0.7, 'plain'],
      [0.88, 'plain'],
      [1, 'plain'],
    ],
    held: [0],
  };
  if (!hasBand) {
    const foot = 1 / 6;
    return [
      skirt,
      wall,
      {
        line: [[r + out, h * 0.503], [r + 0.1, h * 0.655], ...dome],
        swell: 0.14,
        waves: 0.15,
        rows: [
          [0, 'tape'],
          [0.018, 'tape'],
          [0.02, 'sign'],
          [foot - 0.012, 'sign'],
          [foot - 0.01, 'tape'],
          [foot + 0.008, 'tape'],
          [foot + 0.01, 'plain'],
          [0.36, 'plain'],
          [0.52, 'plain'],
          [0.68, 'plain'],
          [0.83, 'plain'],
          [0.835, 'double'],
          [1, 'double'],
        ],
        held: [0, foot, 2 * foot, 3 * foot, 4 * foot, 5 * foot],
      },
    ];
  }
  return [
    skirt,
    wall,
    {
      line: [
        [r + out, h * 0.503],
        [r + 0.07, h * 0.665],
      ],
      swell: 0.1,
      waves: 0.17,
      rows: [
        [0, 'tape'],
        [0.09, 'tape'],
        [0.1, 'sign'],
        [0.5, 'sign'],
        [1, 'sign'],
      ],
      held: [],
    },
    {
      line: [[r + out, h * 0.648], ...dome],
      swell: 0.17,
      rows: [
        [0, 'tape'],
        [0.036, 'tape'],
        [0.04, 'plain'],
        [0.2, 'plain'],
        [0.4, 'plain'],
        [0.6, 'plain'],
        [0.79, 'plain'],
        [0.8, 'double'],
        [1, 'double'],
      ],
      held: [0, 0.2, 0.4, 0.6, 0.8],
    },
  ];
}

/** Where the corners of a course lie around the tank. */
function ringOf(
  course: Course,
  straps: number,
  at: (bay: number, f: number, s: number) => Vector3,
  { against = [], boards = [] }: CoatOptions,
): readonly { bay: number; f: number }[] {
  return Array.from({ length: straps }, (_, bay) => {
    // Beside a window the cloth bends to its frame, and that takes more corners.
    const bends = [0, 0.25, 0.5, 0.75, 1].some((f) =>
      against.some((solid) => solid(at(bay, f, 0.5)) < 0.45),
    );
    const plain = [0, 0.07, 0.3, 0.7, 0.93];
    // The hem of a wave needs corners, and so does the soft shade beside a board.
    if (course.waves) plain.push(0.13, 0.19, 0.25, 0.37, 0.5, 0.63, 0.75, 0.81, 0.87);
    else if (straps > 8) plain.push(0.5);
    if (boards.includes(bay)) plain.push(0.15);
    else if (boards.includes(bay + 1)) plain.push(0.85);
    const fs = bends
      ? [0, 0.04, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.96]
      : plain.sort((a, b) => a - b);
    return fs.map((f) => ({ bay, f }));
  }).flat();
}

/** A tank in a coat of courses that overlap like the scales of a roof. */
export function addTank(
  parts: PartBin,
  footing: Footing,
  size: TankSize,
  options: CoatOptions,
  random: () => number,
): void {
  const { x, z, radius, straps } = size;
  const { color, sign, against = [], bags, mended } = options;
  const outside = against.length > 0 ? new TrimmingBin(parts, against) : parts;
  const courses = coursesOf(size, straps > 8);
  const paints: Readonly<Record<Cloth, Color>> = {
    plain: color,
    double: doubled(color),
    sign,
    tape: shade(PALETTE.webbing, 0.85),
  };
  const fresh = color.clone().lerp(PALETTE.shellInside, 0.75);
  courses.forEach((course, level) => {
    const { rows } = course;
    const at = (bay: number, f: number, s: number): Vector3 =>
      onCourse(size, course, bay, f, s, against);
    const sheet = ringOf(course, straps, at, options);
    // The skirt is made of one piece for each bay. Nobody sees its seams behind the straps.
    if (level === 0) {
      for (let bay = 0; bay < straps; bay += 1) {
        const fs = [...sheet.filter((spot) => spot.bay === bay).map(({ f }) => f), 1];
        outside.add(
          'canvas',
          gridSurface(rows.map(([s]) => fs.map((f) => at(bay, f, s)))),
          paints.double,
        );
      }
      return;
    }
    outside.add(
      'canvas',
      gridSurface(
        rows.map(([s]) => sheet.map(({ bay, f }) => at(bay, f, s))),
        { closed: true },
      ),
      (_p, _n, index) => {
        const cloth = rows[Math.floor(index / sheet.length)]![1];
        const { bay, f } = sheet[index % sheet.length]!;
        const isNew = level === 1 && cloth === 'plain' && bay === mended && f > 0;
        return isNew ? fresh : paints[cloth];
      },
    );
  });

  // Straps run from the collar to the ground and hold every course at its hem.
  for (let i = 0; i < straps; i += 1) {
    const t = i / straps;
    const side = outward(t + 0.25).multiplyScalar(0.045);
    const path = courses.flatMap((course, level) =>
      course.held.map((s) =>
        onCourse(size, course, i, 0, s, against).addScaledVector(
          outward(t),
          level > 1 ? 0.03 : 0.02,
        ),
      ),
    );
    path.forEach((point, k) => k > (straps > 8 ? 2 : 3) && point.setY(point.y + 0.04));
    // Lengths with seams between them, each as long as a hem or two. Short ones cost less from afar.
    for (const piece of [path.slice(0, 3), path.slice(2, 5), path.slice(4)])
      outside.add(
        'canvas',
        gridSurface(piece.map((point) => [point.clone().sub(side), point.clone().add(side)])),
        shade(PALETTE.webbing, 0.86),
      );
    const hand = path[0]!.clone().lerp(path[1]!, 0.86).addScaledVector(outward(t), 0.02);
    const turn: [number, number, number] = [0, t * Math.PI * 2, 0];
    outside.add('fittings', softBox([0.13, 0.17, 0.035], hand.toArray(), 0, turn), PALETTE.steel);
    hand.addScaledVector(outward(t), 0.03);
    outside.add('hard', softBox([0.09, 0.1, 0.035], hand.toArray(), 0, turn), PALETTE.accent);
  }
  addNeck(parts, size, doubled(color));

  // Soil has settled against the large tank. The small one is newer.
  if (footing !== 'deck' && straps > 8) addDrifts(parts, size);
  contactShade(parts, circleLoop(v(x, 0, z), radius + 0.15, 40), {
    reachMeters: 0.6,
    strength: 0.75,
    detail: 0.4,
    steps: 3,
  });
  for (const share of bags)
    sandbag(parts, footing, {
      at: around(size, share, radius + 0.52, 0),
      out: outward(share),
      length: 1.1 + 0.2 * random(),
      height: 0.42,
      depth: 0.62,
      seed: random() * 9,
      color: shade(doubled(PALETTE.ballast), 0.88),
    });
}

/** Soil that the wind has laid against the foot of a tank, in drifts that end in each other. */
function addDrifts(parts: PartBin, size: TankSize): void {
  const drifts = 9;
  const profile = [
    [0.02, 0.11],
    [0.32, 0.07],
    [0.95, -0.03],
  ] as const;
  const fs = [0, 0.35, 0.7, 1];
  for (let i = 0; i < drifts; i += 1) {
    const big = 0.8 + 0.4 * Math.sin(i * 2.3);
    const rows = profile.map(([out, up]) =>
      fs.map((f) => {
        const full = 0.45 + big * Math.sin(Math.PI * f) * 0.75;
        return around(size, (i + f) / drifts, size.radius + 0.1 + out * full, up * full);
      }),
    );
    // From the rim down, so that the upper side is the front of the sheet.
    const soil = gridSurface(rows, { flip: true });
    const normal = soil.getAttribute('normal');
    // The rim takes the light of the plain, so that no edge shows.
    for (let k = 2 * fs.length; k < normal.count; k += 1) normal.setXYZ(k, 0, 1, 0);
    parts.add('ground', soil, PALETTE.linen);
  }
}

/** Above the rope the cloth stands open like the mouth of a sack, and the filling neck looks out. */
function addNeck(parts: PartBin, { x, z, radius, throat }: TankSize, color: Color): void {
  const { radius: r, y } = throat;
  const big = 0.75 + radius * 0.13;
  const sides = 24;
  const rows = [0, 0.45, 1].map((u) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const wide = r * (1 + (0.02 + 0.2 * u) * Math.sin(angle * 6)) + 0.4 * big * u ** 1.5;
      return v(
        x + Math.cos(angle) * wide,
        y - 0.02 + 0.42 * big * u * (1 - 0.22 * u),
        z + Math.sin(angle) * wide,
      );
    }),
  );
  parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), (_p, _n, index) =>
    shade(color, 0.86 + 0.12 * Math.sin((index % sides) * ((Math.PI * 12) / sides))),
  );
  const ring = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    return v(x + Math.cos(angle) * (r + 0.05), y, z + Math.sin(angle) * (r + 0.05));
  });
  parts.add('canvas', rope(ring, 0.055, 4, true), shade(PALETTE.rope, 0.86));
  parts.add(
    'hard',
    turned(
      [
        [r * 0.72, -0.1],
        [r * 0.72, 0.42 * big],
        [r * 0.98, 0.44 * big],
        [r * 0.98, 0.44 * big + 0.09],
        [r * 0.3, 0.44 * big + 0.17],
      ],
      [x, y, z],
      14,
    ),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rod(v(x, y + 0.44 * big, z), v(x, y + 0.44 * big + 0.3, z), 0.05, 8),
    PALETTE.steel,
  );
}

/** Somebody has to look into the tank now and then. The ladder leans on the hems. */
export function addLadder(parts: PartBin, size: TankSize, t: number): void {
  const h = size.throat.y;
  const r = size.radius + 0.62;
  // Above the last hem it bends in and lies down on the shoulder.
  const line = [
    [r, 0],
    [r, h * 0.62],
    [r - 0.14, h * 0.72],
    [size.radius * 0.94, h * 0.84],
    [size.radius * 0.62, h * 0.945],
  ] as const;
  const aside = outward(t + 0.25).multiplyScalar(0.23);
  const rail = (side: number): Vector3[] =>
    line.map(([wide, y]) => around(size, t, wide, y).addScaledVector(aside, side));
  const [left, right] = [rail(-1), rail(1)];
  for (const path of [left, right]) parts.add('hard', rope(path, 0.034, 7), PALETTE.shellDark);
  // One rung for every step, at equal distances along the bent rail.
  const lengths = left.slice(1).map((p, k) => p.distanceTo(left[k]!));
  const step = 0.3;
  let done = 0;
  lengths.forEach((length, k) => {
    for (let way = Math.ceil((done + 0.05) / step) * step; way < done + length; way += step) {
      const share = (way - done) / length;
      const on = (path: Vector3[]): Vector3 => path[k]!.clone().lerp(path[k + 1]!, share);
      parts.add('fittings', rod(on(left), on(right), 0.02, 4), PALETTE.steel);
    }
    done += length;
  });
  for (const y of [h * 0.2, h * 0.65])
    for (const side of [-1, 1])
      parts.add(
        'hard',
        rod(
          around(size, t, r, y).addScaledVector(aside, side),
          around(size, t, size.radius, y).addScaledVector(aside, side),
          0.022,
          5,
        ),
        PALETTE.fitting,
      );
}

/**
 * A float inside pulls a cord, and the cord moves a hand along this board. So one can also read
 * from behind, and from far away, how many days the water lasts.
 */
export function addBoard(parts: PartBin, size: TankSize, t: number, level: number): void {
  const turn: [number, number, number] = [0, t * Math.PI * 2, 0];
  const [low, high] = [0.75, size.throat.y * 0.74];
  const r = size.radius + 0.5;
  const box = (
    dims: [number, number, number],
    out: number,
    y: number,
    aside: number,
    color: Color,
  ): void => {
    const at = around(size, t, r + out, y).addScaledVector(outward(t + 0.25), aside);
    parts.add('hard', softBox(dims, at.toArray(), 0, turn), color);
  };
  // Two planks, with a gap where they meet.
  const plank = (high - low + 0.3) / 2;
  for (const side of [-1, 1])
    box([0.44, plank - 0.02, 0.07], 0, (low + high) / 2 + (side * plank) / 2, 0, PALETTE.shellDark);
  for (let i = 0; i <= 8; i += 1)
    box(
      [i % 4 === 0 ? 0.3 : 0.16, 0.05, 0.03],
      0.045,
      lerp(low, high, i / 8),
      i % 4 === 0 ? 0 : 0.07,
      PALETTE.linen,
    );
  const y = lerp(low, high, level);
  box([0.72, 0.15, 0.05], 0.1, y, 0, PALETTE.accent);
  for (const at of [low + 0.2, high - 0.1]) box([0.08, 0.08, 0.5], -0.27, at, 0, PALETTE.fitting);
  // The cord comes out of the shoulder, over a wheel.
  const wheel = around(size, t, r + 0.02, high + 0.24);
  const across = outward(t + 0.25).multiplyScalar(0.04);
  parts.add(
    'fittings',
    rod(wheel.clone().sub(across), wheel.clone().add(across), 0.1, 10),
    PALETTE.steel,
  );
  parts.add(
    'canvas',
    rod(
      wheel.clone().setY(high + 0.33),
      around(size, t, size.radius * 0.72, size.throat.y * 0.9),
      0.012,
      5,
    ),
    PALETTE.rope,
  );
}
