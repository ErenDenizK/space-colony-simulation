/** The head of the look `seen`: a face that can be read through clear glass from some steps away. */

import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, type Paint, rope, smoothstep } from '../../kit/shapes';
import { cast } from '../person/mesher';
import { boneIndex, SIZE } from '../person/rig';
import {
  blendMax,
  blendMin,
  capsule,
  closeness,
  ellipsoid,
  type Field,
  leave,
} from '../person/sculpt';
import { hairOf } from '../resident/hair';
import type { Age, Sculpt } from './figure';

/** A head is drawn with the chin near 0.07 and the crown near 0.27, and looks along +z. */
interface Face {
  /** 1 is five years old, and 1 is eighty. */
  young: number;
  old: number;
  /** Size in the helmet, and height of the chin above the collar. */
  size: number;
  chin: number;
  neck: number;
  eye: { x: number; y: number; z: number; radius: number; open: number };
  mouth: number;
  tip: number;
  smile: number;
}

const FACES: Record<Age, Face> = {
  grown: {
    ...{ young: 0, old: 0.12, size: 1.05, chin: 0.075, neck: 0.049, mouth: 0.1, tip: 0.1295 },
    ...{ smile: 0.7, eye: { x: 0.0325, y: 0.157, z: 0.064, radius: 0.0182, open: 0.62 } },
  },
  ten: {
    ...{ young: 0.6, old: 0, size: 1.07, chin: 0.074, neck: 0.042, mouth: 0.1005, tip: 0.126 },
    ...{ smile: 0.7, eye: { x: 0.0335, y: 0.149, z: 0.063, radius: 0.0202, open: 0.8 } },
  },
  five: {
    ...{ young: 1, old: 0, size: 1.12, chin: 0.066, neck: 0.041, mouth: 0.1015, tip: 0.1225 },
    ...{ smile: 0.8, eye: { x: 0.0345, y: 0.1435, z: 0.0625, radius: 0.0222, open: 0.95 } },
  },
  old: {
    ...{ young: 0, old: 1, size: 1.05, chin: 0.072, neck: 0.041, mouth: 0.098, tip: 0.1265 },
    ...{ smile: 0.5, eye: { x: 0.032, y: 0.156, z: 0.0635, radius: 0.0172, open: 0.4 } },
  },
};

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const gray = (value: number): Color => new Color(value, value, value);
const pair = (form: (side: 1 | -1) => Field): readonly Field[] => [form(-1), form(1)];

function skullOf({ young, old, eye, mouth, tip }: Face): Field {
  const chin = lerp(0.071, 0.083, young);
  const cranium = ellipsoid([0, 0.187, -0.012], [lerp(0.0755, 0.08, young), 0.086, 0.093]);
  const front = ellipsoid(
    [0, lerp(0.128, 0.136, young), 0.018],
    [lerp(0.058, 0.068, young), lerp(0.079, 0.071, young), 0.066],
  );
  const point = ellipsoid([0, chin, 0.049], [lerp(0.022, 0.02, young), 0.018, 0.0225]);
  const jaws = pair((s) =>
    capsule(
      [s * lerp(0.0435, 0.044, young), lerp(0.103, 0.11, young), 0],
      [s * 0.018, chin + 0.003, 0.042],
      0.0165 + young * 0.003,
    ),
  );
  const cheeks = pair((s) =>
    ellipsoid(
      [s * 0.039, lerp(0.13, 0.115, young) - 0.006 * old, 0.048],
      [0.024 + young * 0.006, 0.02 + young * 0.007, 0.0215 + young * 0.003 - old * 0.003],
    ),
  );
  const brow = capsule([-0.032, 0.181, 0.061], [0.032, 0.181, 0.061], 0.011 + old * 0.002);
  const nose = capsule(
    [0, lerp(0.167, 0.148, young), lerp(0.079, 0.081, young)],
    [0, tip, lerp(0.0985, 0.0915, young) + old * 0.003],
    lerp(0.0064, 0.0052, young),
    lerp(0.0102, 0.0084, young) + old * 0.0012,
  );
  const wings = pair((s) =>
    ellipsoid([s * lerp(0.0112, 0.0092, young), tip - 0.003, 0.0865], [0.0076, 0.0068, 0.009]),
  );
  const muzzle = ellipsoid([0, mouth, 0.066], [0.026, 0.02, 0.0205]);
  const sockets = pair((s) =>
    ellipsoid([s * eye.x, eye.y + 0.001, 0.0925], [0.0225, eye.radius * 0.87, 0.0175]),
  );
  // Years draw a fold from the nose to beside the mouth, deep enough to throw a shade.
  const folds = pair((s) => capsule([s * 0.021, 0.123, 0.09], [s * 0.034, 0.088, 0.071], 0.004));
  const ears = pair((s) => ellipsoid([s * 0.0805, 0.146, -0.01], [0.009, 0.03, 0.0185]));
  const bowls = pair((s) => ellipsoid([s * 0.0915, 0.149, -0.005], [0.0085, 0.018, 0.0105]));
  return (x, y, z) => {
    let d = blendMin(cranium(x, y, z), front(x, y, z), 0.04);
    if (d > 0.08) return d - 0.02;
    d = blendMin(d, point(x, y, z), 0.034);
    for (const form of jaws) d = blendMin(d, form(x, y, z), 0.03);
    for (const form of cheeks) d = blendMin(d, form(x, y, z), 0.026);
    d = blendMin(d, brow(x, y, z) + 0.003 * young, 0.022);
    d = blendMin(d, muzzle(x, y, z), 0.022);
    for (const form of sockets) d = blendMax(d, -form(x, y, z), 0.012);
    d = blendMin(d, nose(x, y, z), 0.012);
    for (const form of wings) d = blendMin(d, form(x, y, z), 0.007);
    if (old > 0.5) for (const form of folds) d = blendMax(d, -form(x, y, z), 0.009);
    if (Math.abs(x) > 0.05)
      ears.forEach((ear, i) => {
        d = blendMin(d, blendMax(ear(x, y, z), -bowls[i]!(x, y, z), 0.004), 0.005);
      });
    return d;
  };
}

