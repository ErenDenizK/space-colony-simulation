import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { clamp01, gridSurface, lerp, rope, smoothstep } from '../../objects/src/kit/shapes';
import { cast } from '../../objects/src/objects/person/mesher';
import {
  blendMax,
  blendMin,
  capsule,
  ellipsoid,
  type Field,
  leave,
} from '../../objects/src/objects/person/sculpt';
import type { Body } from './body';
import { depthOf, gray } from './cloth';
import { beardOf, hairOf, type HairStyle } from './hair';

/**
 * A head drawn at the size of the crew in their suits: the chin 5 cm above the origin, the top at
 * 27 cm, and the face toward +z. The frame of the head then moves and scales it.
 */
export interface Look {
  hair: HairStyle;
  beard?: number;
  /** Where the eyes look: sideways and up, as a share of the way ahead. */
  gaze: readonly [number, number];
  /** Rise of the corners of the mouth: below 0 is weary, 1 a real smile. */
  smile: number;
  /** 0 is a lowered lid, 1 a wide open eye. */
  open?: number;
  /** Above 0 the inner ends of the brows rise, as they do with worry. */
  worry?: number;
  glasses?: boolean;
}

/** Undyed wool. */
const CAP = new Color(0x8d7f6c);

/** Where the skull sits on the neck. */
export const PIVOT = new Vector3(0, 0.095, -0.015);

export type Put = (group: string, geometry: BufferGeometry, paint: Paint) => void;
type Paint = Color | ((position: Vector3, normal: Vector3, index: number) => Color);

interface Plan {
  eye: { x: number; y: number; z: number; radius: number };
  mouth: number;
  /** Height of the tip of the nose. */
  tip: number;
  skull: Field;
}

function planOf({ young, old, jaw }: Body): Plan {
  const chinUp = lerp(0.0725, 0.084, young) - 0.0075 * jaw;
  const eye = {
    x: lerp(0.0322, 0.0345, young),
    y: lerp(0.1565, 0.1435, young),
    z: lerp(0.0655, 0.0652, young),
    // Eyes are nearly grown at five, in a face that is not.
    radius: lerp(0.0162, 0.0194, young),
  };
  const cranium = ellipsoid([0, 0.188, -0.012], [lerp(0.0755, 0.079, young), 0.086, 0.093]);
  const front = ellipsoid(
    [0, lerp(0.128, 0.137, young), 0.018],
    [0.0545 + jaw * 0.0095 + young * 0.0095, lerp(0.079, 0.07, young), 0.066],
  );
  const chin = ellipsoid(
    [0, chinUp, lerp(0.05, 0.046, young)],
    [0.015 + jaw * 0.016 + young * 0.004, 0.018, 0.0225],
  );
  const jaws = [-1, 1].map((s) =>
    capsule(
      [s * (0.0345 + jaw * 0.0175 + young * 0.0075), lerp(0.104, 0.11, young), 0],
      [s * (0.014 + jaw * 0.009), chinUp + 0.003, 0.042],
      0.0165 + young * 0.002 + old * 0.0012,
    ),
  );
  const cheeks = [-1, 1].map((s) =>
    ellipsoid(
      [s * lerp(0.038, 0.037, young), lerp(0.13, 0.116, young) - 0.005 * old, 0.049],
      [0.024 + young * 0.004, 0.02 + young * 0.005, 0.0215 + young * 0.002 - old * 0.002],
    ),
  );
  const brow = capsule([-0.032, 0.179, 0.0615], [0.032, 0.179, 0.0615], 0.0095 + jaw * 0.003);
  const tip = lerp(0.1305, 0.1235, young) - old * 0.003;
  const nose = capsule(
    [0, lerp(0.168, 0.15, young), lerp(0.079, 0.0815, young)],
    [0, tip, lerp(0.0965, 0.0915, young) + jaw * 0.0015 + old * 0.002],
    lerp(0.0062, 0.005, young),
    0.0088 + jaw * 0.0016 - young * 0.0018,
  );
  const wings = [-1, 1].map((s) =>
    ellipsoid([s * (0.0086 + jaw * 0.0037), tip - 0.003, 0.0865], [0.0074, 0.0066, 0.009]),
  );
  const mouth = lerp(0.0995, 0.1015, young) - 0.002 * jaw;
  const muzzle = ellipsoid([0, mouth, 0.066], [0.026, 0.02, 0.0205]);
  const sockets = [-1, 1].map((s) =>
    ellipsoid(
      [s * eye.x, eye.y + 0.001, 0.0915],
      [0.021 + 0.001 * young, 0.014 + 0.002 * young, 0.0165],
    ),
  );
  const grown = 1 - 0.75 * young;
  return {
    eye,
    mouth,
    tip,
    skull: (x, y, z) => {
      let d = blendMin(cranium(x, y, z), front(x, y, z), 0.04);
      if (d > 0.08) return d - 0.02;
      d = blendMin(d, chin(x, y, z), 0.034);
      for (const form of jaws) d = blendMin(d, form(x, y, z), 0.03);
      for (const form of cheeks) d = blendMin(d, form(x, y, z), 0.026);
      d = blendMin(d, brow(x, y, z) + 0.004 * (1 - grown), 0.022);
      d = blendMin(d, muzzle(x, y, z), 0.022);
      for (const form of sockets) d = blendMax(d, -form(x, y, z), 0.012);
      d = blendMin(d, nose(x, y, z), 0.012);
      for (const form of wings) d = blendMin(d, form(x, y, z), 0.007);
      return d;
    },
  };
}

