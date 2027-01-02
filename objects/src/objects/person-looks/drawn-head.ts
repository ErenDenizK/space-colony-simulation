/** The hood of the look `drawn`, with its pane, its lamp, and a face of few bold shapes. */

import { Color, Vector3 } from 'three';
import { smoothstep } from '../../kit/shapes';
import {
  blendMax,
  blendMin,
  capsule,
  ellipsoid,
  type Field,
  inFrame,
  leave,
} from '../person/sculpt';
import type { SkinBin } from '../person/skin-bin';
import type { Age, Sculpt } from './figure';
import { addForm } from './forms';
import {
  at,
  between,
  CREAM,
  INK,
  laidOn,
  pieces,
  type Sheet,
  sheetOf,
  tubeAlong,
} from './drawn-sheet';
import { washed } from './drawn-coat';

/** The opening of a hood, in the space of the head. */
interface Opening {
  y: number;
  wide: number;
  tall: number;
}
const OPENING: Record<Age, Opening> = {
  grown: { y: 0.15, wide: 0.104, tall: 0.128 },
  ten: { y: 0.15, wide: 0.118, tall: 0.126 },
  five: { y: 0.148, wide: 0.124, tall: 0.122 },
  old: { y: 0.13, wide: 0.108, tall: 0.12 },
};

/** The outside of each hood. */
const HOODS: Record<Age, Field> = {
  grown: join(
    [ellipsoid([0, 0.155, -0.012], [0.153, 0.172, 0.168]), 0],
    [capsule([0, 0.25, -0.08], [0, 0.315, -0.235], 0.07, 0.018), 0.12],
    [ellipsoid([0, -0.01, -0.01], [0.085, 0.09, 0.09]), 0.05],
  ),
  ten: join(
    [ellipsoid([0, 0.155, -0.02], [0.172, 0.178, 0.165]), 0],
    [capsule([0, 0.24, -0.1], [0, 0.265, -0.2], 0.07, 0.03), 0.11],
    [ellipsoid([0, -0.01, -0.01], [0.09, 0.09, 0.09]), 0.05],
  ),
  five: join(
    [ellipsoid([0, 0.155, -0.015], [0.18, 0.18, 0.172]), 0],
    [capsule([0.09, 0.26, -0.03], [0.142, 0.345, -0.05], 0.05, 0.022), 0.07],
    [capsule([-0.09, 0.26, -0.03], [-0.142, 0.345, -0.05], 0.05, 0.022), 0.07],
    [ellipsoid([0, 0.0, -0.01], [0.125, 0.09, 0.12]), 0.08],
  ),
  old: join(
    [ellipsoid([0, 0.13, -0.005], [0.158, 0.158, 0.166]), 0],
    [ellipsoid([0, 0.05, -0.12], [0.12, 0.12, 0.1]), 0.12],
    [ellipsoid([0, 0.0, -0.01], [0.13, 0.09, 0.125]), 0.08],
  ),
};

/** Melts forms together. The number of each is the width of its fillet. */
function join(...parts: readonly (readonly [Field, number])[]): Field {
  return (x, y, z) =>
    parts.reduce(
      (sum, [form, soft]) => (soft ? blendMin(sum, form(x, y, z), soft) : form(x, y, z)),
      1,
    );
}

