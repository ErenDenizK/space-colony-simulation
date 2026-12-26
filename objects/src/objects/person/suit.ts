import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, rope, smoothstep, softBox } from '../../kit/shapes';
import { type Body, CHEST_PINCHES, CUFF, LEG_SEAM, PADS, SEAMS, STRAPS, WAIST } from './body';
import { cast } from './mesher';
import {
  addBolt,
  addBuckle,
  addRing,
  at,
  band,
  oval,
  resample,
  stitches,
  strapFrame,
  strapTail,
} from './parts';
import { boneIndex, type BoneName, type Frames, type Side, SIDES, signOf, SIZE } from './rig';
import { closeness, type Field, reach, slopeAt } from './sculpt';
import type { SkinBin } from './skin-bin';
import { skinOf, stations, type Tube, without } from './tube';

/** Cloth of the sash, one color for each crew. Muted, so that ochre stays the color of touch. */
export const ACCENTS = [0x34566a, 0x8f4430, 0x5f6b45, 0x6c4a58].map((hex) => new Color(hex));

const WEBBING_METERS = 0.022;
export const SASH_METERS = 0.052;

/** Cloth in a fold gets less light, and what it gets has touched other cloth. */
const FOLD_SHADE = new Color(0.62, 0.52, 0.42);

/** Sand-colored cloth over elbows and knees. */
const PAD = blend(PALETTE.ballast, PALETTE.canvas, 0.35);

/** The jacket, laid in level rings around the chest. The seams of its quilt are rings of the net. */
function jacketNet(body: Body, rest: Frames, waist: number): BufferGeometry {
  const clamped = oval(WAIST.half * waist, WAIST.deep * waist, WAIST.power);
  const sides = 40;
  const loops = [0, 0.012, 0.022, 0.036, 0.064, 0.094]
    .concat(stations(CHEST_PINCHES, 0.11, 0.34, [0.318]), 0.353, 0.368, 0.392)
    .map((height) => {
      // The lowest ring lies in the waist ring, and the next ones turn from hip to chest.
      const turned = smoothstep(0, STRAPS.chest - 0.02, height);
      const start = at(0, SIZE.waistUp + 0.002 + height, 0)
        .applyMatrix4(rest.pelvis)
        .lerp(at(0, height, 0).applyMatrix4(rest.chest), turned);
      return Array.from({ length: sides }, (_, i) => {
        const angle = (i / sides) * Math.PI * 2;
        const level = at(Math.sin(angle), 0, Math.cos(angle));
        const ray = level
          .clone()
          .transformDirection(rest.pelvis)
          .lerp(level.transformDirection(rest.chest), turned)
          .normalize();
        const free = reach(body.chest, start, ray, 0.05, 0.3);
        // In the ring the cloth fills the metal, and right above it the cloth lies on its edge.
        const { x, z } = clamped(angle);
        const held = Math.hypot(x, z) + 0.007 * smoothstep(0.012, 0.022, height);
        const loose = smoothstep(0.022, 0.07, height);
        const r = lerp(held, free, loose);
        return start.clone().addScaledVector(ray, height < 0.02 ? held : Math.max(r, free));
      });
    });
  const toChest = rest.chest.clone().invert();
  const sleeves = SIDES.map((side) => body.tube(side, 'arm'));
  const q = new Vector3();
  return without(skinOf(loops), (point) => {
    const { x, y, z } = point;
    if (sleeves.some((arm) => arm.field(x, y, z) < -0.004 && arm.stationOf(point) < 0.09))
      return true;
    // The cushion of the crate covers this part of the back.
    q.copy(point).applyMatrix4(toChest);
    return q.z < -0.08 && Math.abs(q.x) < 0.085 && q.y > 0.075 && q.y < 0.31;
  });
}