function earsOn(skull: Field): Field {
  const ears = [-1, 1].map((s) => ({
    lobe: ellipsoid([s * 0.0795, 0.146, -0.012], [0.0085, 0.029, 0.0175]),
    bowl: ellipsoid([s * 0.0895, 0.149, -0.008], [0.0085, 0.017, 0.0095]),
  }));
  return (x, y, z) => {
    let d = skull(x, y, z);
    if (Math.abs(x) < 0.05 || d > 0.06) return d;
    for (const { lobe, bowl } of ears)
      d = blendMin(d, blendMax(lobe(x, y, z), -bowl(x, y, z), 0.004), 0.005);
    return d;
  };
}

/** The point of the face that lies straight behind a place on a drawing of it. */
function onSkin(skull: Field, x: number, y: number, lift: number): Vector3 {
  const start = new Vector3(x * 0.6, y, 0.02);
  return leave(skull, start, new Vector3(x * 0.4, 0, 0.06).normalize(), 0.12).add(
    new Vector3(0, 0, lift),
  );
}

const box = (low: [number, number, number], high: [number, number, number]) =>
  [new Vector3(...low), new Vector3(...high)] as const;

/**
 * Adds a head. `throat` is the place, in the space of the drawing, where the neck comes out of the
 * clothes, and `covered` tells what the clothes hide.
 */