function addHood({ bin, rest, age }: Sculpt): void {
  const outer = HOODS[age];
  const { y: middle, wide, tall } = OPENING[age];
  const cut: Field = (x, y, z) =>
    Math.max((Math.hypot(x / wide, (y - middle) / tall) - 1) * wide, 0.02 - z);
  const back = rest.head.clone().invert();
  const q = new Vector3();
  const form = inFrame(rest.head, outer);
  const box = [at(-0.24, -0.1, -0.3), at(0.24, 0.42, 0.22)].map((p) =>
    p.applyMatrix4(rest.head),
  ) as [Vector3, Vector3];
  addForm(bin, 'cloth', form, box, {
    ...{ cell: 0.0135, triangles: pieces(age, 1000) },
    keep: (p) => {
      const { x, y, z } = q.copy(p).applyMatrix4(back);
      return cut(x, y, z) > 0.003;
    },
    paint: washed(1.36, 1.68),
    carried: 'head',
  });

  // A pale roll around the opening, which holds the pane.
  const edge = (angle: number, grow: number, lift: number): Vector3 => {
    const [x, y] = [Math.sin(angle) * wide * grow, middle + Math.cos(angle) * tall * grow];
    const p = leave(outer, at(x, y, 0), at(0, 0, 1));
    return p.setZ(p.z + lift);
  };
  const roll = tubeAlong(
    (t) => edge(t * Math.PI * 2, 1.03, -0.003),
    () => [0.0135, 0.0125],
    at(0, 0, 1),
  );
  bin.addTo('head', 'canvas', sheetOf(roll, pieces(age, 7), pieces(age, 32)), CREAM);
  // The lining: one deep bowl behind the face, warm where the lamp falls on it.
  const bowl: Sheet = (u, v) => {
    const p = edge(u * Math.PI * 2, 1, -0.004);
    const wider = Math.cos((v * Math.PI) / 2) * (1 + 0.5 * v);
    const deep = Math.sin((v * Math.PI) / 2);
    return at(p.x * wider, middle + (p.y - middle) * wider, p.z * (1 - deep) - 0.125 * deep);
  };
  const lining = (p: Vector3): Color =>
    between(new Color(0.07, 0.04, 0.028), new Color(0.42, 0.26, 0.15), (p.y - 0.03) / 0.25);
  bin.addTo('head', 'inside', sheetOf(bowl, 20, 5), lining);
  const pane: Sheet = (u, v) => {
    const p = edge(u * Math.PI * 2, 1, 0);
    const near = Math.sqrt(Math.max(0, 1 - v * v));
    return at(p.x * v, middle + (p.y - middle) * v, 0.128 * near + p.z * (1 - near) + 0.02 * near);
  };
  bin.addTo('head', 'glass', sheetOf(pane, 20, 3, { turned: true }), new Color(1, 1, 1));
  // The lamp: a thin arc of light under the upper edge.
  const arc = tubeAlong(
    (t) => edge((t - 0.5) * 1.9, 0.93, -0.016),
    (t) => {
      const r = 0.0015 + 0.0045 * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
      return [r, r];
    },
    at(0, 0, 1),
  );
  bin.addTo('head', 'glow', sheetOf(arc, 4, 8), new Color(1, 1, 1));
}

/** Everything below is in the space of the skull, whose middle lies a little above its joint. */
const UP = 0.072;
const LOOKS: Record<Age, { face: Field; eye: number; apart: number; brow: number }> = {
  grown: { face: faceOf(0.079, 0.104, 0.043, 0.01), eye: 1, apart: 0.034, brow: 0.028 },
  ten: { face: faceOf(0.085, 0.1, 0.042, 0.009), eye: 1.2, apart: 0.037, brow: 0.031 },
  five: { face: faceOf(0.092, 0.096, 0.05, 0.008), eye: 1.35, apart: 0.04, brow: 0.035 },
  old: { face: faceOf(0.08, 0.102, 0.048, 0.013), eye: 0.85, apart: 0.034, brow: 0.026 },
};

function faceOf(wide: number, tall: number, chin: number, nose: number): Field {
  return join(
    [ellipsoid([0, UP + 0.012, 0.004], [wide, tall * 0.94, 0.09]), 0],
    [ellipsoid([0, UP - 0.062, 0.032], [chin, 0.036, 0.046]), 0.06],
    [capsule([0, UP + 0.008, 0.09], [0, UP - 0.016, 0.1], 0.005, nose), 0.012],
    [capsule([0, UP - 0.05, -0.01], [0, -0.07, -0.015], 0.045), 0.04],
  );
}

/** Lays a shape with a round outline on the face. */
function addSpot(
  bin: SkinBin,
  group: string,
  face: Field,
  [x, y, wide, tall]: readonly [number, number, number, number],
  lift: number,
  color: Color,
  bend = 0,
): void {
  const spot = laidOn(
    face,
    (u, v) => {
      const [s, c] = [Math.sin(u * Math.PI * 2), Math.cos(u * Math.PI * 2)];
      return [x + wide * s * v, y + tall * c * v - bend * (s * v) ** 2];
    },
    lift,
  );
  bin.addTo('skull', group, sheetOf(spot, 10, 1, { turned: true }), color);
}