/** Seat and thighs in one piece: here three forms grow into each other, so the skin is cast. */
function seatNet(body: Body, rest: Frames): BufferGeometry {
  const low = new Vector3(Infinity, Infinity, Infinity);
  const high = low.clone().negate();
  const corners = [at(0, SIZE.waistUp, 0).applyMatrix4(rest.pelvis)];
  for (const side of SIDES)
    corners.push(...[0, -LEG_SEAM].map((y) => at(0, y, 0).applyMatrix4(rest[`thigh${side}`])));
  for (const corner of corners) {
    low.min(corner);
    high.max(corner);
  }
  const toPelvis = rest.pelvis.clone().invert();
  const legs = SIDES.map((side) => body.tube(side, 'leg'));
  const q = new Vector3();
  return cast(body.hips, low.addScalar(-0.17), high.addScalar(0.17), {
    cell: 0.0125,
    triangles: 1400,
    keep: (point) => {
      if (q.copy(point).applyMatrix4(toPelvis).y > SIZE.waistUp + 0.004) return false;
      return !legs.some(
        (leg) =>
          leg.stationOf(point) > LEG_SEAM + 0.012 && leg.field(point.x, point.y, point.z) < -0.002,
      );
    },
  });
}

/** Jacket, sleeves, and trousers, each cut open only where a ring or a boot covers it. */
function addCloth(bin: SkinBin, body: Body, rest: Frames, waist: number): void {
  const paint =
    (color: (point: Vector3) => Color) =>
    (p: Vector3, n: Vector3): Color => {
      const close =
        0.75 * closeness(body.suit, p, n, 0.02) + 0.35 * closeness(body.suit, p, n, 0.05);
      return color(p)
        .clone()
        .multiply(new Color(1, 1, 1).lerp(FOLD_SHADE, Math.min(1, close)));
    };
  const canvas = paint(() => PALETTE.canvas);
  const padded = (tube: Tube, [from, to]: readonly [number, number]) =>
    paint((point) => {
      const station = tube.stationOf(point);
      return station > from + 0.002 && station < to - 0.002 ? PAD : PALETTE.canvas;
    });
  const toPelvis = rest.pelvis.clone().invert();
  const q = new Vector3();
  bin.add('cloth', jacketNet(body, rest, waist), canvas, (p) => {
    // The hem stays in its ring when the chest turns above it.
    const free = smoothstep(0.012, 0.075, q.copy(p).applyMatrix4(toPelvis).y - SIZE.waistUp);
    return [
      [boneIndex('chest'), free],
      [boneIndex('pelvis'), 1 - free],
    ];
  });
  bin.add('cloth', seatNet(body, rest), canvas, body.trouserWeights);
  for (const side of SIDES) {
    const [arm, leg] = [body.tube(side, 'arm'), body.tube(side, 'leg')];
    const sleeve = without(
      arm.net(-0.08, SIZE.upperArm + CUFF.wrist + 0.01, 22),
      (p) => arm.stationOf(p) < 0.09 && body.chest(p.x, p.y, p.z) < -0.006,
    );
    bin.add('cloth', sleeve, padded(arm, PADS.arm), (p) => body.sleeveWeights(side, p));
    const end = SIZE.thigh + CUFF.boot + 0.008;
    bin.add('cloth', leg.net(LEG_SEAM, end, 22), padded(leg, PADS.leg), body.trouserWeights);
  }
}

/**
 * The line where a level plane of a bone cuts a form, as a closed path. `over` is the finished
 * cloth: the line rises with it a little, and goes under it where a sleeve lies in the way.
 */
function girdle(
  form: Field,
  frame: Matrix4,
  height: number,
  from: number,
  count: number,
  over = form,
): Vector3[] {
  const start = at(0, height, 0).applyMatrix4(frame);
  return Array.from({ length: count }, (_, i) => {
    const angle = from + (i / count) * Math.PI * 2;
    const ray = at(Math.sin(angle), 0, Math.cos(angle)).transformDirection(frame);
    const alone = reach(form, start, ray, 0, 0.3);
    if (over === form) return start.clone().addScaledVector(ray, alone);
    const limit = alone + 0.014;
    const r = reach(over, start, ray, alone - 0.012, limit);
    return start.clone().addScaledVector(ray, r >= limit - 1e-4 ? alone : r);
  });
}

/** A strap all the way around, in the valley it presses, with its buckle and a folded tail. */
function addGirth(
  bin: SkinBin,
  form: Field,
  frame: Matrix4,
  carried: BoneName,
  strap: { height: number; width: number; buckleAt: number; count: number; over?: Field },
): void {
  const { height, width, buckleAt, count, over } = strap;
  const path = girdle(form, frame, height, buckleAt, count, over);
  const { geometry, normals, middle } = band(path, form, {
    width,
    thickness: 0.0035,
    closed: true,
  });
  bin.add('cloth', geometry, PALETTE.webbing, carried);
  const along = path[1]!.clone().sub(path[count - 1]!);
  // The lever of a limb strap is dark: nobody opens it outside.
  addBuckle(bin, strapFrame(middle[0]!, along, normals[0]!), width, carried, PALETTE.shellDark);
  bin.add(
    'cloth',
    strapTail(middle.slice(0, count / 2), normals, width, 0.056),
    shade(PALETTE.webbing, 1.12),
    carried,
  );
}

