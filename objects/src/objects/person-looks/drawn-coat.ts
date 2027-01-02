/** The coat of the look `drawn`: one long line from the collar to the hem, with sleeves and a scarf. */

import { Color, Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { boneIndex, type Frames, SIDES } from '../person/rig';
import { curve } from '../person/sculpt';
import type { WeightsAt } from '../person/skin-bin';
import type { Age, Sculpt } from './figure';
import { carriedBy, spanOf } from './forms';
import {
  at,
  between,
  CREAM,
  INK,
  pieces,
  type Sheet,
  sheetOf,
  through,
  tubeAlong,
} from './drawn-sheet';

type Keys = readonly (readonly [number, number])[];

/** How a coat is cut. Heights and widths are meters of the grown figure, for all ages. */
interface Cut {
  /** Half width and half depth by height, from the hem up. */
  wide: Keys;
  deep: Keys;
  /** How far the middle lies in front of the spine, by height. */
  ahead: Keys;
  /** Height of the hem in front and behind. */
  hem: readonly [number, number];
  /** Angles at which the lower and the upper front edge lie at the hem. */
  open: readonly [number, number];
  /** Radius of a sleeve at the shoulder, above the elbow, below it, and at the cuff. */
  sleeve: readonly [number, number, number, number];
  band: number;
}

const GROWN: Cut = {
  wide: [
    [0.34, 0.29],
    [0.6, 0.246],
    [0.86, 0.186],
    [1.03, 0.138],
    [1.19, 0.16],
    [1.27, 0.155],
    [1.33, 0.115],
    [1.4, 0.07],
  ],
  deep: [
    [0.34, 0.25],
    [0.6, 0.2],
    [0.86, 0.142],
    [1.03, 0.102],
    [1.19, 0.112],
    [1.27, 0.1],
    [1.33, 0.085],
    [1.4, 0.07],
  ],
  ahead: [
    [0.34, -0.03],
    [0.86, -0.005],
    [1.1, 0.004],
    [1.3, -0.012],
  ],
  hem: [0.44, 0.35],
  open: [0.62, -0.3],
  sleeve: [0.056, 0.046, 0.046, 0.08],
  band: 0.055,
};

const CUTS: Record<Age, Cut> = {
  grown: GROWN,
  ten: {
    ...GROWN,
    wide: [
      [0.5, 0.29],
      [0.7, 0.25],
      [0.88, 0.205],
      [1.03, 0.17],
      [1.19, 0.175],
      [1.27, 0.165],
      [1.33, 0.12],
      [1.4, 0.08],
    ],
    deep: [
      [0.5, 0.25],
      [0.7, 0.21],
      [0.88, 0.165],
      [1.03, 0.13],
      [1.19, 0.125],
      [1.27, 0.112],
      [1.33, 0.09],
      [1.4, 0.08],
    ],
    hem: [0.58, 0.52],
    sleeve: [0.068, 0.058, 0.06, 0.092],
  },
  five: {
    wide: [
      [0.2, 0.4],
      [0.45, 0.365],
      [0.75, 0.3],
      [1.03, 0.225],
      [1.19, 0.19],
      [1.27, 0.16],
      [1.33, 0.12],
      [1.4, 0.09],
    ],
    deep: [
      [0.2, 0.37],
      [0.45, 0.335],
      [0.75, 0.265],
      [1.03, 0.185],
      [1.19, 0.145],
      [1.27, 0.12],
      [1.33, 0.1],
      [1.4, 0.09],
    ],
    ahead: [
      [0.2, -0.01],
      [1.3, -0.005],
    ],
    hem: [0.29, 0.25],
    open: [0.34, -0.16],
    sleeve: [0.078, 0.072, 0.078, 0.105],
    band: 0.075,
  },
  old: {
    wide: [
      [0.2, 0.31],
      [0.55, 0.27],
      [0.86, 0.222],
      [1.03, 0.196],
      [1.19, 0.185],
      [1.27, 0.165],
      [1.33, 0.12],
      [1.4, 0.075],
    ],
    deep: [
      [0.2, 0.28],
      [0.55, 0.24],
      [0.86, 0.185],
      [1.03, 0.158],
      [1.19, 0.15],
      [1.27, 0.13],
      [1.33, 0.1],
      [1.4, 0.075],
    ],
    ahead: [
      [0.2, -0.02],
      [0.86, -0.01],
      [1.15, -0.03],
      [1.3, -0.03],
      [1.4, -0.01],
    ],
    hem: [0.27, 0.22],
    open: [0.5, -0.2],
    sleeve: [0.068, 0.06, 0.062, 0.095],
    band: 0.065,
  },
};

/** Makes an oval a little squarer, which leaves room for thighs at its corners. */
const full = (side: number): number => Math.sign(side) * Math.abs(side) ** 0.84;

const TOP = 1.4;
/** Where the front edges lie at the collar. The upper one crosses the chest on its way down. */
const CLOSED = [-0.1, 0.72] as const;

/** Angles of the lower and the upper front edge, for the share of the way from collar to hem. */
function edgesOf(cut: Cut, down: number): readonly [number, number] {
  const shut = smoothstep(0.1, 1, down);
  return [lerp(CLOSED[0], cut.open[0], shut), lerp(CLOSED[1], cut.open[1], shut)];
}

/** Pelvis and chest carry the coat, and below the hips the nearer thigh takes a share of it. */
function coatCarried(cut: Cut): WeightsAt {
  const wide = curve(cut.wide);
  return ({ x, y, z }) => {
    if (y > 0.9) {
      const chest = smoothstep(0.92, 1.07, y);
      return [
        [boneIndex('chest'), chest + 1e-4],
        [boneIndex('pelvis'), 1 - chest],
      ];
    }
    // A knee pushes its front panel ahead. Behind, the cloth stays calm between both legs.
    const front = smoothstep(-0.06, 0.1, z);
    // In front, the gap between the edges parts left from right, and not the middle of the body.
    const [lower, upper] = edgesOf(cut, (TOP - y) / (TOP - cut.hem[0]));
    const aside = x - front * wide(y) * full(Math.sin((lower + upper) / 2));
    const side = smoothstep(0, lerp(0.14, 0.07, front), Math.abs(aside));
    const share = lerp(0.6, 0.95, front) * smoothstep(0.88, lerp(0.52, 0.62, front), y) * side;
    return [
      [boneIndex('pelvis'), 1 - share],
      [boneIndex(aside > 0 ? 'thighL' : 'thighR'), share + 1e-4],
    ];
  };
}

/** The sheet of a coat, `lift` meters above its cloth. `u` runs from the lower edge to the upper. */
function coatSheet(cut: Cut, lift = 0, folds = 1): Sheet {
  const [wide, deep, ahead] = [curve(cut.wide), curve(cut.deep), curve(cut.ahead)];
  return (u, v) => {
    const down = Math.pow(v, 0.95);
    const [from, upper] = edgesOf(cut, down);
    const to = Math.PI * 2 + upper;
    const angle = lerp(from, to, u);
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const y = lerp(TOP, lerp(cut.hem[1], cut.hem[0], (1 + c) / 2), down);
    // Some wide folds open toward the hem, most of them behind.
    const fold = folds * Math.cos(angle * 7 + 0.6) * (0.55 - 0.45 * c);
    const out = lift + 0.014 * smoothstep(0.72, 1, u) + 0.019 * fold * smoothstep(0.4, 1, down);
    return at((wide(y) + out) * full(s), y, (deep(y) + out) * full(c) + ahead(y));
  };
}

/** Warm and light where the sky falls on it, cool and dark toward the hem and under the arms. */
const SKYWARD = new Color(1, 0.97, 0.9);
const EARTHWARD = new Color(0.05, 0.08, 0.22);

/** Broad light on dyed cloth between two heights. */
export const washed =
  (low: number, high: number) =>
  (p: Vector3, n: Vector3): Color => {
    const up = smoothstep(low, high, p.y) * 0.82 + 0.18 * clamp01(0.5 + n.y);
    return between(EARTHWARD, SKYWARD, up);
  };

/** The coat with its lining, and one pale line that runs down the front and around the hem. */
export function addCoat({ bin, age }: Sculpt): void {
  const cut = CUTS[age];
  const sheet = coatSheet(cut);
  const carried = coatCarried(cut);
  const length = TOP - (cut.hem[0] + cut.hem[1]) / 2;
  const band = 1 - cut.band / length;
  const edge = 0.975;
  const [round, tall] = [pieces(age, 38), pieces(age, 16)];
  const wash = washed(cut.hem[1], 1.28);
  const shade = (p: Vector3, n: Vector3): Color => {
    const color = wash(p, n);
    const underArm = smoothstep(0.1, 0.17, Math.abs(p.x)) * smoothstep(0.85, 1.05, p.y);
    return color.multiplyScalar(1 - 0.35 * underArm * smoothstep(1.3, 1.18, p.y));
  };
  bin.add(
    'cloth',
    sheetOf(sheet, round, tall, { across: [0, edge], down: [0, band] }),
    shade,
    carried,
  );
  const pale = (p: Vector3): Color =>
    between(CREAM.clone().multiply(new Color(0.62, 0.64, 0.74)), CREAM, (p.y - 0.3) / 0.8);
  bin.add(
    'canvas',
    sheetOf(sheet, round, 1, { across: [0, edge], down: [band, 1] }),
    pale,
    carried,
  );
  bin.add('canvas', sheetOf(sheet, 1, tall, { across: [edge, 1] }), pale, carried);
  // Folded over at the hem and at the upper edge, so that the cloth has a thickness.
  const inner = coatSheet(cut, -0.036, 0);
  const turnedIn =
    (from: Sheet, to: Sheet, place: (t: number) => readonly [number, number]): Sheet =>
    (u, v) =>
      from(...place(u)).lerp(to(...place(u)), v);
  bin.add(
    'canvas',
    sheetOf(
      turnedIn(sheet, inner, (t) => [t, 1]),
      round,
      1,
    ),
    pale,
    carried,
  );
  bin.add(
    'canvas',
    sheetOf(
      turnedIn(sheet, inner, (t) => [1, t]),
      14,
      1,
      { turned: true },
    ),
    pale,
    carried,
  );
  bin.add(
    'own',
    sheetOf(inner, 24, 5, { down: [0.5, 1], turned: true }),
    (p) => new Color(0.5, 0.48, 0.52).multiplyScalar(lerp(0.9, 0.3, smoothstep(0.3, 0.8, p.y))),
    carried,
  );
}

/** Slim sleeves that open to a wide cuff. */
export function addSleeves({ bin, rest, age }: Sculpt): void {
  const { sleeve } = CUTS[age];
  for (const side of SIDES) {
    const sign = side === 'L' ? 1 : -1;
    const [shoulder, elbow] = spanOf(rest, `arm${side}`);
    const [, wrist] = spanOf(rest, `fore${side}`);
    const line = through([
      at(sign * 0.1, shoulder.y + 0.02, -0.01),
      shoulder.clone().add(at(sign * -0.012, -0.012, 0)),
      shoulder.clone().lerp(elbow, 0.55),
      elbow,
      elbow.clone().lerp(wrist, 0.5),
      wrist.clone().lerp(elbow, 0.02),
    ]);
    const radius = curve([
      [0, sleeve[0] * 0.82],
      [0.2, sleeve[0]],
      [0.5, sleeve[1]],
      [0.72, sleeve[2]],
      [1, sleeve[3]],
    ]);
    const tube = tubeAlong(line, (t) => [radius(t) * 0.94, radius(t) * 1.04], at(sign, 0, 0));
    const carried = carriedBy(rest, ['chest', `arm${side}`, `fore${side}`], 0.07);
    const wash = washed(0.84, 1.3);
    const shade = (p: Vector3, n: Vector3): Color =>
      wash(p, n).multiplyScalar(1 - 0.38 * clamp01(-sign * n.x));
    const cuff = 0.91;
    // A shawl hides the shoulder, and a sleeve under it would only come through.
    const first = age === 'old' ? 0.3 : 0;
    const turned = sign > 0;
    bin.add(
      'cloth',
      sheetOf(tube, pieces(age, 14), pieces(age, 12), { down: [first, cuff], turned }),
      shade,
      carried,
    );
    bin.add(
      'canvas',
      sheetOf(tube, pieces(age, 14), 1, { down: [cuff, 1], turned }),
      CREAM,
      carried,
    );
    const inside: Sheet = (u, v) =>
      tube(u, 1).lerp(wrist.clone().lerp(elbow, 0.25 * v), 0.12 + 0.7 * v);
    bin.add('canvas', sheetOf(inside, pieces(age, 14), 1, { turned }), INK, `fore${side}`);
  }
}

/** Where the scarf is carried by the ribbon that the wind moves. */
function tailCarried(rest: Frames): WeightsAt {
  const tops = ([1, 2, 3, 4] as const).map(
    (i) => new Vector3().setFromMatrixPosition(rest[`ribbon${i}`]).y,
  );
  const piece = tops[0]! - tops[1]!;
  return ({ y }) => {
    const along = (tops[0]! - y) / Math.max(0.05, piece) - 0.5;
    if (along < 0) {
      const own = smoothstep(-1.1, 0, along);
      return [
        [boneIndex('chest'), 1 - own + 1e-4],
        [boneIndex('ribbon1'), own],
      ];
    }
    const before = Math.min(Math.floor(along), 2);
    const share = clamp01(along - before);
    const first = boneIndex('ribbon1') + before;
    return [
      [first, 1 - share],
      [first + 1, share + 1e-4],
    ];
  };
}

/** A big scarf in the color of this person. Its one tail hangs down the back and takes the wind. */
export function addScarf({ bin, rest, age }: Sculpt): void {
  const isSmall = age === 'five';
  const big = isSmall ? 1.12 : age === 'ten' ? 1.06 : 1;
  const ring: Sheet = (u, v) => {
    const around = u * Math.PI * 2;
    const [s, c] = [Math.sin(around), Math.cos(around)];
    const front = smoothstep(0.1, 1, c);
    const angle = v * Math.PI * 2;
    // Wound twice: a deep fold runs around it and sinks toward the front.
    const fold = 1 - 0.17 * Math.exp(-(((angle - 1.9 - 0.45 * s) / 0.34) ** 2));
    const thick = (0.056 + 0.02 * front) * fold * big;
    const tall = (0.06 + 0.034 * front) * fold * big;
    const out = 0.094 * big + thick * Math.sin(angle);
    const y = 1.366 - 0.04 * front + 0.014 * s + tall * Math.cos(angle);
    return at(out * s * 1.1, y, out * c * 1.02 + 0.004);
  };
  const warm = (p: Vector3, n: Vector3): Color =>
    between(new Color(0.5, 0.46, 0.55), new Color(1, 1, 1), 0.72 + 0.6 * n.y + (p.y - 1.37) * 2);
  bin.add('own', sheetOf(ring, pieces(age, 26), pieces(age, 12)), warm, 'chest');

  const first = new Vector3().setFromMatrixPosition(rest.ribbon1);
  const length = isSmall ? 0.22 : 0.44;
  const x = first.x - 0.05;
  const line = through([
    at(0.07, 1.39, -0.07),
    at(0.1, 1.385, -0.14),
    at(x, 1.32, -0.185),
    at(x + 0.005, 1.32 - length * 0.5, -0.215),
    at(x + 0.01, 1.32 - length, -0.225),
  ]);
  const wide = curve([
    [0, 0.03],
    [0.4, 0.042],
    [1, 0.066],
  ]);
  const tail = tubeAlong(line, (t) => [wide(t) * big, t > 0.97 ? 0.004 : 0.011], at(1, 0, 0.35));
  bin.add('own', sheetOf(tail, 6, pieces(age, 14), { turned: true }), warm, tailCarried(rest));
}

/** The broad shawl of the old, over shoulders and a round back. Behind, it ends in a point. */
export function addShawl({ bin }: Sculpt): void {
  // From the neck over the shoulder to the lower edge.
  const wide = curve([
    [0, 0.095],
    [0.16, 0.15],
    [0.34, 0.25],
    [0.6, 0.302],
    [1, 0.335],
  ]);
  const ahead = curve([
    [0, 0.1],
    [0.3, 0.17],
    [1, 0.24],
  ]);
  const behind = curve([
    [0, 0.1],
    [0.16, 0.2],
    [0.4, 0.262],
    [1, 0.275],
  ]);
  const fall = curve([
    [0, 0],
    [0.16, 0.03],
    [0.34, 0.085],
    [1, 0.36],
  ]);
  const sheet: Sheet = (u, v) => {
    const around = u * Math.PI * 2;
    const [s, c] = [Math.sin(around), Math.cos(around)];
    const long = 0.72 + 0.6 * clamp01(c) ** 2 + 0.85 * clamp01(-c) ** 2;
    const fold = 0.011 * Math.cos(around * 9) * smoothstep(0.35, 1, v);
    const depth = c > 0 ? ahead(v) : behind(v);
    return at((wide(v) + fold) * s, 1.425 - fall(v) * long, (depth + fold) * c - 0.015);
  };
  const carried: WeightsAt = ({ x, y }) => {
    const share = 0.78 * smoothstep(0.06, 0.2, Math.abs(x)) * smoothstep(1.4, 1.24, y);
    return [
      [boneIndex('chest'), 1 - share],
      [boneIndex(x > 0 ? 'armL' : 'armR'), share + 1e-4],
    ];
  };
  const shade = (p: Vector3): Color =>
    between(new Color(0.4, 0.38, 0.48), new Color(1, 1, 0.96), (p.y - 0.95) / 0.36);
  bin.add('own', sheetOf(sheet, 36, 10, { down: [0, 0.9] }), shade, carried);
  bin.add('canvas', sheetOf(sheet, 36, 1, { down: [0.9, 1] }), CREAM, carried);
}

/** A strap from the left shoulder to the right hip, around the body. Returns where it is lowest. */
export function addStrap({ bin, age }: Sculpt, low: number, color: Color): Vector3 {
  const cut = CUTS[age];
  const [wide, deep, ahead] = [curve(cut.wide), curve(cut.deep), curve(cut.ahead)];
  const place = (angle: number, dy: number): Vector3 => {
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const y = lerp(low, 1.325, (1 + s) / 2) + dy;
    const out = 0.02;
    return at((wide(y) + out) * full(s), y, (deep(y) + out) * full(c) + ahead(y));
  };
  const band: Sheet = (u, v) => place(u * Math.PI * 2, 0.02 - 0.04 * v);
  bin.add('canvas', sheetOf(band, 30, 1), color, coatCarried(cut));
  return place(-Math.PI / 2, 0);
}