export function addHead(
  bin: Put,
  body: Body,
  look: Look,
  frame: Matrix4,
  throat: Vector3,
  covered: Field,
): void {
  const place = frame.clone().multiply(new Matrix4().makeTranslation(-PIVOT.x, -PIVOT.y, -PIVOT.z));
  const back = place.clone().invert();
  const [p, n] = [new Vector3(), new Vector3()];
  const put: Put = (group, geometry, paint) => {
    geometry.applyMatrix4(place);
    if (paint instanceof Color) return bin(group, geometry, paint);
    bin(group, geometry, (position, normal, index) =>
      paint(p.copy(position).applyMatrix4(back), n.copy(normal).transformDirection(back), index),
    );
  };
  const plan = planOf(body);
  const { skull, eye } = plan;
  const { old, young } = body;
  const grown = 1 - young;

  const hair = hairOf(look.hair, skull);
  const beard = look.beard === undefined ? null : beardOf(skull, look.beard);
  const wide = lerp(0.045, 0.053, body.jaw) * lerp(1, 0.86, young);
  const neck = capsule(
    [throat.x, throat.y, throat.z],
    [0, 0.115, -0.018],
    wide * 1.08,
    wide * 0.98,
  );
  const eared = earsOn(skull);
  const skin: Field = (x, y, z) => blendMin(eared(x, y, z), neck(x, y, z), 0.022);
  const world = new Vector3();
  const head = cast(
    skin,
    ...box([-0.105, Math.min(0, throat.y - 0.03), -0.12], [0.105, 0.29, 0.125]),
    {
      cell: 0.0052,
      triangles: 2300,
      keep: ({ x, y, z }) => {
        if (hair(x, y, z) < -0.0025 || (beard && beard(x, y, z) < -0.002)) return false;
        world.set(x, y, z).applyMatrix4(place);
        return covered(world.x, world.y, world.z) > -0.006;
      },
    },
  );
  put('skin', head, (q, normal) => {
    const spot = (cx: number, cy: number, r: number): number =>
      Math.exp(-((Math.abs(q.x) - cx) ** 2 + (q.y - cy) ** 2) / (r * r));
    const ahead = q.z > 0.03 ? 1 : 0;
    const cheek = lerp(0.127, 0.117, young);
    const warm = clamp01(0.8 * spot(0.044, cheek, 0.019) + 0.55 * spot(0, cheek + 0.003, 0.011));
    // Shade gathers around the eyes, and years draw a line from the nose to the mouth.
    const hollow = q.z > 0.05 ? 0.16 * grown * spot(eye.x, eye.y + 0.009, 0.014) : 0;
    const fold = 0.022 + 0.011 * smoothstep(0.128, 0.094, q.y);
    const line =
      q.z > 0.05 && q.y < 0.128 && q.y > 0.09
        ? old * 0.26 * Math.exp(-(((Math.abs(q.x) - fold) / 0.0055) ** 2))
        : 0;
    const bag = q.z > 0.05 ? old * 0.2 * spot(eye.x, eye.y - 0.0155, 0.008) : 0;
    const under = 0.16 * smoothstep(-0.35, -0.95, normal.y);
    // What tells a face from afar: the shade below nose and lip.
    const beneath =
      q.z > 0.05
        ? 0.3 * spot(0.005, plan.tip - 0.0095, 0.007) + 0.15 * spot(0, plan.mouth - 0.013, 0.009)
        : 0;
    // Hair throws a soft shade, and lets the eye lose the line where it starts.
    const near = 0.24 * smoothstep(0.017, 0.002, hair(q.x, q.y, q.z));
    const dark =
      1 -
      clamp01(
        hollow + line + bag + under + beneath + near + 0.35 * depthOf(skin, q, normal, 0.008),
      );
    const blush = 0.75 * warm * ahead;
    return new Color(dark, dark * (1 - 0.2 * blush), dark * (1 - 0.24 * blush));
  });

  const strands = (field: Field) => (q: Vector3, normal: Vector3) =>
    gray(1 - 0.42 * depthOf(field, q, normal, 0.0055) - 0.2 * depthOf(field, q, normal, 0.014));
  const mass = cast(hair, ...box([-0.13, -0.15, -0.18], [0.13, 0.32, 0.125]), {
    cell: 0.0056,
    triangles: look.hair === 'curls' ? 2300 : 1800,
    // The inner side of the shell lies on the skull.
    keep: ({ x, y, z }) => eared(x, y, z) > -0.0006,
  });
  if (look.hair === 'cap')
    put('things', mass, (q, normal) => strands(hair)(q, normal).multiply(CAP));
  else put('hair', mass, strands(hair));
  if (beard)
    put(
      'hair',
      cast(beard, ...box([-0.09, 0.02, -0.02], [0.09, 0.165, 0.13]), {
        cell: 0.0052,
        triangles: 700,
        keep: ({ x, y, z }) => skull(x, y, z) > -0.0025,
      }),
      strands(beard),
    );

  for (const side of [-1, 1] as const) addEye(put, plan, look, side, young);
  const worry = look.worry ?? 0;
  for (const side of [-1, 1]) {
    // One brow a little higher than the other: that is most of a living expression.
    const raise = eye.y + lerp(0.0235, 0.0245, young) + (side === 1 ? 0.0016 : 0);
    const path = (
      [
        [0.013, -0.0012 + 0.0044 * worry],
        [0.021, 0.0012 + 0.0024 * worry],
        [0.03, 0.0026],
        [0.0395, 0.0018 - 0.0014 * worry],
        [0.0485, -0.0036 - 0.0022 * worry],
      ] as const
    ).map(([x, y]) => onSkin(skull, side * x, raise + y, -0.0002));
    const heavy = lerp(0.72, 1.38, body.jaw) * lerp(1, 0.55, young);
    put(
      'hair',
      rope(path, (t) => heavy * (0.0004 + 0.0027 * Math.sin(Math.PI * t ** 0.8) ** 0.7), 6),
      gray(0.86),
    );
  }
  addMouth(put, plan, look, body);
  if (look.glasses) addGlasses(put, plan);
}

