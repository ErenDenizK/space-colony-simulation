import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { button, clamp01, gridSurface, lerp, rope, smoothstep } from '../../objects/src/kit/shapes';
import { cast } from '../../objects/src/objects/person/mesher';
import {
  blendMax,
  blendMin,
  capsule,
  type Crease,
  creases,
  type Field,
  inFrame,
  leave,
  slopeAt,
} from '../../objects/src/objects/person/sculpt';
import { type Pinch, sewn, swell } from '../../objects/src/objects/person/tube';
import { type Body, type Frames, fullOf, type Side, SIDES, signOf } from './body';
import {
  bunched,
  folded,
  gathered,
  gray,
  type Place,
  type Section,
  stack,
  tube,
  type Tube,
} from './cloth';

/** What people wear at home. All of it came in the same crates as the house: soft, plain, and warm. */
export interface Outfit {
  top: 'sweater' | 'shirt' | 'vest' | 'cardigan' | 'tunic' | 'coat';
  neck: 'crew' | 'roll' | 'shirt' | 'scarf';
  /** Share of the forearm that the sleeve leaves bare. */
  bare?: number;
  /** Dungarees: the trousers go on up to the chest. */
  bib?: boolean;
  apron?: boolean;
}

export type Put = (group: string, geometry: BufferGeometry, paint: Paint) => void;
type Paint = Color | ((position: Vector3, normal: Vector3, index: number) => Color);

export interface Dressed {
  /** All cloth, which hides the skin below it. */
  covered: Field;
}

const LINEN = shade(PALETTE.linen, 0.86);
const WOOL = new Color(0x8a4a38);
const FELT = new Color(0x75675a);
const SOLE = new Color(0x40382f);

/** Folds that run from where cloth is caught to where it hangs free, on front and back. */
function restingFolds(body: Body): Field {
  const [w, s] = [body.waist[0] + 0.012, body.shoulderUp];
  const deep = body.waist[1] + 0.016;
  const list: Crease[] = [];
  const add = (
    from: readonly [number, number],
    to: readonly [number, number],
    z: number,
    depth: number,
    width: number,
  ): void => {
    list.push({
      from: [from[0] * w, from[1] * s, z],
      to: [to[0] * w, to[1] * s, z],
      depth,
      width,
    });
  };
  for (const z of [deep, -deep]) {
    add([0.95, 0.72], [0.3, 0.38], z, 0.012, 0.016);
    add([-0.95, 0.7], [-0.4, 0.3], z, 0.0105, 0.016);
    add([1.02, 0.3], [0.35, 0.12], z, 0.0115, 0.015);
    add([-1.02, 0.22], [-0.25, 0.08], z, 0.012, 0.015);
    add([-1.0, 0.44], [-0.62, 0.2], z, 0.008, 0.013);
  }
  return creases(list);
}

interface Legs {
  field: Field;
  /** Way from the hip along the nearer leg, in meters. */
  along: Field;
  seated: boolean;
}

interface TrunkShape {
  /** Room between body and cloth, in meters. */
  loose: number;
  /** Lower edge in the space of the pelvis. */
  hem: number;
  /** How much wider the hem is than the hips. */
  flare?: number;
  /** Heights of the seams of a quilt in the space of the chest, and how far it swells between them. */
  quilt?: { pinches: readonly Pinch[]; height: number };
  folds?: number;
}

