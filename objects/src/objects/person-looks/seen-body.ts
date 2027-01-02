/** The body of the look `seen`: a tailored overall over a human shape, and the vest worn on it. */

import { CatmullRomCurve3, Color, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { rope, smoothstep, webbing } from '../../kit/shapes';
import { hoop, oval } from '../person/parts';
import { boneIndex, type Side, SIDES, signOf, SIZE } from '../person/rig';
import {
  blendMax,
  blendMin,
  capsule,
  closeness,
  curve,
  ellipsoid,
  type Field,
  inFrame,
  leave,
  slopeAt,
} from '../person/sculpt';
import type { WeightsAt } from '../person/skin-bin';
import type { Age, Sculpt } from './figure';
import { addForm, folded } from './forms';

type Keys = readonly (readonly [number, number])[];
const STRAIGHT: Keys = [
  [0, 0],
  [1, 0],
];
const WHITE = new Color(1, 1, 1);
/** Edges are double cloth, a little darker than the rest. */
const SEWN = new Color(0.8, 0.8, 0.8);
const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Where the sleeve ends at the wrist and the trousers in the boot, along forearm and shin. */
export const SLEEVE_END = 0.222;
export const LEG_END = 0.315;

/** A rounded stack of ovals along y, closed at both ends. */
function stack(wide: Keys, deep: Keys, lean: Keys, low: number, high: number): Field {
  const [width, depth, forward] = [curve(wide), curve(deep), curve(lean)];
  return (x, y, z) => {
    const level = Math.min(high, Math.max(low, y));
    const [a, b, c] = [width(level), depth(level), z - forward(level)];
    const k0 = Math.hypot(x / a, c / b);
    const k1 = Math.hypot(x / (a * a), c / (b * b));
    const side = k1 < 1e-6 ? -b : (k0 * (k0 - 1)) / k1;
    return blendMax(side, Math.max(low - y, y - high), 0.05);
  };
}

/** Folds across a limb around a place, where cloth is pushed together. */
const gathered = (down: number, middle: number, half: number, depth: number): number => {
  const away = (down - middle) / half;
  return Math.abs(away) < 1
    ? depth * (1 - away * away) * Math.sin(((down - middle) / 0.034) * Math.PI * 2)
    : 0;
};

/** A limb that hangs along -y, with a girth and a middle that change on the way. */
function limb(
  length: number,
  girth: Keys,
  folds: (down: number, z: number, x: number) => number,
  back: Keys = STRAIGHT,
): Field {
  const [radius, lean] = [curve(girth), curve(back)];
  return (x, y, z) => {
    const down = Math.min(length, Math.max(0, -y));
    return Math.hypot(x, y + down, z + lean(down)) - radius(down) - folds(down, x, z);
  };
}

export interface Body {
  trunk: Field;
  suit: Field;
  weights: WeightsAt;
}

/** The form of the overall, and how it hangs on two bones at each place. */
export function bodyOf({ rest, age }: Sculpt): Body {
  const old = age === 'old' ? 1 : 0;
  const lanky = age === 'ten' ? 0.9 : 1;
  const chest = inFrame(
    rest.chest,
    stack(
      [
        [-0.03, 0.124 + 0.018 * old],
        [0.03, 0.126 + 0.014 * old],
        [0.14, 0.148],
        [0.24, 0.166 - 0.006 * old],
        [0.3, 0.16 - 0.006 * old],
        [0.335, 0.138],
        [0.365, 0.111],
        [0.395, 0.103],
      ],
      [
        [-0.03, 0.092 + 0.022 * old],
        [0.04, 0.095 + 0.018 * old],
        [0.15, 0.108],
        [0.24, 0.114],
        [0.32, 0.105],
        [0.395, 0.103],
      ],
      [
        [-0.03, 0.006 + 0.012 * old],
        [0.18, 0.004 - 0.01 * old],
        [0.28, -0.004 - 0.02 * old],
        [0.39, 0.002],
      ],
      -0.06,
      0.398,
    ),
  );
  const hips = inFrame(
    rest.pelvis,
    stack(
      [
        [-0.06, 0.15],
        [-0.01, 0.164],
        [0.05, 0.15],
        [0.12, 0.126 + 0.016 * old],
      ],
      [
        [-0.06, 0.1],
        [0, 0.112],
        [0.12, 0.094 + 0.02 * old],
      ],
      [
        [-0.06, -0.004],
        [0.12, 0.006 + 0.01 * old],
      ],
      -0.085,
      0.15,
    ),
  );
  const seat = ([-1, 1] as const).map((s) =>
    inFrame(rest.pelvis, ellipsoid([s * 0.05, -0.045, -0.043], [0.088, 0.08, 0.07])),
  );
  const shins = {} as Record<Side, Field>;
  const thighs = {} as Record<Side, Field>;
  const arms = {} as Record<Side, Field>;
  const fores = {} as Record<Side, Field>;
  const scaled = (keys: Keys): Keys => keys.map(([t, r]) => [t, r * lanky] as const);
  for (const side of SIDES) {
    arms[side] = inFrame(
      rest[`arm${side}`],
      limb(
        SIZE.upperArm,
        scaled([
          [0, 0.046],
          [0.07, 0.0515],
          [0.2, 0.047],
          [0.275, 0.0425],
        ]),
        // An elbow points to +z, so the cloth folds on the other side.
        (down, x, z) => gathered(down - 0.3 * x, 0.235, 0.06, 0.003) * smoothstep(0.03, -0.02, z),
      ),
    );
    fores[side] = inFrame(
      rest[`fore${side}`],
      limb(
        SLEEVE_END,
        scaled([
          [0, 0.0425],
          [0.065, 0.044],
          [0.16, 0.036],
          [SLEEVE_END, 0.0315],
        ]),
        (down, x, z) =>
          gathered(down + 0.3 * x, 0.03, 0.05, 0.003) * smoothstep(0.03, -0.02, z) +
          gathered(down - 0.25 * x, 0.19, 0.05, 0.002),
      ),
    );
    thighs[side] = inFrame(
      rest[`thigh${side}`],
      limb(
        SIZE.thigh,
        scaled([
          [0, 0.084],
          [0.1, 0.085],
          [0.25, 0.075],
          [0.37, 0.063],
          [SIZE.thigh, 0.0625],
        ]),
        // Knees point to +z. Cloth is pushed together behind them, and below the hip.
        (down, x, z) =>
          gathered(down - 0.3 * x, 0.38, 0.08, 0.0035) * smoothstep(0.03, -0.03, z) +
          gathered(down + 0.5 * x, 0.07, 0.07, 0.0025) * smoothstep(0, 0.05, z),
      ),
    );
    shins[side] = inFrame(
      rest[`shin${side}`],
      limb(
        LEG_END,
        scaled([
          [0, 0.0625],
          [0.06, 0.0605],
          [0.13, 0.062],
          [0.23, 0.054],
          [0.28, 0.0465],
          [LEG_END, 0.0455],
        ]),
        (down, x, z) =>
          gathered(down + 0.3 * x, 0.03, 0.06, 0.0035) * smoothstep(0.03, -0.03, z) +
          gathered(down + 0.35 * x, 0.215, 0.06, 0.0042),
        [
          [0, 0],
          [0.13, 0.014],
          [0.26, 0.004],
          [LEG_END, 0],
        ],
      ),
    );
  }
  // From the neck to the point of the shoulder in one slope, on which the sleeve is set.
  const slopes = ([-1, 1] as const).map((s) =>
    inFrame(
      rest.chest,
      capsule([s * 0.05, 0.365, -0.012], [s * 0.186, 0.306, -0.01], 0.036, 0.045),
    ),
  );
  const trunk: Field = (x, y, z) => {
    let d = blendMin(chest(x, y, z), hips(x, y, z), 0.05);
    for (const form of slopes) d = blendMin(d, form(x, y, z), 0.045);
    for (const form of seat) d = blendMin(d, form(x, y, z), 0.03);
    return d;
  };
  const sleeve = (side: Side, x: number, y: number, z: number): number =>
    blendMin(arms[side](x, y, z), fores[side](x, y, z), 0.022);
  const leg = (side: Side, x: number, y: number, z: number): number =>
    blendMin(thighs[side](x, y, z), shins[side](x, y, z), 0.02);
  const suit: Field = (x, y, z) => {
    const legs = blendMin(leg('L', x, y, z), leg('R', x, y, z), 0.012);
    let d = blendMin(trunk(x, y, z), legs, 0.035);
    for (const side of SIDES) d = blendMin(d, sleeve(side, x, y, z), 0.055);
    return d;
  };

  const into = Object.fromEntries(
    (['pelvis', 'armL', 'armR', 'foreL', 'foreR', 'shinL', 'shinR'] as const).map((bone) => [
      bone,
      rest[bone].clone().invert(),
    ]),
  );
  const q = new Vector3();
  const downOf = (bone: string, p: Vector3): number => -q.copy(p).applyMatrix4(into[bone]!).y;
  const weights: WeightsAt = (p) => {
    const { x, y, z } = p;
    const body = trunk(x, y, z);
    const near = SIDES.map((side) => ({
      side,
      arm: sleeve(side, x, y, z),
      leg: leg(side, x, y, z),
    }));
    const arm = near[0]!.arm < near[1]!.arm ? near[0]! : near[1]!;
    const thigh = near[0]!.leg < near[1]!.leg ? near[0]! : near[1]!;
    if (arm.arm < thigh.leg && arm.arm < body + 0.035) {
      const inArm = smoothstep(-0.03, 0.03, body - arm.arm);
      const inFore = smoothstep(-0.04, 0.04, downOf(`fore${arm.side}`, p));
      if (inFore > 0 && inArm > 0.5)
        return [
          [boneIndex(`arm${arm.side}`), 1 - inFore],
          [boneIndex(`fore${arm.side}`), inFore],
        ];
      return [
        [boneIndex('chest'), 1 - inArm],
        [boneIndex(`arm${arm.side}`), inArm],
      ];
    }
    const up = -downOf('pelvis', p);
    const inChest = smoothstep(0.03, 0.17, up);
    if (inChest > 0)
      return [
        [boneIndex('pelvis'), 1 - inChest],
        [boneIndex('chest'), inChest],
      ];
    const inShin = smoothstep(-0.045, 0.045, downOf(`shin${thigh.side}`, p));
    if (inShin > 0)
      return [
        [boneIndex(`thigh${thigh.side}`), 1 - inShin],
        [boneIndex(`shin${thigh.side}`), inShin],
      ];
    // The seat gives way over a hand's width, more in front, where a lifted thigh folds it.
    const inThigh = smoothstep(0.03, -0.11, up);
    return [
      [boneIndex('pelvis'), 1 - inThigh],
      [boneIndex(`thigh${thigh.side}`), inThigh],
    ];
  };
  return { trunk, suit, weights };
}

const VEST: Record<Age, { hem: number; triangles: number }> = {
  grown: { hem: 0.045, triangles: 2000 },
  ten: { hem: 0.045, triangles: 1400 },
  five: { hem: 0.03, triangles: 1400 },
  old: { hem: -0.085, triangles: 2200 },
};

/** The overall with its belt, and the vest in the color that the person wears at home. */
export function addBody(sculpt: Sculpt, body: Body): void {
  const { bin, rest, age } = sculpt;
  const child = age === 'five' || age === 'ten';
  const { suit, trunk, weights } = body;
  const box = [at(-0.6, 0.08, -0.5), at(0.6, 1.5, 0.6)] as const;
  const toChest = rest.chest.clone().invert();
  const toPelvis = rest.pelvis.clone().invert();
  const [p, q] = [new Vector3(), new Vector3()];

  const { hem, triangles } = VEST[age];
  const old = age === 'old';
  // Cut out around the arms and the neck, and open in front in a V.
  const holes = SIDES.map((side) => {
    const s = signOf(side);
    return inFrame(
      rest.chest,
      capsule([s * 0.25, 0.25, -0.006], [s * 0.262, 0.5, -0.006], 0.074, 0.084),
    );
  });
  const vest: Field = (x, y, z) => {
    const thick = 0.0135;
    let d = trunk(x, y, z) - thick;
    if (d > 0.06) return d;
    p.set(x, y, z).applyMatrix4(toPelvis);
    d = blendMax(d, hem - p.y, 0.006);
    q.set(x, y, z).applyMatrix4(toChest);
    d = blendMax(d, q.y - 0.377, 0.006);
    for (const hole of holes) d = blendMax(d, -hole(x, y, z), 0.006);
    if (q.z > 0) {
      const open = old
        ? 0.022 + 0.035 * smoothstep(0.12, 0.34, q.y) + 0.03 * smoothstep(0.06, -0.2, q.y)
        : (q.y - 0.2) * 0.42;
      if (open > -0.02) d = blendMax(d, (open - Math.abs(q.x)) * 0.92, 0.005);
    }
    return d;
  };
  addForm(bin, 'cloth', suit, box, {
    ...{ cell: child ? 0.0115 : 0.0105, triangles: child ? 3000 : 4200, carried: weights },
    // What the vest hides is not drawn.
    keep: ({ x, y, z }) => vest(x, y, z) > -0.0135 || trunk(x, y, z) > 0.004,
    paint: folded(suit, WHITE, 0.32, 0.03),
  });
  addForm(bin, 'own', vest, [at(-0.3, 0.75, -0.3), at(0.3, 1.5, 0.35)], {
    ...{ cell: 0.0075, triangles, carried: weights },
    keep: ({ x, y, z }) => trunk(x, y, z) > 0.003,
    paint: folded(vest, WHITE, 0.45, 0.02),
  });

  addStraps(sculpt, trunk, weights);
  addEdge(sculpt, trunk, weights);
  // A dark line where sleeve and trousers end. Cuffs are narrower than the glove and the boot.
  for (const side of SIDES) {
    const cuff = hoop(
      oval(0.032, 0.032),
      [
        [-0.002, -SLEEVE_END - 0.012],
        [0.0045, -SLEEVE_END - 0.01],
        [0.0045, -SLEEVE_END + 0.012],
        [-0.002, -SLEEVE_END + 0.014],
      ],
      12,
      false,
    );
    bin.addTo(`fore${side}`, 'canvas', cuff, PALETTE.fitting);
  }
}

/** A sewn edge along the neckline. The old wear a thick rolled collar that runs down to the hem. */
function addEdge({ bin, rest, age }: Sculpt, trunk: Field, weights: WeightsAt): void {
  const half = (
    age === 'old'
      ? [
          [0.052, -0.19, 0.12],
          [0.034, -0.08, 0.12],
          [0.025, 0.06, 0.12],
          [0.027, 0.17, 0.12],
          [0.055, 0.29, 0.11],
          [0.082, 0.352, 0.06],
          [0.092, 0.366, 0],
          [0.062, 0.37, -0.08],
        ]
      : [
          [0.002, 0.196, 0.12],
          [0.034, 0.276, 0.12],
          [0.072, 0.366, 0.07],
        ]
  ) as [number, number, number][];
  const places = [
    ...[...half].reverse().map(([x, y, z]) => at(-x, y, z)),
    ...(age === 'old' ? [] : [at(0, 0.192, 0.12)]),
    ...half.map(([x, y, z]) => at(x, y, z)),
  ];
  const middle = new Vector3();
  const lay = (points: Vector3[], steps: number, thick: number): void => {
    const path = new CatmullRomCurve3(points, false, 'centripetal')
      .getPoints(steps)
      .map((place) => {
        middle.set(place.x * 0.5, place.y - 0.01, 0).applyMatrix4(rest.chest);
        const on = leave(
          trunk,
          middle,
          place.applyMatrix4(rest.chest).sub(middle).normalize(),
          0.3,
        );
        return on.addScaledVector(slopeAt(trunk, on).normalize(), 0.0115);
      });
    bin.add('own', rope(path, thick, 6), SEWN, weights);
  };
  // The holes for the arms are bound in the same way.
  const hole = new Vector3();
  for (const side of SIDES) {
    const s = signOf(side);
    const path = Array.from({ length: 18 }, (_, i) => {
      const turn = (i / 18) * Math.PI * 2;
      const top = Math.max(0, Math.cos(turn));
      hole.set(s * (0.158 + 0.016 * top), 0.262 + 0.04 * top, -0.006);
      const out = at(0, Math.cos(turn), Math.sin(turn));
      const inside = hole.applyMatrix4(rest.chest);
      const on = leave(trunk, inside, out.transformDirection(rest.chest), 0.12);
      return on.addScaledVector(slopeAt(trunk, on).normalize(), 0.0115);
    });
    bin.add('own', rope(path, 0.0088, 6, true), SEWN, weights);
  }
  // So is the hem, from one side of the opening to the other.
  const gap = age === 'old' ? 0.42 : 0;
  const hem = Array.from({ length: 25 }, (_, i) => {
    const turn = gap + (i / 24) * (Math.PI * 2 - 2 * gap);
    const from = at(0, VEST[age].hem + 0.003, 0).applyMatrix4(rest.pelvis);
    const on = leave(
      trunk,
      from,
      at(Math.sin(turn), 0, Math.cos(turn)).transformDirection(rest.pelvis),
      0.3,
    );
    return on.addScaledVector(slopeAt(trunk, on).normalize(), 0.0105);
  });
  bin.add('own', rope(hem, 0.0075, 6), SEWN, weights);
  if (age !== 'old') return lay(places, 20, 0.006);
  // One roll from hem to hem, behind the neck.
  const [left, right] = [places.slice(0, half.length), places.slice(half.length)];
  lay([...left.reverse(), at(0, 0.372, -0.1), ...right.reverse()], 40, 0.0155);
}

/** Two slim bands that carry the pack, over the shoulders and back under the arms. */
function addStraps({ bin, rest }: Sculpt, trunk: Field, weights: WeightsAt): void {
  const middle = new Vector3();
  for (const side of SIDES) {
    const s = signOf(side);
    const places = [
      [0.07, 0.3, -0.12],
      [0.088, 0.36, -0.05],
      [0.094, 0.36, 0.03],
      [0.1, 0.3, 0.1],
      [0.108, 0.21, 0.12],
      [0.13, 0.13, 0.1],
      [0.16, 0.09, 0.03],
      [0.14, 0.07, -0.1],
    ].map(([x, y, z]) => at(s * x!, y!, z!).applyMatrix4(rest.chest));
    const facing: Vector3[] = [];
    const line = new CatmullRomCurve3(places).getPoints(18);
    const path = line.map((place, i) => {
      middle.set(0, i < 9 ? 0.24 : 0.24 - 0.011 * (i - 8), 0).applyMatrix4(rest.chest);
      const on = leave(trunk, middle, place.clone().sub(middle).normalize(), 0.3);
      const out = slopeAt(trunk, on).normalize();
      facing.push(out);
      return on.addScaledVector(out, 0.0165);
    });
    const band = webbing(path, facing, 0.03, 0.004);
    band.deleteAttribute('uv');
    bin.add('canvas', band, PALETTE.fitting, weights);
  }
}

/** Dark cloth in creases, for parts with a color of their own. */
export const worn =
  (form: Field, color: (point: Vector3, normal: Vector3) => Color, height = 0.011) =>
  (point: Vector3, normal: Vector3): Color =>
    color(point, normal)
      .clone()
      .multiplyScalar(1 - 0.45 * closeness(form, point, normal, height));