/** A ball with an iris, set behind two lids that have an edge and lashes. */
function addEye(put: Put, plan: Plan, look: Look, side: 1 | -1, young: number): void {
  const { eye } = plan;
  const { open = 0.55, gaze } = look;
  const center = new Vector3(side * eye.x, eye.y, eye.z);
  const R = eye.radius;
  const white = new Color(0xcfc5b6);
  const iris = new Color(0x3a2618);
  const rings: readonly (readonly [number, Color])[] = [
    [0, new Color(0x0a0706)],
    [13, new Color(0x0a0706)],
    [13.2, iris],
    [25, iris.clone().multiplyScalar(0.7)],
    [25.4, white.clone().multiplyScalar(0.86)],
    [62, white.clone().multiplyScalar(0.8)],
  ];
  // Both eyes look at the same thing, a few steps away.
  const ahead = new Vector3(gaze[0] - side * 0.02, gaze[1], 1).normalize();
  const right = new Vector3(0, 1, 0).cross(ahead).normalize();
  const up = ahead.clone().cross(right);
  const columns = 10;
  put(
    'things',
    gridSurface(
      rings.map(([degrees]) => {
        const angle = (Math.max(0.01, degrees) * Math.PI) / 180;
        return Array.from({ length: columns + 1 }, (_, i) => {
          const turn = (i / columns) * Math.PI * 2;
          return center
            .clone()
            .addScaledVector(ahead, Math.cos(angle) * R)
            .addScaledVector(right, Math.sin(angle) * Math.cos(turn) * R)
            .addScaledVector(up, Math.sin(angle) * Math.sin(turn) * R);
        });
      }),
      { flip: true },
    ),
    (_position, _normal, index) => rings[Math.floor(index / (columns + 1))]![1],
  );
  // A lamp of the room, mirrored in both eyes alike.
  const glint = center
    .clone()
    .addScaledVector(
      ahead.clone().addScaledVector(right, 0.24).addScaledVector(up, 0.26).normalize(),
      R + 0.0003,
    );
  put(
    'things',
    gridSurface(
      [0, 0.0021].map((radius) =>
        Array.from({ length: 6 }, (_, i) => {
          const turn = (i / 5) * Math.PI * 2;
          return glint
            .clone()
            .addScaledVector(right, Math.cos(turn) * radius)
            .addScaledVector(up, Math.sin(turn) * radius);
        }),
      ),
      { flip: true },
    ),
    new Color(1, 0.96, 0.9),
  );
  const edge = (upper: boolean, lean: number): number => {
    const arch = Math.cos(lean * 1.28) ** 0.8;
    return upper
      ? -0.03 + (0.3 + 0.26 * open + 0.7 * gaze[1]) * arch
      : -0.05 - (0.3 - 0.08 * Math.max(0, look.smile)) * arch;
  };
  const onLid = (lean: number, tilt: number, radius: number): Vector3 =>
    center
      .clone()
      .add(
        new Vector3(
          side * Math.sin(lean) * radius,
          Math.sin(tilt) * Math.cos(lean * 0.55) * radius,
          Math.cos(lean) * Math.cos(tilt) * radius,
        ),
      );
  const steps = 8;
  const leans = Array.from({ length: steps + 1 }, (_, i) => -1.12 + (2.24 * i) / steps);
  for (const upper of [true, false]) {
    const far = upper ? 1.1 : -0.92;
    const rows = [0, 0.06, 0.5, 1].map((share, row) =>
      leans.map((lean) => {
        const from = edge(upper, lean);
        return onLid(
          lean,
          from + (far - from) * share,
          // Lids of children are thin, and nothing hangs below them yet.
          R + (row === 0 ? 0.0002 : (0.0021 - share * 0.0012) * (1 - 0.45 * young)),
        );
      }),
    );
    // The rows run from the edge of the lid outward, so the two lids wind in opposite ways.
    put(
      'skin',
      gridSurface(rows, { flip: upper !== side > 0 }),
      gray(lerp(upper ? 0.86 : 0.95, 0.97, 0.8 * young)),
    );
    if (!upper) continue;
    const lash = leans.map((lean) => onLid(lean, edge(upper, lean), R + 0.0017));
    put(
      'things',
      rope(lash, (t) => 0.00135 * Math.sin(Math.PI * (0.08 + t * 0.84)) ** 0.5, 4),
      new Color(0x1c120d),
    );
  }
}