/** Cloth around chest and hips, from the neck to its hem. */
function trunk(body: Body, frames: Frames, legs: Legs, shape: TrunkShape): Field {
  const { loose: g, hem, flare = 0, quilt, folds = 1 } = shape;
  const { shoulderUp: s, neckUp: n, shoulderHalf: h, waist, chest, hips, belly = 0 } = body;
  const neck = 0.05 * body.head * lerp(1, 0.9, body.young) + g * 0.5;
  const upper: Section[] = [
    [-0.05, waist[0] + g, waist[1] + g, belly],
    [0.02, waist[0] + g, waist[1] + g, belly],
    [
      0.36 * s,
      lerp(waist[0], chest[0], 0.6) + g,
      lerp(waist[1], chest[1], 0.7) + g,
      0.003 + 0.6 * belly,
    ],
    [0.7 * s, chest[0] + g, chest[1] + g, 0.004],
    [0.88 * s, lerp(chest[0], h, 0.65) + g * 0.8, chest[1] * 0.93 + g, -0.002],
    [s, h * 0.86 + g * 0.6, chest[1] * 0.78 + g, -0.007],
    [lerp(s, n, 0.42), h * 0.62 + g * 0.5, chest[1] * 0.62 + g, -0.007],
    [n, neck * 1.08, neck, 0.004],
    [n + 0.03, neck * 0.98, neck * 0.94, 0.009],
  ];
  const across = stack(upper);
  const lines = folds > 0 ? restingFolds(body) : null;
  const top = inFrame(frames.chest, (x, y, z) => {
    let d = across(x, y, z);
    if (d > 0.06) return d;
    if (quilt) d -= swell(y, quilt.pinches, quilt.height);
    if (lines && d < 0.03) d += folds * lines(x, y, z);
    return Math.max(d, y - n - 0.002, -0.045 - y);
  });
  const lower: Section[] = [
    [-0.55, hips[0] + g + flare, hips[1] + g + flare * 0.7],
    [Math.min(-0.09, hem), hips[0] + g + flare * 0.5, hips[1] + g + flare * 0.4],
    [0, hips[0] + g, hips[1] + g],
    [body.waistUp, waist[0] + g, waist[1] + g, belly],
    [body.waistUp + 0.04, waist[0] + g * 0.8, waist[1] + g * 0.8, belly],
  ];
  const below = stack(lower);
  const skirt = inFrame(frames.pelvis, (x, y, z) => {
    let d = below(x, y, z);
    if (d > 0.06) return d;
    // A long hem falls in soft pleats.
    if (hem < -0.12) {
      const down = smoothstep(0, -0.3, y);
      d += 0.008 * down * Math.cos(Math.atan2(x * 0.7, z) * 7 + 1.1);
    }
    if (quilt) d -= swell(y - body.waistUp, quilt.pinches, quilt.height);
    return Math.max(d, y - body.waistUp - 0.045);
  });
  // On a stool, cloth ends where the seat begins, and its long hem lies on the thighs.
  const edge = legs.seated ? Math.max(hem, -0.075 * body.limb) : hem;
  const cut = inFrame(frames.pelvis, (_x, y) => edge - y);
  const covers = hem < (legs.seated ? -0.12 : -0.03);
  const bottom: Field = (x, y, z) => {
    const d = blendMax(skirt(x, y, z), cut(x, y, z), 0.014);
    if (!covers || d > 0.2) return d;
    const over = legs.field(x, y, z) - g * 0.6;
    return blendMin(d, blendMax(over, legs.along(x, y, z) + hem, 0.014), 0.05);
  };
  return (x, y, z) => blendMin(top(x, y, z), bottom(x, y, z), 0.055);
}

interface SleeveShape {
  loose: number;
  /** Station, from the shoulder, at which the sleeve ends. */
  end: number;
  quilt?: { pinches: readonly Pinch[]; height: number };
}

/** A sleeve that is set in from inside the trunk, so that its top is a shoulder line. */
function sleeve(body: Body, frames: Frames, side: Side, shape: SleeveShape) {
  const [shoulder, elbow, wrist] = frames.arm[side];
  const root = new Vector3(
    signOf(side) * body.shoulderHalf * 0.45,
    body.shoulderUp - 0.004,
    -0.006,
  ).applyMatrix4(frames.chest);
  // Up with the shoulder when it is drawn up.
  root.lerp(shoulder, 0.25);
  const line: Tube = tube([root, shoulder, elbow, wrist], 0.05 * body.limb);
  const [, start, bend, last] = line.joints as [number, number, number, number];
  const end = start + shape.end;
  const k = body.limb;
  const g = shape.loose;
  const width = (s: number): number => {
    const t = s - start;
    const upper = lerp(0.053, 0.045, clamp01(t / body.upperArm));
    const lower = lerp(0.045, 0.036, clamp01((s - bend) / (last - bend)));
    return (s < bend ? upper : lower) * k + g;
  };
  const isBare = shape.end < body.upperArm + body.foreArm * 0.8;
  const field: Field = (x, y, z) => {
    const at = line.at(x, y, z);
    if (at.distance > 0.16) return at.distance - 0.08;
    let r = width(at.station);
    if (shape.quilt) r += swell(at.station - start, shape.quilt.pinches, shape.quilt.height);
    else {
      r += bunched(at, bend, 0.0085 * k);
      r += gathered(at.station, end, isBare ? 0.004 : 0.0085 * k, 0.036);
    }
    return blendMax(at.distance - r, at.station - end, 0.008);
  };
  return { field, end, width, line };
}