const CORD = shade(PALETTE.webbing, 1.25);

/** A seam of the quilt, covered by a thin cord like the seams of the house. */
function addSeam(
  bin: SkinBin,
  form: Field,
  frame: Matrix4,
  height: number,
  carried: BoneName,
  over: Field,
  count = 24,
): void {
  const middle = at(0, height, 0).applyMatrix4(frame);
  // It rides on the cloth, high enough that a flat piece of the net never covers it.
  const path = girdle(form, frame, height, 0, count, over).map((p) =>
    p.addScaledVector(p.clone().sub(middle).normalize(), 0.0014),
  );
  bin.add('cloth', rope(path, 0.0027, 4, true), CORD, carried);
}

/** One sewn repair, above the knee that touches the ground first. */
function addRepair(bin: SkinBin, body: Body, rest: Frames): void {
  const frame = rest.thighR;
  const path = Array.from({ length: 10 }, (_, i) => {
    const start = at(0, -0.262 - i * 0.0075, 0).applyMatrix4(frame);
    const ray = at(0.25, 0, 1).transformDirection(frame);
    return start.addScaledVector(ray, reach(body.suit, start, ray, 0.04, 0.2));
  });
  const patch = band(path, body.suit, { width: 0.056, thickness: 0.0024 });
  bin.add('cloth', patch.geometry, blend(PALETTE.ballast, PALETTE.canvas, 0.3), 'thighR');
  for (const [outer, inner] of [
    [2, 3],
    [6, 5],
  ] as const) {
    const line = patch.rows.map((row) => row[outer]!.clone().lerp(row[inner]!, 0.25));
    bin.add('cloth', stitches(line, patch.normals), PALETTE.webbing, 'thighR');
  }
}

/** The outer seam of each trouser leg, corded from the waist ring to the boot. */
function addLegSeam(bin: SkinBin, body: Body, rest: Frames, side: Side): void {
  const out = at(signOf(side), 0, 0);
  const lay = (frame: Matrix4, x: number, y: number): Vector3 => {
    const start = at(x, y, 0).applyMatrix4(frame);
    const ray = out.clone().transformDirection(frame);
    const r = reach(body.suit, start, ray, 0, 0.3);
    return start.addScaledVector(ray, r + 0.0012);
  };
  const step = 0.012;
  const down = (from: number, to: number): number[] =>
    Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
  const path = [
    ...down(-0.092, -0.02).map((s) => lay(rest.pelvis, signOf(side) * 0.05, -s)),
    ...down(0.05, SIZE.thigh - 0.012).map((s) => lay(rest[`thigh${side}`], 0, -s)),
    ...down(0.012, CUFF.boot - 0.002).map((s) => lay(rest[`shin${side}`], 0, -s)),
  ];
  // Thread bridges what cloth cannot: a little smoothing, and no point below the skin.
  const line = resample(path, 0.014);
  for (let pass = 0; pass < 2; pass += 1)
    for (let i = 1; i + 1 < line.length; i += 1) {
      const p = line[i]!;
      p.multiplyScalar(2)
        .add(line[i - 1]!)
        .add(line[i + 1]!)
        .multiplyScalar(0.25);
      const inside = 0.0012 - body.suit(p.x, p.y, p.z);
      if (inside > 0) p.addScaledVector(slopeAt(body.suit, p).normalize(), inside);
    }
  bin.add('cloth', rope(line, 0.0025, 4), CORD, body.trouserWeights);
}

type Flat = { u: number; v: number };

