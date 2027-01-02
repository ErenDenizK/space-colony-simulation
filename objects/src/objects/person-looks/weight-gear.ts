/** What people outside carry: yoke, belt, and the pack that keeps them alive. */

import { Color, Vector3 } from 'three';
import { loftLoops, rope, smoothstep, softBox } from '../../kit/shapes';
import { boneIndex, SIDES, signOf } from '../person/rig';
import { blendMax, blendMin, ellipsoid, type Field, inFrame } from '../person/sculpt';
import { carriedBy } from './forms';
import { addCloth, addSolid, at, block, type Cut, type Put, TONE } from './weight-cloth';
import type { Suit } from './weight-suit';

const OWN = new Color(0.95, 0.95, 0.95);

/** The ring that the helmet turns in, as a form in the space of the chest. */
const collarOf =
  (radius: number, thick: number): Field =>
  (x, y, z) =>
    Math.hypot(Math.max(0, Math.abs(Math.hypot(x, z - 0.006) - radius) - 0.008), y - 0.418) - thick;

/** A hard yoke lies on both shoulders and takes the load of the pack off the spine. */
const yoke: Field = (x, y, z) => {
  const side = Math.abs(x);
  const plan =
    ((side / 0.235) ** 3.4 + Math.abs((z - 0.002) / 0.168) ** 3.4) ** (1 / 3.4) * 0.168 - 0.168;
  const top = 0.412 - 0.6 * Math.max(0, side - 0.13);
  // Cut out under the arms, and lower over the breastbone.
  const low = 0.205 + 0.5 * Math.max(0, Math.min(side, 0.235) - 0.085);
  // A pressed groove runs beside the breastbone, where both halves are bolted together.
  const groove = 0.006 * Math.exp(-(((side - 0.092) / 0.008) ** 2)) * smoothstep(0.05, 0.12, z);
  return blendMax(plan + groove, Math.max(y - top, low - y), 0.014);
};

export function addYoke(put: Put, suit: Suit): void {
  suit.under.push(inFrame(put.rest.chest, yoke));
  addSolid(put, 'chest', 'hard', yoke, [at(-0.25, 0.16, -0.2), at(0.25, 0.46, 0.21)], {
    ...{ cell: 0.0115, triangles: 500, color: TONE.shell, deep: 0.5, pale: 0.9, size: 0.016 },
    keep: (p) => Math.hypot(p.x, p.z) > 0.13 || p.y < 0.38,
  });
  addSolid(
    put,
    'chest',
    'hard',
    collarOf(0.148, 0.02),
    [at(-0.2, 0.37, -0.2), at(0.2, 0.47, 0.21)],
    {
      ...{ cell: 0.013, triangles: 180, color: TONE.strap, deep: 0.3, pale: 0.8, size: 0.016 },
    },
  );
  // The box on the breast: pressure, air, and a valve that a glove can turn.
  const { bin } = put;
  bin.addTo(
    'chest',
    'canvas',
    softBox([0.13, 0.085, 0.05], [0.0, 0.262, 0.185], 0.014, [-0.05, 0, 0]),
    TONE.canvas,
  );
  bin.addTo(
    'chest',
    'fittings',
    softBox([0.05, 0.03, 0.01], [-0.024, 0.275, 0.212], 0.004, [-0.05, 0, 0]),
    TONE.visor,
  );
  bin.addTo(
    'chest',
    'fittings',
    softBox([0.026, 0.026, 0.022], [0.035, 0.262, 0.214], 0.004, [-0.05, 0, 0.6]),
    TONE.ochre,
  );
}