/** Trousers from the waist to the ankles, loose and straight, with a hem that is turned up. */
function trousers(body: Body, frames: Frames, loose: number): Legs {
  const { hips, waist, limb: k, belly = 0 } = body;
  const seat = inFrame(frames.pelvis, (x, y, z) => {
    const d = SEAT(x, y, z);
    // The legs take over below.
    return blendMax(Math.max(d, y - body.waistUp - 0.01), -0.07 * body.limb - y, 0.03);
  });
  const SEAT = stack([
    [-0.09, hips[0] * 0.82, hips[1] * 0.86],
    [-0.03, hips[0] + loose * 0.5, hips[1] + loose * 0.5],
    [0.04, hips[0] + loose, hips[1] + loose],
    [body.waistUp, waist[0] + 0.004 + loose, waist[1] + 0.004 + loose, belly],
  ]);
  const lines = SIDES.map((side) => tube(frames.leg[side], 0.06 * k));
  const legs = lines.map((line) => {
    const [, knee, ankle] = line.joints as [number, number, number];
    const end = ankle - 0.012;
    return (x: number, y: number, z: number): number => {
      const at = line.at(x, y, z);
      if (at.distance > 0.2) return at.distance - 0.1;
      const s = at.station;
      let r =
        (s < knee
          ? lerp(0.083, 0.069, clamp01(s / knee))
          : lerp(0.069, 0.059, clamp01((s - knee) / (ankle - knee)))) * k;
      r += bunched(at, knee, 0.0095 * k) + gathered(s, end - 0.035, 0.006 * k, 0.05);
      r += 0.0045 * smoothstep(end - 0.04, end - 0.036, s);
      return blendMax(at.distance - r, s - end, 0.006);
    };
  });
  const [left, right] = legs as [Field, Field];
  const [hip, knee] = frames.leg.L;
  return {
    field: (x, y, z) =>
      blendMin(blendMin(seat(x, y, z), left(x, y, z), 0.04), right(x, y, z), 0.03),
    along: (x, y, z) => {
      const [a, b] = lines.map((line) => ({ ...line.at(x, y, z) })) as [Place, Place];
      return a.distance < b.distance ? a.station : b.station;
    },
    seated: hip.y - knee.y < body.thigh * 0.6,
  };
}

/**
 * Rows of loops with every second column raised: the ribbed edge of something knitted. The loops
 * run upward, or with `flip` downward.
 */
function ribbing(
  loops: Vector3[][],
  centers: Vector3[],
  depth: number,
  flip = false,
): BufferGeometry {
  const rows = loops.map((loop, r) =>
    loop.map((p, i) =>
      p.clone().add(
        p
          .clone()
          .sub(centers[r]!)
          .normalize()
          .multiplyScalar(i % 2 ? depth : -depth),
      ),
    ),
  );
  return gridSurface(rows, { closed: true, flip });
}

/** A ribbed band around a line from one place to another. `bulge` is its thickness in the middle. */
function band(
  from: Vector3,
  to: Vector3,
  radii: readonly [number, number],
  bulge: number,
  ribs: number,
  oval = 1,
  front = new Vector3(0, 0, 1),
): BufferGeometry {
  const up = to.clone().sub(from).normalize();
  const ahead = front.clone().addScaledVector(up, -front.dot(up));
  if (ahead.lengthSq() < 0.05) ahead.set(1, 0, 0).addScaledVector(up, -up.x);
  ahead.normalize();
  const right = up.clone().cross(ahead);
  const shares = [
    [0, -0.6],
    [0, 0.5],
    [0.28, 1],
    [0.72, 1],
    [1, 0.5],
    [1, -0.6],
  ] as const;
  const centers = shares.map(([t]) => from.clone().lerp(to, t));
  const loops = shares.map(([t, out], r) =>
    Array.from({ length: ribs * 2 }, (_, i) => {
      const angle = (i / (ribs * 2)) * Math.PI * 2;
      const radius = lerp(radii[0], radii[1], t) + bulge * out;
      return centers[r]!.clone()
        .addScaledVector(right, Math.sin(angle) * radius * oval)
        .addScaledVector(ahead, Math.cos(angle) * radius);
    }),
  );
  return ribbing(loops, centers, 0.0007);
}

const ribbed = (_p: Vector3, _n: Vector3, i: number): Color => gray(i % 2 ? 0.98 : 0.74);

/** Seams of a quilt, an even hand's breadth apart. */
const seams = (from: number, to: number, count: number): Pinch[] =>
  sewn(...Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count)));