/** The taut line of a strap around a body: the convex hull of the section it lies in. */
function tautLoop(form: Field, frame: Matrix4, center: Vector3, u: Vector3, v: Vector3): Vector3[] {
  const origin = center.clone().applyMatrix4(frame);
  const flat = Array.from({ length: 180 }, (_, i): Flat => {
    const angle = (i / 180) * Math.PI * 2;
    const ray = u.clone().multiplyScalar(Math.cos(angle)).addScaledVector(v, Math.sin(angle));
    const r = reach(form, origin, ray.clone().transformDirection(frame), 0, 0.4);
    return { u: Math.cos(angle) * r, v: Math.sin(angle) * r };
  }).sort((a, b) => a.u - b.u || a.v - b.v);
  const turn = (o: Flat, a: Flat, b: Flat): number =>
    (a.u - o.u) * (b.v - o.v) - (a.v - o.v) * (b.u - o.u);
  const chain = (points: Flat[]): Flat[] => {
    const hull: Flat[] = [];
    for (const point of points) {
      while (hull.length > 1 && turn(hull[hull.length - 2]!, hull[hull.length - 1]!, point) <= 0)
        hull.pop();
      hull.push(point);
    }
    return hull.slice(0, -1);
  };
  return [...chain(flat), ...chain([...flat].reverse())].map((point) =>
    center.clone().addScaledVector(u, point.u).addScaledVector(v, point.v),
  );
}

/** A steel link on a bolted plate. `bar` is where the webbing turns; `pull` points to the load. */
function addLink(
  bin: SkinBin,
  bar: Vector3,
  across: Vector3,
  pull: Vector3,
  width: number,
  color: Color,
): void {
  const x = across.clone().normalize();
  const y = pull.clone().normalize();
  const frame = new Matrix4().makeBasis(x, y, x.clone().cross(y)).setPosition(bar);
  const half = width / 2 + 0.005;
  const corner = 0.005;
  const outline = [
    [half, -corner],
    [half - corner, 0],
    [-half + corner, 0],
    [-half, -corner],
    [-half, -0.024],
    [-half + corner, -0.029],
    [half - corner, -0.029],
    [half, -0.024],
  ].map(([a, b]) => at(a!, b!, 0));
  const put = (group: string, geometry: Parameters<SkinBin['add']>[1], paint: Color): void => {
    bin.addTo('chest', group, geometry.applyMatrix4(frame), paint);
  };
  put('fittings', rope(outline, 0.0032, 6, true), PALETTE.steel);
  put(
    'fittings',
    softBox([width * 0.62, 0.032, 0.0055], [0, -0.041, -0.0035], 0.002),
    PALETTE.steel,
  );
  put(
    'fittings',
    rope([at(-width * 0.31, -0.029, 0), at(width * 0.31, -0.029, 0)], 0.0056, 10),
    PALETTE.steel,
  );
  // The webbing goes around the bar and is sewn back onto itself.
  put('cloth', rope([at(-width / 2, 0, 0), at(width / 2, 0, 0)], 0.0072, 12), color);
  const out = at(0, 0, 1).transformDirection(frame);
  for (const side of [-1, 1])
    addBolt(bin, 'chest', at(side * width * 0.19, -0.045, -0.001).applyMatrix4(frame), out, 0.0036);
}

/** Where the sash crosses the shoulder and the hip, in the space of the chest. */
const OVER = at(0.18, 0.376, 0);
const HIP = at(-0.178, 0.055, 0);
/** Where the left hand holds the sash, clear of the chest by the thickness of two fingers. */
export const HOLD = OVER.clone().lerp(HIP, 0.46).setZ(0.19);
export const SASH_SLOPE = OVER.clone().sub(HIP).normalize();

/**
 * The one line to remember: a colored sash from the left shoulder to the right hip. It is linked to
 * the top of the crate and to its lower corner, so its slope is the way the load runs.
 */