/** Long pads over the shoulders. The left one has the color of whoever wears it. */
export function addShoulders(put: Put, suit: Suit): void {
  for (const side of SIDES) {
    const sign = signOf(side);
    const pad = ellipsoid([sign * 0.01, -0.052, 0], [0.11, 0.152, 0.118]);
    const form: Field = (x, y, z) => {
      // Two stitched channels across, and a lower edge that is longest on the outside.
      const seam = [-0.045, -0.1].reduce(
        (sum, at) => sum + Math.exp(-(((y - at - 0.2 * sign * x) / 0.008) ** 2)),
        0,
      );
      return blendMax(pad(x, y, z) + 0.007 * seam, -0.14 - y - 0.3 * sign * x, 0.014);
    };
    suit.under.push(inFrame(put.rest[`arm${side}`], form));
    addSolid(
      put,
      `arm${side}`,
      side === 'L' ? 'own' : 'canvas',
      form,
      [at(-0.14, -0.22, -0.14), at(0.14, 0.11, 0.14)],
      {
        ...{ cell: 0.0125, triangles: 270, color: side === 'L' ? OWN : TONE.sleeve },
        ...{ deep: 0.5, pale: 0.4, size: 0.02 },
      },
    );
  }
}

/** Two straps hold the yoke to a wide belt with bags. */
export function addBelt(put: Put, { child, old }: Cut): void {
  const { bin } = put;
  const ring = (grow: number, y: number): Vector3[] =>
    Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(c) ** 2.5 + Math.abs(s) ** 2.5) ** (-1 / 2.5);
      return at(c * k * (0.164 + grow), y, s * k * (0.128 + grow));
    });
  bin.addTo(
    'pelvis',
    'canvas',
    loftLoops([ring(-0.02, 0.045), ring(0.006, 0.047), ring(0.006, 0.096), ring(-0.02, 0.098)]),
    TONE.strap,
  );
  bin.addTo(
    'pelvis',
    'fittings',
    softBox([0.05, 0.042, 0.014], [0.0, 0.071, 0.137], 0.004),
    TONE.ochre,
  );
  if (child) return;
  const bags: [[number, number, number], [number, number, number], number, Color][] = [
    [[0.085, 0.11, 0.06], [0.148, 0.02, 0.1], 0.72, TONE.canvas],
    [[0.06, 0.085, 0.045], [-0.1, 0.035, 0.14], -0.35, TONE.leather],
  ];
  if (!old) bags.push([[0.05, 0.13, 0.05], [-0.185, 0.005, 0.03], -1.4, TONE.canvas]);
  for (const [size, middle, turn, color] of bags)
    bin.addTo('pelvis', 'canvas', softBox(size, middle, 0.014, [0, turn, 0]), color);
}

/** Carries each corner between pack and chest by how far it is from the back. */
const hung = (put: Put) => {
  const toChest = put.rest.chest.clone().invert();
  const q = new Vector3();
  return (p: Vector3) => {
    const share = smoothstep(-0.06, -0.2, q.copy(p).applyMatrix4(toChest).z);
    return [
      [boneIndex('chest'), 1 - share],
      [boneIndex('pack'), share],
    ] as const;
  };
};