export function dress(put: Put, body: Body, frames: Frames, outfit: Outfit): Dressed {
  const { top, bare = 0 } = outfit;
  const k = body.limb;
  const size = body.shoulderUp / 0.345;
  const armLength = body.upperArm + body.foreArm;
  const cuffAt = armLength - 0.012 - bare * body.foreArm;

  const tucked = outfit.bib ? 0.05 * size : -Infinity;
  const quilted = top === 'coat';
  const quilt = quilted
    ? {
        pinches: seams(-body.waistUp - 0.42 * size, body.shoulderUp + 0.02, 8),
        height: 0.017 * size,
      }
    : undefined;
  const shapes: Record<Outfit['top'], TrunkShape> = {
    // Cloth is as thick on a small child, but there is less of it to hang.
    sweater: { loose: lerp(0.017, 0.009, fullOf(body)), hem: -0.045 * size },
    shirt: { loose: 0.013, hem: -0.07 * size, folds: 1.1 },
    vest: { loose: 0.01, hem: -0.02 * size },
    cardigan: { loose: 0.01, hem: -0.02 * size, folds: 0.6 },
    tunic: { loose: 0.015, hem: -0.24 * size, flare: 0.045 },
    coat: { loose: 0.03, hem: -0.34 * size, flare: 0.04, folds: 0, ...(quilt && { quilt }) },
  };
  const pants = trousers(body, frames, outfit.bib ? lerp(0.019, 0.011, fullOf(body)) : 0);
  const sleeves = SIDES.map((side) =>
    sleeve(body, frames, side, {
      loose: quilted ? 0.017 : 0.008,
      end: cuffAt,
      ...(quilted && {
        quilt: { pinches: seams(-0.03, armLength - 0.01, 6), height: 0.013 * size },
      }),
    }),
  );
  const worn = shapes[top];
  worn.hem = Math.max(worn.hem, tucked);
  // On a stool, a short hem ends where the thighs begin.
  if (pants.seated && worn.hem > -0.12 * size) worn.hem = Math.max(worn.hem, -0.012 * size);
  const inner = trunk(body, frames, pants, worn);
  const k1 = quilted ? 0.03 : 0.04;
  const shirt: Field = (x, y, z) =>
    blendMin(
      blendMin(inner(x, y, z), sleeves[0]!.field(x, y, z), k1),
      sleeves[1]!.field(x, y, z),
      k1,
    );

  const soft = lerp(0.03, 0.055, fullOf(body));
  const bib = outfit.bib ? bibOver(body, frames, inner, size) : null;
  const legs: Field = bib
    ? (x, y, z) => blendMin(pants.field(x, y, z), bib(x, y, z), soft)
    : pants.field;

  // What lies over it: a quilted vest, or an open cardigan with sleeves.
  let outer: Field | null = null;
  if (top === 'vest') outer = vest(body, frames, pants, size);
  if (top === 'cardigan') outer = cardigan(body, frames, pants, sleeves, size);
  const upper: Field = outer ? (x, y, z) => Math.min(shirt(x, y, z), outer!(x, y, z)) : shirt;
  const covered: Field = (x, y, z) => Math.min(upper(x, y, z), legs(x, y, z));

  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = low.clone().negate();
  for (const p of [...frames.arm.L, ...frames.arm.R]) {
    low.min(p);
    high.max(p);
  }
  const hips = new Vector3().setFromMatrixPosition(frames.pelvis);
  const chest = new Vector3(0, body.shoulderUp * 0.6, 0).applyMatrix4(frames.chest);
  const hem = shapes[top].hem;
  low.min(hips.clone().add(new Vector3(-0.24, hem - 0.06, -0.2)));
  high.max(hips.clone().add(new Vector3(0.24, 0.1, 0.22)));
  low.subScalar(0.13);
  high.addScalar(0.12);

  const own = outer ? 'linen' : 'top';
  put(
    own,
    cast(shirt, low, high, {
      cell: 0.0092 * lerp(1, size, 0.5),
      triangles: outer ? 1900 : quilted ? 4200 : 3300,
      keep: ({ x, y, z }) => !outer || outer(x, y, z) > -0.004,
    }),
    outer ? tinted(folded(shirt, 0.6), LINEN) : folded(shirt, 0.75),
  );
  if (outer)
    put(
      'top',
      cast(outer, low, high, {
        cell: 0.0092 * lerp(1, size, 0.5),
        triangles: top === 'vest' ? 2100 : 2700,
        keep: ({ x, y, z }) => shirt(x, y, z) > -0.002,
      }),
      folded(outer, 0.75),
    );

  put(
    'trousers',
    cast(legs, ...boundsOf([...frames.leg.L, ...frames.leg.R, bib ? chest : hips], 0.17), {
      cell: (bib ? 0.009 : 0.0105) * lerp(1, size, 0.5),
      triangles: bib ? 2300 : 1700,
      keep: ({ x, y, z }) => upper(x, y, z) > -0.005,
    }),
    folded(legs, 0.65),
  );

  // Ribbed cuffs, or a sleeve that is rolled up in a thick edge.
  for (const side of SIDES) {
    const [, elbow, wrist] = frames.arm[side];
    const lengthTo = (t: number): Vector3 => elbow.clone().lerp(wrist, t);
    const end = 1 - bare;
    const r = lerp(0.043, 0.032, end) * k + (quilted ? 0.012 : 0.003);
    const wide = bare > 0.1 ? 0.03 : 0.036;
    put(
      own,
      band(
        lengthTo(end - 0.02 - wide / body.foreArm),
        lengthTo(end + 0.0),
        [r + 0.004, r],
        bare > 0.1 ? 0.0065 : 0.004,
        bare > 0.1 ? 7 : 11,
      ),
      own === 'linen' ? tinted(bare > 0.1 ? plain : ribbed, LINEN) : bare > 0.1 ? plain : ribbed,
    );
  }

  if (top === 'sweater' && !outfit.bib) addHem(put, frames, inner, hem);
  addNeck(put, body, frames, outfit, own);
  if (top === 'cardigan') addPlackets(put, body, frames, outer!, size);
  if (top === 'vest') addToggles(put, body, frames, outer!);
  if (top === 'coat') addToggles(put, body, frames, shirt);
  if (top === 'shirt') addButtons(put, body, frames, inner);
  if (outfit.bib) addStraps(put, body, frames, inner, size);
  if (outfit.apron) addApron(put, body, frames, inner, size);
  addSlippers(put, body, frames);
  return { covered };
}

