/** Helmets, and the heads of those whose face can be seen. */

import { Color, Vector3 } from 'three';
import { button, gridSurface, rope } from '../../kit/shapes';
import { blendMax, blendMin, ellipsoid, type Field } from '../person/sculpt';
import { addSolid, at, block, type Cut, type Put, TONE } from './weight-cloth';

const WHITE = new Color(1, 1, 1);
/** Lips as a share of the color of the skin. */
const LIPS = new Color(0.5, 0.24, 0.22);

type Three = readonly [number, number, number];

/** Shell, pane, and head of an age, in the space of the head bone, whose origin is the neck. */
interface Shape {
  middle: Three;
  size: Three;
  /** Half the width and height of the pane, and how high its middle is. */
  wide: number;
  high: number;
  level: number;
  /** Size of the head inside, and how far it is moved up and forward. */
  head: readonly [size: number, up: number, ahead: number];
}
const LOW: Shape = {
  ...{ middle: [0, 0.138, 0], size: [0.184, 0.16, 0.18] },
  ...{ wide: 0.15, high: 0.1, level: 0.138, head: [1.08, -0.036, 0.016] },
};
const CHILD: Shape = {
  ...{ middle: [0, 0.15, 0], size: [0.168, 0.168, 0.168] },
  ...{ wide: 0.135, high: 0.12, level: 0.148, head: [1, 0, 0] },
};
const OLD: Shape = {
  ...{ middle: [0, 0.15, 0], size: [0.172, 0.158, 0.17] },
  ...{ wide: 0.13, high: 0.098, level: 0.148, head: [1, 0, 0] },
};
const shapeOf = ({ child, old }: Cut): Shape => (child ? CHILD : old ? OLD : LOW);

/** A point on the front of an ellipsoid. `aside` is an angle and `up` a height. */
const ahead = (
  [a, b, c]: readonly [number, number, number],
  middle: readonly [number, number, number],
  aside: number,
  up: number,
  lift: number,
): Vector3 => {
  const r = Math.sqrt(Math.max(0, 1 - (up / (b + lift)) ** 2));
  return at(
    middle[0] + Math.sin(aside) * (a + lift) * r,
    middle[1] + up,
    middle[2] + Math.cos(aside) * (c + lift) * r,
  );
};

/**
 * A hard shell with a clear pane, so that everybody sees who is in it. The one for work is low and
 * wide, and its lamp shines on the face from the lower edge, where no brow throws a shadow.
 */
export function addHelmet(put: Put, cut: Cut): void {
  const { bin } = put;
  const { child, old } = cut;
  const { middle, size, wide, high, level } = shapeOf(cut);
  const isLow = !child && !old;
  const ball = ellipsoid(middle, size);
  const dome: Field = (x, y, z) => {
    if (!isLow) return ball(x, y, z);
    const ear = ellipsoid([Math.sign(x) * 0.17, 0.118, -0.03], [0.034, 0.046, 0.046]);
    return blendMin(ball(x, y, z), ear(x, y, z), 0.01);
  };
  const hollow = ellipsoid(middle, [size[0] - 0.026, size[1] - 0.026, size[2] - 0.026]);
  const window: Field = (x, y, z) =>
    Math.max(
      ((Math.abs(x) / wide) ** 2.6 + (Math.abs(y - level) / high) ** 2.6) ** (1 / 2.6) * high -
        high,
      0.02 - z,
    );
  const shell: Field = (x, y, z) =>
    blendMax(blendMax(dome(x, y, z), -hollow(x, y, z), 0.004), -window(x, y, z), 0.008);
  const box = [at(-0.22, -0.05, -0.21), at(0.22, 0.35, 0.21)] as const;
  addSolid(put, 'head', 'hard', shell, box, {
    ...{
      cell: 0.0115,
      triangles: child ? 800 : old ? 900 : 720,
      deep: 0.3,
      pale: 0,
      size: 0.008,
      color: (p) => (hollow(p.x, p.y, p.z) < 0.01 ? TONE.sleeve : TONE.helmet),
    },
  });
  const off = level - middle[1];
  const pane = Array.from({ length: 7 }, (_, row) =>
    Array.from({ length: 11 }, (_, i) =>
      ahead(size, middle, (i / 10 - 0.5) * 2.1, off + high * 1.05 - row * high * 0.35, -0.006),
    ),
  );
  bin.addTo('head', 'glass', gridSurface(pane), WHITE);
  // The seal around the opening.
  const count = 22;
  const seal = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const [c, n] = [Math.cos(angle), Math.sin(angle)];
    const k = (Math.abs(c) ** 2.6 + Math.abs(n) ** 2.6) ** (-1 / 2.6);
    const [x, up] = [c * k * wide, off + n * k * high];
    const narrow = Math.sqrt(1 - (up / size[1]) ** 2);
    return ahead(size, middle, Math.asin(Math.min(1, x / (size[0] * narrow))), up, -0.002);
  });
  bin.addTo('head', 'hard', rope(seal, isLow ? 0.0125 : 0.0095, 5, true), TONE.strap);
  const line = Array.from({ length: 9 }, (_, i) =>
    ahead(
      size,
      middle,
      (i / 8 - 0.5) * 1.1,
      off + (isLow ? 0.014 - high : high - 0.008),
      isLow ? 0 : -0.01,
    ),
  );
  bin.addTo('head', 'glow', rope(line, isLow ? 0.007 : 0.006, 5), WHITE);
  if (!child) return;
  // A lamp on a short mast shows where a child is, also behind a stone.
  bin.addTo(
    'head',
    'canvas',
    rope([at(0, 0.305, -0.03), at(0, 0.365, -0.035)], 0.008, 5),
    TONE.ochre,
  );
  addSolid(
    put,
    'head',
    'glow',
    ellipsoid([0, 0.385, -0.036], [0.034, 0.034, 0.034]),
    [at(-0.05, 0.33, -0.09), at(0.05, 0.44, 0.02)],
    { cell: 0.014, triangles: 60, color: WHITE },
  );
}