function addSash(bin: SkinBin, body: Body, rest: Frames, accent: Color, held: boolean): void {
  const front = at(0, 0, 1);
  const center = HIP.clone().lerp(OVER, 0.47).setZ(-0.02);
  const loop = tautLoop(body.under, rest.chest, center, SASH_SLOPE, front);
  const ahead = loop.filter((p) => p.z > -0.02).sort((a, b) => b.clone().sub(a).dot(SASH_SLOPE));
  const top = at(0.12, 0.4035, -0.168);
  const low = at(-0.1615, 0.046, -0.178);
  const path = resample([top, ...ahead, low], 0.02).map((p) => p.applyMatrix4(rest.chest));
  // A strap under load has no kinks.
  for (let pass = 0; pass < 6; pass += 1)
    for (let i = 1; i + 1 < path.length; i += 1)
      path[i]!.multiplyScalar(2)
        .add(path[i - 1]!)
        .add(path[i + 1]!)
        .multiplyScalar(0.25);
  const hold = HOLD.clone().applyMatrix4(rest.chest);
  const near = path.reduce(
    (best, p, i) => (p.distanceTo(hold) < path[best]!.distanceTo(hold) ? i : best),
    0,
  );
  const pull = held ? path[near]!.distanceTo(hold) : 0;
  const { geometry, normals, middle, rows } = band(path, body.under, {
    width: SASH_METERS,
    thickness: 0.0065,
    // At both ends the links set the direction of the webbing.
    ends: [
      at(0, 1, 0.12).transformDirection(rest.chest),
      at(-1, 0, 0).transformDirection(rest.chest),
    ],
    lift: (share) => {
      const steps = (share * (path.length - 1) - near) / 5.5;
      return 0.001 + pull * Math.exp(-(steps * steps));
    },
  });
  bin.add(
    'cloth',
    geometry,
    (position) => shade(accent, 0.94 + 0.12 * smoothstep(1.0, 1.4, position.y)),
    'chest',
  );
  const thread = blend(accent, PALETTE.linen, 0.5);
  for (const [outer, inner] of [
    [2, 3],
    [6, 5],
  ] as const) {
    const line = rows.map((row) => row[outer]!.clone().lerp(row[inner]!, 0.3));
    bin.add('cloth', stitches(line, normals), thread, 'chest');
  }
  addLink(bin, top, at(1, 0, 0), at(0.25, 0, 1), SASH_METERS, accent);
  addLink(bin, low, at(0, 1, 0), at(-0.03, 0, 1), SASH_METERS, accent);

  const toChest = rest.chest.clone().invert();
  const height = middle.map((p) => p.clone().applyMatrix4(toChest));
  const place = height.findIndex((p) => p.z > 0 && p.y < 0.15);
  const along = middle[place + 1]!.clone().sub(middle[place - 1]!);
  addBuckle(bin, strapFrame(middle[place]!, along, normals[place]!), SASH_METERS, 'chest');
  bin.add(
    'cloth',
    strapTail(middle.slice(place), normals.slice(place), SASH_METERS, 0.06),
    shade(accent, 1.15),
    'chest',
  );
}

export function addSuit(
  bin: SkinBin,
  body: Body,
  rest: Frames,
  options: { accent: Color; held: boolean; girth: number },
): void {
  const waist = lerp(1, options.girth, 0.8);
  addCloth(bin, body, rest, waist);
  for (const side of SIDES) {
    const sign = signOf(side);
    const [arm, leg] = [body.tube(side, 'arm').field, body.tube(side, 'leg').field];
    addGirth(bin, arm, rest[`fore${side}`], `fore${side}`, {
      height: -STRAPS.fore,
      width: WEBBING_METERS,
      buckleAt: Math.PI * (0.35 * sign + 1),
      count: 20,
    });
    addGirth(bin, leg, rest[`thigh${side}`], `thigh${side}`, {
      height: -STRAPS.thigh,
      width: 0.025,
      buckleAt: sign * 0.5,
      count: 24,
    });
    addSeam(bin, arm, rest[`arm${side}`], -SEAMS.arm, `arm${side}`, body.suit);
    addLegSeam(bin, body, rest, side);
    addRing(
      bin,
      `fore${side}`,
      new Matrix4().setPosition(0, -CUFF.wrist - 0.008, 0),
      oval(0.0405, 0.041),
      { height: 0.026, depth: 0.0075, sides: 32, joint: true },
    );
  }
  addRing(
    bin,
    'pelvis',
    new Matrix4().setPosition(0, SIZE.waistUp + 0.002, 0),
    oval(WAIST.half * waist, WAIST.deep * waist, WAIST.power),
    { height: 0.036, depth: 0.0125, sides: 48, joint: true },
  );
  // The belt of the crate runs under the arms and behind the cushion, all the way around.
  addGirth(bin, body.chest, rest.chest, 'chest', {
    height: STRAPS.chest,
    width: 0.024,
    buckleAt: 0.62,
    count: 36,
    over: body.suit,
  });
  addSeam(bin, body.chest, rest.chest, SEAMS.chest, 'chest', body.chest, 40);
  if (bin.wear > 0.25) addRepair(bin, body, rest);
  addSash(bin, body, rest, options.accent, options.held);
}