const plain: Paint = gray(0.94);
const tinted =
  (paint: Paint, color: Color): Paint =>
  (p, n, i) =>
    (paint instanceof Color ? paint : paint(p, n, i)).clone().multiply(color);

function boundsOf(points: readonly Vector3[], room: number): [Vector3, Vector3] {
  const low = points[0]!.clone();
  const high = low.clone();
  for (const p of points) {
    low.min(p);
    high.max(p);
  }
  return [low.subScalar(room), high.addScalar(room)];
}

/** Four quilts high and open in front, like a wall of the house that somebody can wear. */
function vest(body: Body, frames: Frames, legs: Legs, size: number): Field {
  const whole = trunk(body, frames, legs, {
    loose: 0.024,
    hem: -0.05 * size,
    folds: 0,
    quilt: {
      pinches: seams(-body.waistUp - 0.06 * size, body.shoulderUp + 0.035, 5),
      height: 0.017 * size,
    },
  });
  const { shoulderUp: s, shoulderHalf: h, neckUp: n } = body;
  const cut = inFrame(frames.chest, (x, y, z) => {
    // Armholes, and a neck that is open in a small V.
    const hole = Math.abs(x) - h * lerp(1.12, 0.8, smoothstep(0.55 * s, 0.95 * s, y));
    const vee = z > 0 ? (y - n + 0.085 * size) * 0.5 - Math.abs(x) * 0.87 : -1;
    return Math.max(hole, vee, y - n + 0.004);
  });
  // The two halves meet in a deep groove.
  const slit = inFrame(frames.chest, (x, _y, z) =>
    z > 0 ? 0.011 * Math.exp(-((x / 0.0075) ** 2)) : 0,
  );
  return (x, y, z) => blendMax(whole(x, y, z) + slit(x, y, z), cut(x, y, z), 0.012);
}

/** Half the gap of an open cardigan: widest at the chest, and nearly closed at the waist. */
const gapAbove = (y: number, body: Body): number =>
  lerp(0.024, 0.052, smoothstep(0, body.neckUp, y));
const gapBelow = (y: number): number => 0.024 + 0.12 * Math.max(0, -y);
const CARDIGAN_HEM = -0.09;

/** Knitted, worn open: two long edges that part over the shirt. */
function cardigan(
  body: Body,
  frames: Frames,
  legs: Legs,
  sleeves: readonly { field: Field }[],
  size: number,
): Field {
  const whole = trunk(body, frames, legs, {
    loose: 0.025,
    hem: CARDIGAN_HEM * size,
    flare: 0.01,
    folds: 0.8,
  });
  const { neckUp: n } = body;
  const open: Field = (x, y, z) => {
    if (z < 0) return y - n + 0.012;
    return Math.max(gapAbove(y, body) * size - Math.abs(x), y - n + 0.012);
  };
  const above = inFrame(frames.chest, open);
  const below = inFrame(frames.pelvis, (x, y, z) =>
    z > 0 ? gapBelow(y) * size - Math.abs(x) : -1,
  );
  return (x, y, z) => {
    let d = whole(x, y, z);
    if (d < 0.05) d = blendMax(d, Math.max(above(x, y, z), below(x, y, z)), 0.012);
    for (const { field } of sleeves) d = blendMin(d, field(x, y, z) - 0.005, 0.035);
    return d;
  };
}

/** A knitted band along both edges of a cardigan. */
function addPlackets(put: Put, body: Body, frames: Frames, field: Field, size: number): void {
  const down = CARDIGAN_HEM * size;
  for (const side of [-1, 1]) {
    const edge = (frame: Matrix4, y: number, half: number): Vector3 => {
      const from = new Vector3(side * (half * size + 0.006), y, 0).applyMatrix4(frame);
      return leave(field, from, new Vector3(0, 0, 1).transformDirection(frame), 0.4);
    };
    const path = [0.99, 0.94, 0.85, 0.7, 0.55, 0.4, 0.25, 0.1].map((t) => {
      const y = t * (body.neckUp - 0.012);
      return edge(frames.chest, y, gapAbove(y, body));
    });
    for (const t of [0.35, 0.7, 0.98]) {
      const y = lerp(body.waistUp, down, t);
      path.push(edge(frames.pelvis, y, gapBelow(y)));
    }
    put('top', rope(path, 0.0072 * size, 6), gray(0.8));
  }
}