/** A plain head for behind a pane: brow, nose, cheeks, eyes, hair, and with the years a beard. */
export function addHead(put: Put, cut: Cut): void {
  const { child, old } = cut;
  const [size, up, forward] = shapeOf(cut).head;
  /** Everything is drawn at one size, and then moved to where the helmet has room for it. */
  const moved = (form: Field): Field => {
    return (x, y, z) => form(x / size, (y - up) / size, (z - forward) / size) * size;
  };
  const to = (x: number, y: number, z: number): Vector3 =>
    at(x * size, y * size + up, z * size + forward);
  const { bin } = put;
  const skull = ellipsoid([0, 0.17, -0.012], [0.08, 0.092, 0.092]);
  const jaw = ellipsoid([0, 0.118, 0.018], child ? [0.064, 0.05, 0.06] : [0.06, 0.06, 0.06]);
  const nose = ellipsoid([0, 0.138, 0.084], child ? [0.011, 0.011, 0.013] : [0.014, 0.022, 0.02]);
  const sockets = (x: number, y: number, z: number): number =>
    ellipsoid([Math.sign(x) * 0.032, 0.157, 0.088], [0.02, 0.013, 0.018])(x, y, z);
  const neck: Field = (x, y, z) => Math.max(Math.hypot(x, z + 0.01) - 0.055, y - 0.12, 0 - y);
  const face: Field = (x, y, z) => {
    let d = blendMin(skull(x, y, z), jaw(x, y, z), 0.04);
    d = blendMax(d, -sockets(x, y, z), 0.014);
    d = blendMin(d, nose(x, y, z), 0.014);
    return blendMin(d, neck(x, y, z), 0.02);
  };
  addSolid(put, 'head', 'skin', moved(face), [to(-0.11, 0.01, -0.13), to(0.11, 0.28, 0.13)], {
    ...{
      cell: 0.0095,
      triangles: child ? 480 : 560,
      color: WHITE,
      deep: 0.45,
      pale: 0,
      size: 0.012,
    },
    keep: (p) => p.z > -0.03 + forward,
  });
  for (const x of [-0.031, 0.031])
    bin.addTo(
      'head',
      'fittings',
      button(to(x, 0.155, 0.068), at(x * 3, 0, 1), 0.0095 * size, 0.006, 8),
      TONE.visor,
    );
  const hair: Field = (x, y, z) => {
    const cap = ellipsoid([0, 0.178, -0.02], [0.092, 0.1, 0.1])(x, y, z);
    const line =
      0.205 - 0.055 * Math.min(1, Math.max(0, -z + 0.05) / 0.06) + 0.006 * Math.sin(x * 60);
    return blendMax(cap, line - y - (z < -0.01 ? 0.09 : 0), 0.012);
  };
  addSolid(put, 'head', 'hair', moved(hair), [to(-0.11, 0.05, -0.14), to(0.11, 0.3, 0.1)], {
    ...{
      cell: 0.0115,
      triangles: child ? 220 : 240,
      color: WHITE,
      deep: 0.5,
      pale: 0,
      size: 0.014,
    },
    keep: (p) => p.z > -0.08,
  });
  for (const x of [-1, 1])
    bin.addTo(
      'head',
      'hair',
      rope(
        [to(x * 0.016, 0.172, 0.08), to(x * 0.034, 0.177, 0.077), to(x * 0.054, 0.17, 0.062)],
        (child ? 0.0055 : old ? 0.0065 : 0.008) * size,
        5,
      ),
      WHITE,
    );
  if (!old) {
    const lips = [to(-0.022, 0.107, 0.069), to(0, 0.104, 0.078), to(0.022, 0.107, 0.069)];
    bin.addTo('head', 'skin', rope(lips, 0.0068 * size, 5), LIPS);
    return;
  }
  const beard: Field = (x, y, z) => {
    const full = ellipsoid([0, 0.092, 0.03], [0.071, 0.06, 0.068])(x, y, z);
    const mouth = block([0, 0.117, 0.1], [0.02, 0.005, 0.03], 0.004)(x, y, z);
    return blendMax(blendMax(full, -mouth, 0.006), y - 0.128 - 0.6 * Math.abs(x), 0.01);
  };
  addSolid(put, 'head', 'hair', beard, [at(-0.1, 0.01, -0.05), at(0.1, 0.2, 0.12)], {
    ...{ cell: 0.01, triangles: 260, color: WHITE, deep: 0.5, pale: 0, size: 0.012 },
  });
}
