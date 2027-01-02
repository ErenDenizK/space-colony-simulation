/** The suit itself: trunk, sleeves, and trousers in one skin, and the thick layers over its ends. */

import { Color, Vector3 } from 'three';
import { boneIndex, type Frames, type Side, SIDES, signOf, SIZE } from '../person/rig';
import { blendMin, curve, type Field, inFrame } from '../person/sculpt';
import type { WeightsAt } from '../person/skin-bin';
import { smoothstep } from '../../kit/shapes';
import { carriedBy, spanOf } from './forms';
import {
  addCloth,
  around,
  at,
  between,
  type Cut,
  cutBy,
  drape,
  type Fold,
  grown,
  type Put,
  sleeve,
  TONE,
} from './weight-cloth';

const CLOTH = new Color(0.8, 0.68, 0.54);
const DUSTY = new Color(0.86, 0.6, 0.4);
/** Years of dust have taken the brightness out of every dye, most of all near the ground. */
const faded = (p: Vector3): Color => CLOTH.clone().lerp(DUSTY, smoothstep(0.75, 0.3, p.y));
const FRONT = Math.PI / 2;

export interface Suit {
  /** The whole suit, trunk alone, and a single limb as forms in figure space. */
  all: Field;
  trunk: Field;
  arm: Record<Side, Field>;
  leg: Record<Side, Field>;
  carried: WeightsAt;
  /** Hard parts on top. Cloth inside of them is left out, so that it cannot come through. */
  under: Field[];
}

const WIDE = curve([
  [-0.24, 0.19],
  [-0.16, 0.187],
  [-0.06, 0.158],
  [-0.03, 0.156],
  [0.03, 0.176],
  [0.1, 0.176],
  [0.25, 0.178],
  [0.34, 0.165],
  [0.4, 0.13],
]);
const DEEP = curve([
  [-0.24, 0.152],
  [-0.16, 0.148],
  [-0.06, 0.122],
  [-0.03, 0.12],
  [0.03, 0.142],
  [0.1, 0.138],
  [0.25, 0.135],
  [0.34, 0.125],
  [0.4, 0.11],
]);

/** A smock that is gathered by the belt, blouses over it, and stands off the hips below. */
function trunkForm(rest: Frames, { slack, child, old }: Cut): Field {
  const size = child ? 0.95 : 1;
  const lift = drape(
    [
      { at: -0.245, height: 0.008, tilt: 0.05, toward: 0.4, wide: 0.02 },
      { at: -0.17, height: 0.016, tilt: -0.06, toward: 1.1, wide: 0.024 },
      { at: -0.1, height: 0.022, tilt: 0.05, toward: 2.4, wide: 0.024 },
      { at: -0.045, height: 0.022, tilt: -0.03, toward: 1.0, wide: 0.02 },
      { at: 0.1, height: 0.009, tilt: 0.02, toward: 2.0, wide: 0.02 },
      { at: 0.165, height: 0.01, tilt: 0.025, toward: 0.7, wide: 0.024 },
    ].map((fold) => ({ ...fold, height: fold.height * slack })),
  );
  return inFrame(rest.chest, (x, y, z) => {
    const h = Math.min(0.37, Math.max(-0.2, y));
    const [a, b] = [WIDE(h) * size, DEEP(h) * size];
    const zc = z + (old ? 0.022 * smoothstep(0.05, 0.3, h) : 0);
    const k = Math.sqrt(Math.sqrt((x / a) ** 4 + (zc / b) ** 4 + 1.5 * ((x * zc) / (a * b)) ** 2));
    const side = (k - 1) * Math.min(a, b) * 1.1;
    const angle = Math.atan2(zc, x);
    // The smock hangs in a few pipes below the belt.
    const pipes = 0.007 * slack * smoothstep(-0.08, -0.17, h) * Math.sin(angle * 7 + 0.8);
    const cloth = Math.abs(side) > 0.05 ? side : side - lift(-h, angle) - pipes;
    const beyond = y - h;
    return beyond === 0
      ? cloth
      : Math.hypot(Math.max(0, cloth + 0.02), beyond) - 0.02 + Math.min(0, cloth + 0.02);
  });
}

const mirrored = (folds: readonly Fold[], sign: number, slack: number): Fold[] =>
  folds.map((fold) => ({
    ...fold,
    height: fold.height * slack,
    // No two limbs fold the same way.
    at: fold.at + (sign < 0 ? 0.011 : 0),
    toward: sign > 0 ? fold.toward : Math.PI - fold.toward,
  }));