/** Points of the trunk around a height, in the space of a bone. */
function loopAt(
  field: Field,
  frame: Matrix4,
  y: number,
  count: number,
  lift: number,
): { loop: Vector3[]; center: Vector3 } {
  const center = new Vector3(0, y, 0).applyMatrix4(frame);
  const loop = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const ray = new Vector3(Math.sin(angle), 0, Math.cos(angle)).transformDirection(frame);
    return leave(field, center, ray, 0.4).addScaledVector(ray, lift);
  });
  return { loop, center };
}

function addHem(put: Put, frames: Frames, field: Field, hem: number): void {
  const rows = (
    [
      [0.052, -0.006],
      [0.05, 0.003],
      [0.034, 0.0045],
      [0.018, 0.0045],
    ] as const
  ).map(([up, lift]) => loopAt(field, frames.pelvis, hem + up, 72, lift));
  const last = rows[3]!;
  // Down past the edge of the cloth and back in under it.
  const down = new Vector3(0, -1, 0).transformDirection(frames.pelvis);
  const under = (drop: number, inward: number) => ({
    center: last.center.clone().addScaledVector(down, drop),
    loop: last.loop.map((p) =>
      p
        .clone()
        .addScaledVector(down, drop)
        .addScaledVector(p.clone().sub(last.center).normalize(), -inward),
    ),
  });
  const all = [...rows, under(0.018, 0.002), under(0.021, 0.012)];
  put(
    'top',
    ribbing(
      all.map(({ loop }) => loop),
      all.map(({ center }) => center),
      0.0012,
      true,
    ),
    ribbed,
  );
}

function addNeck(put: Put, body: Body, frames: Frames, outfit: Outfit, own: string): void {
  const { neckUp: n, head } = body;
  const at = (y: number, z: number): Vector3 => new Vector3(0, y, z).applyMatrix4(frames.chest);
  const front = new Vector3(0, 0, 1).transformDirection(frames.chest);
  const r = 0.0515 * head * lerp(1, 0.9, body.young);
  const paint: Paint = own === 'linen' ? tinted(ribbed, LINEN) : ribbed;
  const flat: Paint = own === 'linen' ? tinted(plain, LINEN) : plain;
  if (outfit.neck === 'crew')
    put(
      own,
      band(
        at(n - 0.012, 0.004),
        at(n + 0.014, 0.011),
        [r + 0.021, r + 0.0075],
        0.005,
        18,
        1.05,
        front,
      ),
      paint,
    );
  if (outfit.neck === 'roll') {
    put(
      own,
      band(
        at(n - 0.006, 0.004),
        at(n + 0.034, 0.016),
        [r + 0.013, r + 0.006],
        0.0095,
        18,
        1.04,
        front,
      ),
      paint,
    );
    put(
      own,
      band(
        at(n - 0.02, 0.003),
        at(n + 0.008, 0.008),
        [r + 0.0225, r + 0.014],
        0.004,
        18,
        1.06,
        front,
      ),
      paint,
    );
  }
  if (outfit.neck === 'shirt') {
    // A soft collar that lies down over itself, open at the throat.
    const rows = (
      [
        [0.006, 0.016, 0.002],
        [0.008, 0.034, 0.012],
        [0.0135, 0.033, 0.012],
        [0.023, 0.008, 0.004],
        [0.019, 0.006, 0.003],
      ] as const
    ).map(([out, up, z]) =>
      Array.from({ length: 27 }, (_, i) => {
        const angle = lerp(0.3, Math.PI * 2 - 0.3, i / 26);
        const ahead = Math.max(0, Math.cos(angle));
        const radius = r + out + 0.006 * ahead;
        return new Vector3(
          Math.sin(angle) * radius,
          n + up - 0.02 * ahead - (out > 0.015 ? 0.014 * ahead ** 4 : 0),
          z + Math.cos(angle) * radius,
        ).applyMatrix4(frames.chest);
      }),
    );
    put(own, gridSurface(rows, { flip: true }), flat);
  }
  if (outfit.neck === 'scarf') addScarf(put, body, frames, r);
}