/** A tall bag around the tanks, with a rolled blanket on top and a shovel at its side. */
export function addPack(put: Put): void {
  const { bin, rest } = put;
  const box = block([0, 0.205, -0.262], [0.185, 0.262, 0.092], 0.05);
  const bag: Field = (x, y, z) => {
    // Two tanks swell the cloth, and two straps press it in.
    const tanks = 0.016 * Math.abs(Math.sin(x * 17)) * smoothstep(-0.25, -0.33, z);
    const straps = Math.exp(-(((y - 0.07) / 0.02) ** 2));
    return box(x, y, z) - tanks + 0.011 * straps;
  };
  addSolid(put, 'pack', 'canvas', bag, [at(-0.23, -0.1, -0.4), at(0.23, 0.5, -0.14)], {
    ...{ cell: 0.0135, triangles: 400, color: TONE.canvas, deep: 0.6, pale: 0.25, size: 0.024 },
  });
  bin.addTo('pack', 'canvas', softBox([0.378, 0.03, 0.19], [0, 0.07, -0.265], 0.006), TONE.strap);
  // The flap over the top says from behind whose pack it is.
  const lid = block([0, 0.35, -0.268], [0.196, 0.125, 0.106], 0.05);
  const flap: Field = (x, y, z) =>
    blendMax(lid(x, y, z), 0.262 + 0.04 * (Math.abs(x) / 0.19) ** 2 - y, 0.012);
  addSolid(put, 'pack', 'own', flap, [at(-0.23, 0.2, -0.41), at(0.23, 0.51, -0.13)], {
    ...{ cell: 0.0135, triangles: 180, color: OWN, deep: 0.4, pale: 0.3, size: 0.024 },
    keep: (p) => p.z < -0.18 && p.y > 0.25,
  });
  for (const x of [-0.1, 0.1])
    bin.addTo(
      'pack',
      'canvas',
      softBox([0.028, 0.24, 0.012], [x, 0.29, -0.378], 0.004),
      TONE.strap,
    );
  // The frame underneath carries the weight.
  bin.addTo('pack', 'hard', softBox([0.34, 0.07, 0.17], [0, -0.07, -0.255], 0.02), TONE.shell);
  addRoll(put, [0, 0.515, -0.255], 0.235, 0.064);
  const pole = [at(-0.222, -0.05, -0.27), at(-0.222, 0.3, -0.27), at(-0.222, 0.62, -0.272)];
  bin.addTo('pack', 'canvas', rope(pole, 0.014, 6), TONE.leather);
  bin.addTo(
    'pack',
    'fittings',
    softBox([0.024, 0.17, 0.13], [-0.224, 0.66, -0.27], 0.01),
    TONE.steel,
  );
  for (const sign of [-1, 1]) {
    const hose = [
      at(sign * 0.13, 0.42, -0.2),
      at(sign * 0.17, 0.475, -0.17),
      at(sign * 0.19, 0.475, -0.08),
      at(sign * 0.18, 0.435, 0.03),
      at(sign * 0.145, 0.37, 0.13),
      at(sign * 0.09, 0.3, 0.185),
      at(sign * 0.05, 0.27, 0.19),
    ].map((p) => p.applyMatrix4(rest.chest));
    bin.add('canvas', rope(hose, 0.0135, 6), TONE.rubber, hung(put));
  }
}

/** A blanket, rolled up and tied twice, in the color of its owner. */
function addRoll(
  put: Put,
  [x, y, z]: readonly [number, number, number],
  half: number,
  radius: number,
): void {
  const form: Field = (px, py, pz) => {
    const along = Math.abs(px - x);
    const tied = Math.exp(-(((along - half * 0.55) / 0.016) ** 2));
    const around = Math.hypot(py - y, pz - z);
    const layers = 0.004 * Math.sin(Math.atan2(py - y, pz - z) * 3 + px * 9);
    return blendMax(around - radius + 0.014 * tied - layers, along - half, 0.02);
  };
  const r = radius + 0.03;
  addSolid(
    put,
    'pack',
    'own',
    form,
    [at(x - half - 0.03, y - r, z - r), at(x + half + 0.03, y + r, z + r)],
    { cell: 0.013, triangles: 220, color: OWN, deep: 0.6, pale: 0.25, size: 0.02 },
  );
}

/** Old people carry less, and lower. */
export function addSmallPack(put: Put): void {
  const box = block([0, 0.09, -0.235], [0.14, 0.13, 0.062], 0.04);
  addSolid(put, 'pack', 'canvas', box, [at(-0.18, -0.08, -0.34), at(0.18, 0.25, -0.14)], {
    ...{ cell: 0.0135, triangles: 240, color: TONE.canvas, deep: 0.5, pale: 0.3, size: 0.024 },
  });
  put.bin.addTo(
    'pack',
    'canvas',
    softBox([0.06, 0.27, 0.13], [0.0, 0.09, -0.238], 0.006),
    TONE.strap,
  );
}