/** Sleeves. In the space of an arm, +z is behind. */
function armForm(rest: Frames, side: Side, { slack, child }: Cut): Field {
  const sign = signOf(side);
  const size = child ? 0.9 : 1;
  const upper = curve([
    [0, 0.078 * size],
    [0.1, 0.068 * size],
    [0.2, 0.066 * size],
    [0.275, 0.064 * size],
  ]);
  const lower = curve([
    [0, 0.064 * size],
    [0.08, 0.067 * size],
    [0.15, 0.056 * size],
    [0.24, 0.044 * size],
  ]);
  const folds = (list: Fold[]): Fold[] => mirrored(list, sign, slack);
  const over = sleeve(
    rest[`arm${side}`],
    [0, SIZE.upperArm],
    upper,
    folds([
      { at: 0.14, height: 0.014, tilt: 0.05, toward: 0.2, wide: 0.024 },
      { at: 0.2, height: 0.022, tilt: -0.035, toward: -1.5, wide: 0.021 },
      { at: 0.255, height: 0.02, tilt: -0.02, toward: -1.9, wide: 0.017 },
    ]),
  );
  const fore = sleeve(
    rest[`fore${side}`],
    [0, SIZE.foreArm],
    lower,
    folds([
      { at: 0.04, height: 0.02, tilt: 0.03, toward: -1.4, wide: 0.019 },
      { at: 0.1, height: 0.02, tilt: 0.035, toward: -2.6, wide: 0.022 },
    ]),
  );
  return (x, y, z) => blendMin(over(x, y, z), fore(x, y, z), 0.022);
}

/** Trousers. They pile up above the knee, behind it, and on the gaiter. */
function legForm(rest: Frames, side: Side, { slack, child }: Cut): Field {
  const sign = signOf(side);
  const size = child ? 0.9 : 1;
  const thigh = curve([
    [0, 0.104 * size],
    [0.14, 0.1 * size],
    [0.28, 0.092 * size],
    [0.415, 0.082 * size],
  ]);
  const shin = curve([
    [0, 0.079 * size],
    [0.1, 0.083 * size],
    [0.19, 0.086 * size],
    [0.25, 0.066 * size],
    [0.4, 0.06 * size],
  ]);
  const folds = (list: Fold[]): Fold[] => mirrored(list, sign, slack);
  const over = sleeve(
    rest[`thigh${side}`],
    [0, SIZE.thigh],
    thigh,
    folds([
      { at: 0.13, height: 0.014, tilt: 0.075, toward: 2.6, wide: 0.026 },
      { at: 0.225, height: 0.022, tilt: -0.06, toward: 0.7, wide: 0.025 },
      { at: 0.3, height: 0.028, tilt: 0.045, toward: 2.3, wide: 0.024 },
      { at: 0.352, height: 0.024, tilt: -0.03, toward: 0.4, wide: 0.02 },
      { at: 0.4, height: 0.018, tilt: -0.03, toward: -1.5, wide: 0.018 },
    ]),
    [sign * 0.008, 0],
  );
  const under = sleeve(
    rest[`shin${side}`],
    [0, SIZE.shin - 0.05],
    shin,
    folds([
      { at: 0.045, height: 0.022, tilt: 0.03, toward: -1.7, wide: 0.02 },
      { at: 0.11, height: 0.026, tilt: 0.045, toward: -2.5, wide: 0.024 },
      { at: 0.16, height: 0.026, tilt: -0.04, toward: 0.9, wide: 0.022 },
      { at: 0.205, height: 0.024, tilt: 0.02, toward: 2.6, wide: 0.02 },
    ]),
    [sign * 0.008, -0.004],
  );
  return (x, y, z) => blendMin(over(x, y, z), under(x, y, z), 0.025);
}

const LIMBS = ['armL', 'foreL', 'armR', 'foreR'] as const;
const LEGS = ['thighL', 'shinL', 'thighR', 'shinR'] as const;

export function createSuit(rest: Frames, cut: Cut): Suit {
  const trunk = trunkForm(rest, cut);
  const arm = { L: armForm(rest, 'L', cut), R: armForm(rest, 'R', cut) };
  const leg = { L: legForm(rest, 'L', cut), R: legForm(rest, 'R', cut) };
  return {
    trunk,
    arm,
    leg,
    under: [],
    all: (x, y, z) => {
      const legs = Math.min(leg.L(x, y, z), leg.R(x, y, z));
      const arms = Math.min(arm.L(x, y, z), arm.R(x, y, z));
      return blendMin(blendMin(trunk(x, y, z), legs, 0.012), arms, 0.018);
    },
    carried: carriedBy(rest, ['pelvis', 'chest', ...LIMBS, ...LEGS], 0.07, {
      ...{ pelvis: 0.14, chest: 0.14, armL: 0.066, armR: 0.066, foreL: 0.066, foreR: 0.066 },
      ...{ thighL: 0.085, thighR: 0.085, shinL: 0.085, shinR: 0.085 },
    }),
  };
}