/** Two turns of thick wool and an end that hangs down in front. */
function addScarf(put: Put, body: Body, frames: Frames, r: number): void {
  const { neckUp: n } = body;
  const size = body.shoulderUp / 0.345;
  const ring =
    (y: number, wide: number, tilt: number, thick: number): Field =>
    (x, py, z) => {
      const [px, pz] = [x, z - 0.012];
      const around = Math.atan2(px, pz);
      const level = y + tilt * Math.cos(around) + 0.004 * Math.sin(around * 3);
      const out = Math.hypot(px, pz) - wide;
      // Flat like a folded band, with grooves along it.
      const d = Math.hypot(out * 1.12, (py - level) * 0.82) - thick;
      return d + 0.0022 * Math.cos(((py - level) / thick) * 7);
    };
  const lower = ring(n + 0.006, r + 0.021, -0.018, 0.03 * size);
  const upper = ring(n + 0.036, r + 0.016, -0.012, 0.024 * size);
  const deep = body.chest[1] + 0.068;
  const tail = capsule(
    [0.05 * size, n - 0.01, r + 0.034],
    [0.064 * size, n - 0.2 * size, deep],
    0.03 * size,
    0.034 * size,
  );
  const field = inFrame(frames.chest, (x, y, z) => {
    const end = tail(x, y, z) + 0.003 * Math.cos(x * 420);
    const flat = Math.max(
      end,
      n - 0.215 * size - y,
      Math.abs(z - lerp(deep, r + 0.034, clamp01((y - n + 0.2 * size) / (0.2 * size)))) - 0.012,
    );
    return blendMin(blendMin(lower(x, y, z), upper(x, y, z), 0.005), flat, 0.008);
  });
  const [low, high] = boundsOf(
    [new Vector3(0, n - 0.09 * size, 0.03).applyMatrix4(frames.chest)],
    0.2,
  );
  put(
    'things',
    cast(field, low, high, { cell: 0.0075, triangles: 950 }),
    tinted(folded(field, 0.55, 0.01), WOOL),
  );
}

/** A loop and a round peg of wood, as on every flap of the house: ochre, because a hand goes there. */
function addToggles(put: Put, body: Body, frames: Frames, field: Field): void {
  const { shoulderUp: s } = body;
  const ahead = new Vector3(0, 0, 1).transformDirection(frames.chest);
  const across = new Vector3(1, 0, 0).transformDirection(frames.chest);
  for (const y of [0.1, 0.36, 0.62]) {
    const from = new Vector3(0, y * s, 0).applyMatrix4(frames.chest);
    const p = leave(field, from.addScaledVector(across, 0.012), ahead, 0.4);
    put(
      'things',
      rope(
        [-0.019, -0.006, 0.006, 0.019].map((t) =>
          p
            .clone()
            .addScaledVector(across, t - 0.012)
            .addScaledVector(ahead, 0.006 - 7 * t * t),
        ),
        (t) => 0.0035 + 0.0018 * Math.sin(Math.PI * t),
        6,
      ),
      PALETTE.accent,
    );
  }
}

function addButtons(put: Put, body: Body, frames: Frames, field: Field): void {
  const ahead = new Vector3(0, 0, 1).transformDirection(frames.chest);
  for (const y of [0.12, 0.36, 0.6, 0.84]) {
    const from = new Vector3(0, y * body.shoulderUp, 0).applyMatrix4(frames.chest);
    const p = leave(field, from, ahead, 0.4).addScaledVector(ahead, -0.0015);
    put('things', button(p, ahead, 0.0062, 0.004, 8), shade(PALETTE.webbing, 0.9));
  }
}

/** The front of a pair of dungarees. */
function bibOver(body: Body, frames: Frames, under: Field, size: number): Field {
  const { shoulderUp: s } = body;
  const region = inFrame(frames.chest, (x, y, z) => {
    const half = lerp(0.105, 0.07, smoothstep(-0.02, 0.6 * s, y)) * size;
    const top = z > 0 ? 0.66 * s : lerp(0.05, 0.3, clamp01(1 - Math.abs(x) / half)) * s;
    return Math.max(y - top, y > 0.04 * s ? Math.abs(x) - half : -1);
  });
  return (x, y, z) => blendMax(under(x, y, z) - 0.0095, region(x, y, z), 0.008);
}

/** Two straps that run from the bib over the shoulders. */
function addStraps(put: Put, body: Body, frames: Frames, under: Field, size: number): void {
  const { shoulderUp: s } = body;
  for (const side of [-1, 1]) {
    const path = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      // Over the shoulder in an arc around its middle, from the bib to the waist at the back.
      const angle = lerp(0.18, Math.PI - 0.55, t);
      const from = new Vector3(side * lerp(0.056, 0.045, t) * size, 0.56 * s, 0);
      const ray = new Vector3(0, Math.sin(angle), Math.cos(angle));
      return leave(
        under,
        from.applyMatrix4(frames.chest),
        ray.transformDirection(frames.chest),
        0.4,
      );
    });
    const normals = path.map((p) => slopeAt(under, p).normalize());
    const loops = [-1, 1].map((edge) =>
      path.map((p, i) => {
        const along = (path[i + 1] ?? p).clone().sub(path[i - 1] ?? p);
        const out = along.cross(normals[i]!).normalize();
        return p
          .clone()
          .addScaledVector(out, edge * 0.0135 * size)
          .addScaledVector(normals[i]!, 0.0065);
      }),
    );
    const strip = gridSurface(loops);
    const normal = strip.getAttribute('normal');
    const flip = new Vector3().fromBufferAttribute(normal, 6).dot(normals[6]!) < 0;
    put('trousers', flip ? gridSurface(loops, { flip: true }) : strip, gray(0.9));
    const clasp = path[0]!.clone().addScaledVector(normals[0]!, 0.0095);
    put('things', button(clasp, normals[0]!, 0.009 * size, 0.004, 10), PALETTE.accent);
  }
}