/** A woolen shawl over yoke and shoulders, drawn together in front. */
export function addShawl(put: Put, suit: Suit, cut: Cut): void {
  const { rest } = put;
  const hump = ellipsoid([0, 0.29, -0.14], [0.18, 0.17, 0.125]);
  const neck: Field = (x, y, z) => Math.hypot(Math.hypot(x, z) - 0.135, (y - 0.4) * 0.7) - 0.035;
  const upper = inFrame(rest.chest, (x, y, z) => blendMin(hump(x, y, z), neck(x, y, z), 0.05));
  const hem = inFrame(rest.chest, (x, y, z) => {
    const angle = Math.atan2(z, x);
    const front = smoothstep(0.02, 0.12, z);
    // It hangs in a point behind and opens in front.
    const low =
      0.1 + 0.1 * front * smoothstep(0.02, 0.14, Math.abs(x)) + 0.012 * Math.sin(angle * 9);
    const behind = 0.07 * smoothstep(-0.02, -0.12, z) * smoothstep(0.24, 0, Math.abs(x));
    return low - behind - y;
  });
  const folds = inFrame(rest.chest, (x, _y, z) => {
    const angle = Math.atan2(z, x);
    return 0.008 * Math.sin(angle * 9 + 0.6) + 0.005 * Math.sin(angle * 16);
  });
  const arms = (x: number, y: number, z: number): number =>
    Math.min(suit.arm.L(x, y, z), suit.arm.R(x, y, z));
  const form: Field = (x, y, z) => {
    const body = blendMin(suit.trunk(x, y, z), arms(x, y, z), 0.11);
    const over = blendMin(body - 0.034, upper(x, y, z), 0.07);
    return blendMax(Math.abs(over) > 0.05 ? over : over - folds(x, y, z), hem(x, y, z), 0.02);
  };
  suit.under.push(form);
  addCloth(
    put,
    'own',
    form,
    [at(-0.4, 0.98, -0.3), at(0.4, 1.46, 0.26)],
    {
      ...{ cell: 0.0125, triangles: 1250, color: OWN, deep: 0.6, pale: 0.25, size: 0.026 },
    },
    carriedBy(rest, ['chest', 'armL', 'armR'], 0.11 * cut.slack, {
      ...{ chest: 0.15, armL: 0.07, armR: 0.07 },
    }),
  );
}

/** What makes a child easy to find and to hold: a bright vest with a loop on its back. */
export function addVest(put: Put, suit: Suit): void {
  const { bin, rest } = put;
  const limits = inFrame(rest.chest, (x, y) => {
    const holes = 0.14 - 0.05 * smoothstep(0.1, 0.24, y);
    return Math.max(0.02 - y, y - 0.385, Math.abs(x) - holes - 0.06);
  });
  const form: Field = (x, y, z) => blendMax(suit.trunk(x, y, z) - 0.02, limits(x, y, z), 0.02);
  const collar = inFrame(rest.chest, collarOf(0.128, 0.022));
  suit.under.push(form);
  addCloth(
    put,
    'own',
    (x, y, z) => blendMin(form(x, y, z), collar(x, y, z), 0.025),
    [at(-0.24, 0.96, -0.2), at(0.24, 1.45, 0.2)],
    { cell: 0.0125, triangles: 640, color: OWN, deep: 0.5, pale: 0.2, size: 0.024 },
    carriedBy(rest, ['pelvis', 'chest'], 0.07),
  );
  const box = block([0, 0.2, -0.215], [0.1, 0.1, 0.055], 0.035);
  addSolid(put, 'pack', 'canvas', box, [at(-0.14, 0.06, -0.31), at(0.14, 0.34, -0.12)], {
    ...{ cell: 0.0135, triangles: 200, color: TONE.canvas, deep: 0.4, pale: 0.3, size: 0.02 },
  });
  const loop = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 8) * Math.PI;
    return at(Math.cos(angle) * 0.05, 0.29 + Math.sin(angle) * 0.085, -0.21);
  });
  bin.addTo('pack', 'canvas', rope(loop, 0.012, 6), TONE.ochre);
  // A whistle within reach of both hands.
  bin.addTo(
    'chest',
    'fittings',
    softBox([0.03, 0.06, 0.02], [0.06, 0.25, 0.165], 0.006),
    TONE.ochre,
  );
}