const join =
  (k: number, ...fields: readonly Field[]): Field =>
  (x, y, z) =>
    fields.slice(1).reduce((d, field) => blendMin(d, field(x, y, z), k), fields[0]!(x, y, z));

function hairFor(age: Age, skull: Field): Field {
  if (age === 'five')
    return join(
      0.008,
      hairOf('tousled', skull),
      ...pair((s) => ellipsoid([s * 0.101, 0.205, -0.028], [0.025, 0.033, 0.029])),
    );
  if (age === 'ten')
    return join(
      0.012,
      hairOf('tousled', skull),
      capsule([0, 0.225, -0.112], [0, 0.125, -0.113], 0.0235, 0.012),
    );
  if (age === 'old') return hairOf('curls', skull);
  // Half long and combed back behind the ears, as both women and men wear it.
  return join(0.02, hairOf('swept', skull), ellipsoid([0, 0.135, -0.062], [0.085, 0.072, 0.046]));
}

type Put = (group: string, geometry: BufferGeometry, paint: Paint) => void;

/** The point of the face that lies straight behind a place on a drawing of it. */
const onSkin = (skull: Field, x: number, y: number, lift: number): Vector3 =>
  leave(skull, at(x * 0.6, y, 0.02), at(x * 0.4, 0, 0.06).normalize(), 0.12).add(at(0, 0, lift));