function addMouth(put: Put, plan: Plan, { smile }: Look, { jaw, young, old }: Body): void {
  const { skull, mouth } = plan;
  const full = lerp(1.05, 0.85, Math.max(jaw * 0.6, old)) * lerp(1, 0.9, young);
  const wide = lerp(0.0225, 0.0255, jaw) * lerp(1, 0.82, young) + 0.0016 * smile;
  const line = (height: (t: number) => number, out: number): Vector3[] =>
    Array.from({ length: 13 }, (_, i) => {
      const t = i / 6 - 1;
      const corner = 0.0032 * smile * t * t + 0.0012 * Math.max(0, t) ** 2;
      return onSkin(skull, t * wide, mouth + corner + height(t), out);
    });
  const taper = (t: number): number => Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
  const lip = (value: number): Color => new Color(value, value * 0.72, value * 0.7);
  put(
    'skin',
    rope(
      line((t) => full * (0.0028 * (1 - t * t) - 0.001 * Math.exp(-((t / 0.16) ** 2))), -0.0012),
      (t) => 0.0005 + 0.0027 * full * taper(t),
      6,
    ),
    lip(0.78),
  );
  put(
    'skin',
    rope(
      line((t) => -0.0036 * full * (1 - t * t), -0.001),
      (t) => 0.0005 + 0.0035 * full * taper(t),
      6,
    ),
    lip(0.9),
  );
  put(
    'skin',
    rope(
      line(() => 0, 0.0009 * full),
      (t) => 0.0005 + 0.0009 * taper(t),
      4,
    ),
    lip(0.3),
  );
}

/** Two round lenses in a thin frame, low on the nose. Only the frame is drawn. */
function addGlasses(put: Put, { eye }: Plan): void {
  const tone = new Color(0x4a3524);
  const y = eye.y - 0.004;
  for (const side of [-1, 1]) {
    const rim = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      const x = eye.x + Math.cos(angle) * 0.021;
      return new Vector3(side * x, y + Math.sin(angle) * 0.0185, 0.0965 - 5.5 * (x - 0.012) ** 2);
    });
    put('things', rope(rim, 0.0014, 4, true), tone);
    const arm = [
      new Vector3(side * (eye.x + 0.0205), y + 0.004, 0.0895),
      new Vector3(side * 0.071, y + 0.006, 0.05),
      new Vector3(side * 0.08, y + 0.004, -0.008),
    ];
    put('things', rope(arm, 0.0013, 4), tone);
  }
  const bridge = [-1, 0, 1].map(
    (t) => new Vector3(t * 0.0118, y + 0.005 + 0.002 * (1 - t * t), 0.0975 + 0.002 * (1 - t * t)),
  );
  put('things', rope(bridge, 0.0014, 4), tone);
}