/** Undyed cloth from the chest to the knees, tied behind the back. */
function addApron(put: Put, body: Body, frames: Frames, under: Field, size: number): void {
  const { shoulderUp: s, hips } = body;
  const skirt = stack([
    [-0.5, hips[0] + 0.03, hips[1] + 0.055],
    [-0.1, hips[0] + 0.024, hips[1] + 0.03],
    [0.05, hips[0] + 0.012, hips[1] + 0.014],
    [0.2, hips[0], hips[1]],
  ]);
  const hang = inFrame(frames.pelvis, (x, y, z) => {
    const fold = 0.006 * smoothstep(0, -0.3, y) * Math.cos(x * 46 + 0.6);
    return Math.max(skirt(x, y, z) + fold, y - 0.1);
  });
  const base: Field = (x, y, z) => blendMin(under(x, y, z) - 0.0095, hang(x, y, z), 0.03);
  const chestCut = inFrame(frames.chest, (x, y, z) => {
    const half = lerp(0.15, 0.088, smoothstep(-0.05, 0.5 * s, y)) * size;
    return Math.max(Math.abs(x) - half, y - 0.7 * s, 0.02 - z);
  });
  const low = inFrame(frames.pelvis, (_x, y) => -0.36 * size - y);
  const field: Field = (x, y, z) =>
    blendMax(blendMax(base(x, y, z), chestCut(x, y, z), 0.008), low(x, y, z), 0.008);
  const hips0 = new Vector3().setFromMatrixPosition(frames.pelvis);
  put(
    'things',
    cast(
      field,
      hips0.clone().add(new Vector3(-0.24, -0.42 * size, -0.06)),
      hips0.clone().add(new Vector3(0.24, 0.5 * size, 0.3)),
      {
        cell: 0.0095,
        triangles: 1300,
        keep: ({ x, y, z }) => base(x, y, z) > -0.004,
      },
    ),
    tinted(folded(field, 0.5), shade(PALETTE.ballast, 0.92)),
  );
  // A band around the neck and one around the waist hold it.
  const strap = Array.from({ length: 15 }, (_, i) => {
    const t = Math.abs(i / 7 - 1);
    return new Vector3(
      Math.sin((i / 7 - 1) * 1.25) * 0.088 * size,
      lerp(body.neckUp + 0.004, 0.68 * s, t ** 2.4),
      lerp(-0.06, 0.02, t),
    ).applyMatrix4(frames.chest);
  }).map((p) => {
    const n = slopeAt(under, p).normalize();
    const d = under(p.x, p.y, p.z);
    return p.addScaledVector(n, -d + 0.004);
  });
  put('things', rope(strap, 0.0055, 5), PALETTE.webbing);
}

/** Felt slippers with a dark sole, and a bit of sock. */
function addSlippers(put: Put, body: Body, frames: Frames): void {
  // The foot of a small child is short and full.
  const k = lerp(body.hand / 0.94, 0.75, fullOf(body));
  for (const side of SIDES) {
    const floor = -body.ankle;
    const toe = lerp(0.135, 0.115, fullOf(body)) * k;
    const heel = capsule(
      [0, floor + 0.034 * k, -0.045 * k],
      [0, floor + 0.032 * k, 0.03 * k],
      0.041 * k,
    );
    const front = capsule(
      [0, floor + 0.034 * k, 0.03 * k],
      [signOf(side) * 0.008 * k, floor + 0.022 * k, toe],
      0.046 * k,
      0.034 * k,
    );
    const leg = capsule([0, floor + 0.05 * k, -0.02 * k], [0, 0.05, 0], 0.036 * k);
    const shoe: Field = (x, y, z) => {
      const d = blendMin(blendMin(heel(x, y, z), front(x, y, z), 0.03), leg(x, y, z), 0.03);
      return blendMax(d, floor - y, 0.008);
    };
    const field = inFrame(frames.foot[side], shoe);
    const [low, high] = boundsOf(
      [new Vector3(0, floor + 0.05, 0.03 * k).applyMatrix4(frames.foot[side])],
      0.17 * k,
    );
    put('things', cast(field, low, high, { cell: 0.0085, triangles: 420 }), ({ y }) =>
      y < 0.012 ? SOLE : y > body.ankle + 0.004 ? LINEN : FELT,
    );
  }
}