function addFace({ bin, rest, age }: Sculpt): void {
  const { face, eye, apart, brow } = LOOKS[age];
  const back = rest.skull.clone().invert();
  const box = (low: Vector3, high: Vector3): [Vector3, Vector3] => [
    low.applyMatrix4(rest.skull),
    high.applyMatrix4(rest.skull),
  ];
  const q = new Vector3();
  const isOld = age === 'old';
  addForm(
    bin,
    'skin',
    inFrame(rest.skull, face),
    box(at(-0.11, -0.07, -0.02), at(0.11, 0.2, 0.13)),
    {
      ...{ cell: 0.0095, triangles: pieces(age, 560) },
      keep: (p) => q.copy(p).applyMatrix4(back).z > 0,
      paint: (p) => {
        const { x, y, z } = q.copy(p).applyMatrix4(back);
        const cheek = Math.exp(
          -(((Math.abs(x) - 0.046) / 0.02) ** 2) - ((y - UP + 0.022) / 0.018) ** 2,
        );
        const nose = Math.exp(-((x / 0.012) ** 2) - ((y - UP + 0.018) / 0.012) ** 2);
        const low = smoothstep(UP - 0.055, UP - 0.09, y) + 0.7 * smoothstep(0.05, 0.02, z);
        return new Color(1, 1, 1)
          .lerp(new Color(1, 0.6, 0.5), 0.6 * cheek + 0.45 * nose)
          .lerp(new Color(0.5, 0.36, 0.36), Math.min(1, low));
      },
      carried: 'skull',
    },
  );
  for (const sign of [-1, 1]) {
    const x = sign * apart;
    const white = isOld ? new Color(0.62, 0.58, 0.52) : new Color(0.8, 0.77, 0.7);
    const dot = new Color(1, 1, 1);
    const [low, glint] = [UP + 0.004, 0.005 * eye];
    addSpot(bin, 'inside', face, [x, low, 0.0132 * eye, 0.0142 * eye], 0.0009, white);
    addSpot(bin, 'inside', face, [x, low, 0.0098 * eye, 0.0138 * eye], 0.0018, INK);
    addSpot(bin, 'inside', face, [x + 0.003, low + glint, 0.0028 * eye, 0.0034 * eye], 0.003, dot);
    // Dark and bold, so that a mood reads from some steps away.
    const hue = isOld ? new Color(1, 1, 1) : new Color(0.3, 0.3, 0.3);
    const tall = isOld ? 0.0078 : 0.0058;
    addSpot(bin, 'hair', face, [x * 1.06, UP + brow + 0.001, 0.0195, tall], 0.0018, hue, 0.007);
  }
  const lips = new Color(0.52, 0.2, 0.18);
  addSpot(bin, 'skin', face, [0.002, UP - 0.047, 0.0155, 0.003], 0.0012, lips, isOld ? 0 : -0.004);

  // One dark shape of hair with a parting at the side.
  const cap = ellipsoid([0, UP + 0.024, -0.012], [0.099, 0.11, 0.104]);
  const face2d: Field = (x, y, z) =>
    Math.max(
      (Math.hypot((x - 0.012) / 0.072, (y - UP + 0.03) / (isOld ? 0.1 : 0.084)) - 1) * 0.07,
      -z,
    );
  const hair: Field = (x, y, z) => blendMax(cap(x, y, z), -face2d(x, y, z), 0.012);
  const beard = ellipsoid([0, UP - 0.072, 0.046], [0.074, 0.066, 0.066]);
  const mouth = ellipsoid([0, UP - 0.028, 0.11], [0.05, 0.022, 0.06]);
  const all: Field = isOld
    ? (x, y, z) => blendMin(hair(x, y, z), blendMax(beard(x, y, z), -mouth(x, y, z), 0.012), 0.02)
    : hair;
  addForm(
    bin,
    'hair',
    inFrame(rest.skull, all),
    box(at(-0.13, -0.09, -0.03), at(0.13, 0.24, 0.14)),
    {
      ...{
        cell: 0.0105,
        triangles: pieces(age, 460),
        keep: (p) => q.copy(p).applyMatrix4(back).z > -0.01,
      },
      paint: (p) =>
        between(
          new Color(0.55, 0.55, 0.6),
          new Color(1, 1, 1),
          (q.copy(p).applyMatrix4(back).y - 0.06) / 0.1,
        ),
      carried: 'skull',
    },
  );
}

/** The hood and who looks out of it. */
export function addHead(on: Sculpt): void {
  addHood(on);
  addFace(on);
}