/** Adds head, hair, and neck on the bone that nods inside the helmet. */
export function addHead({ bin, rest, age }: Sculpt): void {
  const face = FACES[age];
  const { size, eye, young, old, mouth, tip } = face;
  // From the drawing into the space of the bone, which sits above the collar.
  const local = new Matrix4()
    .makeTranslation(0, face.chin - SIZE.napeUp - size * lerp(0.053, 0.065, young), 0.004)
    .scale(at(size, size, size));
  const place = rest.skull.clone().multiply(local);
  const back = place.clone().invert();
  const [p, n] = [new Vector3(), new Vector3()];
  const inDrawing =
    (paint: Paint): Paint =>
    (position, normal, index) =>
      paint instanceof Color
        ? paint
        : paint(
            p.copy(position).applyMatrix4(back),
            n.copy(normal).transformDirection(back),
            index,
          );
  const put: Put = (group, geometry, paint) => {
    bin.add(group, geometry.applyMatrix4(place), inDrawing(paint), 'skull');
  };

  const skull = skullOf(face);
  const hair = hairFor(age, skull);
  const collar = new Matrix4().copy(back).multiply(rest.head);
  const foot = at(0, 0.005, -0.012).applyMatrix4(collar);
  const wide = face.neck / size;
  const neck = capsule([foot.x, foot.y, foot.z], [0, 0.112, -0.02], wide * 1.1, wide);
  const skin: Field = (x, y, z) => blendMin(skull(x, y, z), neck(x, y, z), 0.02);
  const child = young > 0;
  const head = cast(skin, at(-0.105, foot.y, -0.12), at(0.105, 0.29, 0.125), {
    ...{ cell: 0.0054, triangles: child ? 2000 : 2400 },
    keep: ({ x, y, z }) => hair(x, y, z) > -0.0025 && y > foot.y + 0.006,
  });
  const toHead = rest.head.clone().invert();
  const q = new Vector3();
  bin.add(
    'skin',
    head.applyMatrix4(place),
    inDrawing((point, normal) => {
      const spot = (x: number, y: number, r: number): number =>
        Math.exp(-((Math.abs(point.x) - x) ** 2 + (point.y - y) ** 2) / (r * r));
      const ahead = point.z > 0.045 ? 1 : 0;
      const cheek = lerp(0.126, 0.117, young);
      const blush = ahead * (0.75 * spot(0.043, cheek, 0.019) + 0.5 * spot(0, tip, 0.011));
      const fold = 0.021 + 0.013 * smoothstep(0.124, 0.09, point.y);
      const line =
        point.y < 0.126 && point.y > 0.086
          ? old * 0.4 * Math.exp(-(((Math.abs(point.x) - fold) / 0.005) ** 2))
          : 0;
      const shade =
        ahead *
          ((1 - young) * 0.16 * spot(eye.x, eye.y + 0.01, 0.014) +
            lerp(0.28, 0.1, young) * spot(0.005, tip - 0.011, 0.007) +
            0.14 * spot(0, mouth - 0.014, 0.009) +
            old * 0.26 * spot(eye.x, eye.y - 0.017, 0.008) +
            line) +
        // Hair throws a soft shade on the forehead and the neck.
        0.24 * smoothstep(0.016, 0.002, hair(point.x, point.y, point.z)) +
        0.15 * smoothstep(-0.35, -0.95, normal.y) +
        0.3 * closeness(skin, point, normal, 0.009);
      const light = 1 - clamp01(shade);
      return new Color(light, light * (1 - 0.18 * blush), light * (1 - 0.22 * blush));
    }),
    (point) => {
      const share = smoothstep(0.02, 0.075, q.copy(point).applyMatrix4(toHead).y);
      return [
        [boneIndex('head'), 1 - share],
        [boneIndex('skull'), share],
      ];
    },
  );
  put(
    'hair',
    cast(hair, at(-0.14, 0.02, -0.17), at(0.14, 0.32, 0.125), {
      ...{ cell: 0.006, triangles: child ? 1500 : 1900 },
      keep: ({ x, y, z }) => skull(x, y, z) > -0.0006,
    }),
    (point, normal) =>
      gray(
        1 -
          0.4 * closeness(hair, point, normal, 0.006) -
          0.2 * closeness(hair, point, normal, 0.016),
      ),
  );

  for (const side of [-1, 1] as const) {
    addEye(put, face, side);
    const raise = eye.y + eye.radius * 1.1 + 0.005 + (side === 1 ? 0.001 : 0);
    const path = [
      [0.0125, -0.0016],
      [0.022, 0.0012],
      [0.0325, 0.0026],
      [0.042, 0.001],
      [0.0495, -0.004],
    ].map(([x, y]) => onSkin(skull, side * x!, raise + y!, 0));
    const heavy = lerp(1, 0.6, young) * (1 + 0.35 * old);
    put(
      'hair',
      rope(path, (t) => heavy * (0.0006 + 0.003 * Math.sin(Math.PI * t ** 0.8) ** 0.7), 5),
      gray(lerp(0.75, 0.9, old)),
    );
  }
  addMouth(put, skull, face);
  if (age === 'old') addGlasses(put, face);
  addCollarCloth({ bin }, wide * size);
}

const WHITE_OF_EYE = new Color(0xe2dcd0);
const IRIS = new Color(0x3a2415);