/** The dyed cloth. What lies under gaiters and gauntlets is left out. */
export function addSuit(put: Put, suit: Suit, cut: Cut): void {
  const { rest } = put;
  const into = SIDES.map((side) => ({
    fore: rest[`fore${side}`].clone().invert(),
    shin: rest[`shin${side}`].clone().invert(),
    sign: signOf(side),
  }));
  const q = new Vector3();
  const isCovered = (p: Vector3): boolean =>
    into.some(
      ({ fore, shin, sign }) =>
        p.x * sign > 0 &&
        ((p.y < 0.4 && q.copy(p).applyMatrix4(shin).y < -0.235) ||
          (p.y > 0.65 && Math.abs(p.x) > 0.24 && q.copy(p).applyMatrix4(fore).y < -0.165)),
    );
  const [top] = spanOf(rest, 'head');
  addCloth(
    put,
    'cloth',
    suit.all,
    [at(-0.46, 0.1, -0.24), at(0.46, top.y - 0.03, 0.24)],
    {
      ...{ cell: 0.0115, triangles: cut.child ? 2450 : cut.old ? 2900 : 2950, color: faded },
      ...{ deep: 0.72, pale: 0.62, size: 0.024 },
      keep: (p) => !isCovered(p) && suit.under.every((form) => form(p.x, p.y, p.z) > -0.012),
    },
    suit.carried,
  );
}

/** Pads on the knees, which everybody here kneels on, in undyed canvas. */
export function addKnees(put: Put, suit: Suit, cut: Cut): void {
  const { rest } = put;
  for (const side of SIDES) {
    const middle = at(signOf(side) * 0.008, 0.005, 0.075).applyMatrix4(rest[`shin${side}`]);
    const shape: Field = inFrame(rest[`shin${side}`], (x, y, z) =>
      Math.max(
        Math.hypot(Math.max(0, Math.abs(x) - 0.03), Math.max(0, Math.abs(y - 0.005) - 0.04)) -
          0.032,
        0.02 - z,
      ),
    );
    const form = cutBy(grown(suit.leg[side], 0.013), shape, 0.014);
    addCloth(
      put,
      cut.child ? 'own' : 'canvas',
      form,
      around([middle], 0.12),
      {
        ...{ cell: 0.0115, triangles: cut.child ? 120 : 180, deep: 0.5, pale: 0.35, size: 0.02 },
        // An open shell: a solid pad would show its back in a deep bend.
        keep: (p) => suit.leg[side](p.x, p.y, p.z) > -0.006,
        color: cut.child ? CLOTH : TONE.canvas.clone().lerp(TONE.dust, 0.35),
      },
      suit.carried,
    );
  }
}

/** Gaiters: a second layer from the calf over the boot, which keeps dust out. */
export function addGaiters(put: Put, { slack, child }: Cut): void {
  const { rest } = put;
  for (const side of SIDES) {
    const sign = signOf(side);
    const frame = rest[`shin${side}`];
    const size = child ? 0.9 : 1;
    const form = between(
      sleeve(
        frame,
        [0.1, 0.44],
        curve([
          [0.2, 0.082 * size],
          [0.225, 0.09 * size],
          [0.3, 0.086 * size],
          [0.36, 0.104 * size],
          [0.42, 0.118 * size],
        ]),
        mirrored(
          [
            { at: 0.262, height: 0.014, tilt: 0.035, toward: 1.9, wide: 0.018 },
            { at: 0.318, height: 0.02, tilt: -0.03, toward: FRONT, wide: 0.019 },
            { at: 0.358, height: 0.014, tilt: -0.012, toward: 0.5, wide: 0.018 },
          ],
          sign,
          slack,
        ),
        [sign * 0.008, 0.002],
      ),
      frame,
      -0.205,
      -0.398,
      0.022,
    );
    const ends = [at(0, -0.2, 0), at(0, -0.4, 0)].map((p) => p.applyMatrix4(frame));
    const toShin = frame.clone().invert();
    const q = new Vector3();
    addCloth(
      put,
      'canvas',
      form,
      around(ends, 0.125),
      {
        ...{ cell: 0.0115, triangles: child ? 300 : 480, color: TONE.canvas, dusty: 0.42 },
        ...{ deep: 0.6, pale: 0.3, size: 0.02 },
      },
      (p) => {
        const low = 0.45 * smoothstep(-0.32, -0.4, q.copy(p).applyMatrix4(toShin).y);
        return [
          [boneIndex(`shin${side}`), 1 - low],
          [boneIndex(`foot${side}`), low],
        ];
      },
    );
  }
}