/** A ball with an iris, behind two lids with a dark edge. */
function addEye(put: Put, { eye, young, smile }: Face, side: 1 | -1): void {
  const center = at(side * eye.x, eye.y, eye.z);
  const R = eye.radius;
  // Iris and white are two pieces with a hard edge between them, which stays when a figure is made
  // plainer from some steps away. The dark of an eye is what tells where somebody looks.
  const rim = lerp(29, 31, young);
  const discs: readonly (readonly (readonly [number, Color])[])[] = [
    [
      [0.01, new Color(0x0a0706)],
      [15, new Color(0x120b07)],
      [rim, IRIS],
    ],
    [
      [rim, WHITE_OF_EYE],
      [66, WHITE_OF_EYE.clone().multiplyScalar(0.8)],
    ],
  ];
  const ahead = at(-side * 0.02, -0.03, 1).normalize();
  const right = at(0, 1, 0).cross(ahead).normalize();
  const up = ahead.clone().cross(right);
  const columns = 10;
  const around = (degrees: number, turn: number, radius: number): Vector3 => {
    const angle = (degrees * Math.PI) / 180;
    return center
      .clone()
      .addScaledVector(ahead, Math.cos(angle) * radius)
      .addScaledVector(right, Math.sin(angle) * Math.cos(turn) * radius)
      .addScaledVector(up, Math.sin(angle) * Math.sin(turn) * radius);
  };
  for (const rings of discs)
    put(
      'inside',
      gridSurface(
        rings.map(([degrees]) =>
          Array.from({ length: columns + 1 }, (_, i) =>
            around(degrees, (i / columns) * Math.PI * 2, R),
          ),
        ),
        { flip: true },
      ),
      (_position, _normal, index) => rings[Math.floor(index / (columns + 1))]![1],
    );
  const edge = (upper: boolean, lean: number): number => {
    const arch = Math.cos(lean * 1.28) ** 0.8;
    return upper ? -0.03 + (0.3 + 0.26 * eye.open) * arch : -0.05 - (0.33 - 0.09 * smile) * arch;
  };
  const onLid = (lean: number, tilt: number, radius: number): Vector3 =>
    center
      .clone()
      .add(
        at(
          side * Math.sin(lean) * radius,
          Math.sin(tilt) * Math.cos(lean * 0.55) * radius,
          Math.cos(lean) * Math.cos(tilt) * radius,
        ),
      );
  const steps = 7;
  const leans = Array.from({ length: steps + 1 }, (_, i) => -1.12 + (2.24 * i) / steps);
  for (const upper of [true, false]) {
    const far = upper ? 1.1 : -0.92;
    const rows = [0, 0.08, 1].map((share, row) =>
      leans.map((lean) => {
        const from = edge(upper, lean);
        return onLid(
          lean,
          from + (far - from) * share,
          R + (row === 0 ? 0.0002 : 0.0019 - share * 0.001),
        );
      }),
    );
    put('skin', gridSurface(rows, { flip: upper !== side > 0 }), gray(upper ? 0.84 : 0.95));
    if (!upper) continue;
    const lash = leans.map((lean) => onLid(lean, edge(upper, lean), R + 0.0016));
    put(
      'inside',
      rope(lash, (t) => 0.0017 * Math.sin(Math.PI * (0.08 + t * 0.84)) ** 0.5, 4),
      new Color(0x1c120d),
    );
  }
}

function addMouth(put: Put, skull: Field, { mouth, smile, young, old }: Face): void {
  const full = lerp(1.08, 0.75, old) * lerp(1, 0.9, young);
  const wide = lerp(0.0255, 0.0225, young) + 0.002 * smile;
  const line = (height: (t: number) => number, out: number): Vector3[] =>
    Array.from({ length: 9 }, (_, i) => {
      const t = i / 4 - 1;
      return onSkin(skull, t * wide, mouth + 0.0045 * smile * t * t + height(t), out);
    });
  const taper = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  const lip = (value: number): Color => new Color(value, value * 0.64, value * 0.62);
  const parts = [
    [(t: number) => 0.0027 * full * (1 - t * t), -0.0011, 0.0028 * full, 5, lip(0.8)],
    [(t: number) => -0.0037 * full * (1 - t * t), -0.0009, 0.0036 * full, 5, lip(0.92)],
    [() => 0, 0.001 * full, 0.0011, 4, lip(0.26)],
  ] as const;
  for (const [height, out, thick, sides, paint] of parts)
    put(
      'skin',
      rope(line(height, out), (t) => 0.0005 + thick * taper(t), sides),
      paint,
    );
}

/** Round lenses in a thin frame, low on the nose. Only the frame is drawn. */
function addGlasses(put: Put, { eye }: Face): void {
  const tone = new Color(0x3a2a1c);
  const y = eye.y - 0.004;
  for (const side of [-1, 1]) {
    const rim = Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      const x = eye.x + Math.cos(angle) * 0.0225;
      return at(side * x, y + Math.sin(angle) * 0.0195, 0.0985 - 5.5 * (x - 0.012) ** 2);
    });
    put('inside', rope(rim, 0.0017, 4, true), tone);
    const arm = [
      at(side * (eye.x + 0.022), y + 0.004, 0.0895),
      at(side * 0.073, y + 0.006, 0.05),
      at(side * 0.082, y + 0.004, -0.008),
    ];
    put('inside', rope(arm, 0.0015, 4), tone);
  }
  const bridge = [-1, 0, 1].map((t) => at(t * 0.0105, y + 0.005, 0.0995 - 0.001 * t * t));
  put('inside', rope(bridge, 0.0017, 4), tone);
}

/** Pale knit that closes the collar around the neck and throws the light of the lamp at the face. */
function addCollarCloth({ bin }: Pick<Sculpt, 'bin'>, neck: number): void {
  const heights = [0.01, 0.017, 0.021, 0.04, 0.046, 0.04];
  const radii = [0.104, 0.085, neck + 0.014, neck + 0.0125, neck + 0.007, neck];
  const sides = 20;
  const rows = heights.map((y, row) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const back = -0.012 * smoothstep(0, 2, row);
      return at(Math.sin(angle) * radii[row]!, y, Math.cos(angle) * radii[row]! + back);
    }),
  );
  bin.addTo('head', 'canvas', gridSurface(rows, { closed: true }), PALETTE.linen);
}
