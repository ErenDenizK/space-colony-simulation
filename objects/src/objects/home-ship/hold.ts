import { type Color, ExtrudeGeometry, Path, Shape as Outline, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { hangingDoor, type Leaf } from '../../kit/hall/door';
import {
  crateShell,
  doorHole,
  grabRail,
  lampStrip,
} from '../../kit/hard-parts';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  profileRing,
  rod,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { HOLD, RING_METERS, STAIR } from './plan';
import type { Shape } from './cloak';
import { outward } from './cloak';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const FRONT = HOLD.depth / 2;
const WALL = FRONT - HOLD.set;
const DOOR_Y = HOLD.floor + HOLD.door.height / 2;
const LOCK_Y = HOLD.floor + 0.08 + HOLD.lock.height / 2;

export interface HoldParts {
  leaf: Leaf;
  /** Lamp below the canopy that shines on the ramp, and the one above the small door. */
  porch: Vector3;
  door: Vector3;
  lock: Vector3;
  /** Lower edge of the ramp. */
  rampEnd: number;
}

/** The hard crate: what it carries is worth more than anything else on this world. */
export function addHold(parts: PartBin, footing: Footing, wear: number, random: () => number): HoldParts {
  const { width, depth, bottom, top, radius } = HOLD;
  const height = top - bottom;
  const middle = (top + bottom) / 2;
  const field = (z: number, y: number, w: number, h: number): { z: number; y: number; width: number; height: number; radius: number; isField: true } => ({ z, y, width: w, height: h, radius: 0.22, isField: true });
  const fields = [-1.35, 1.35].flatMap((z) => [field(z, 0.72, 2.3, 1.15), field(z, -0.78, 2.3, 1.15)]);
  crateShell(parts, {
    at: { position: [0, middle, 0] },
    width,
    height,
    depth,
    radius,
    wall: 0.16,
    recess: HOLD.set + 0.05,
    back: 'closed',
    right: fields,
    left: fields,
    hoops: [-2.86, 0, 2.86],
    hoopHalfWidth: 0.08,
    paint: (position, normal) => {
      // Dust that the engines blew up has scoured the lower half.
      const low = 1 - smoothstep(-2.4, 0.4, position.y);
      const blown = low * (0.35 + 0.25 * Math.sin(position.z * 3.1 + position.x * 2.3));
      return shade(blend(PALETTE.shell, PALETTE.canvasSoil, blown * (0.35 + 0.3 * wear)), normal.y < -0.7 ? 0.6 : 1);
    },
    groups: { lining: 'hard' },
    detail: 0.8,
  });
  addFrontWall(parts);
  const leaf = hangingDoor(parts, {
    at: { position: [HOLD.lock.x, LOCK_Y, WALL] },
    width: HOLD.lock.width,
    height: HOLD.lock.height,
    detail: 0.4,
    gauge: false,
  });
  for (const side of [-1, 1])
    grabRail(parts, { at: { position: [HOLD.lock.x + side * 0.8, HOLD.floor + 1.2, WALL] } });
  addLock(parts);
  const rampEnd = addRamp(parts, footing, wear);
  addStair(parts, footing);
  addBelly(parts);
  addRadiator(parts);
  addDoorside(parts, random);
  addNets(parts, random);
  return {
    leaf,
    porch: v(HOLD.door.x, HOLD.top - 0.25, FRONT + 0.6),
    door: v(HOLD.lock.x, HOLD.floor + 2.75, WALL + 0.3),
    lock: v(HOLD.lock.x, HOLD.floor + 2.2, WALL - 1),
    rampEnd,
  };
}

/** The wall with both doors, a step behind the lip of the crate. */
function addFrontWall(parts: PartBin): void {
  const { width, top, bottom, radius, door, lock } = HOLD;
  const y = (top + bottom) / 2;
  const plate = new Outline(roundedRectangle(width - 0.3, top - bottom - 0.3, radius - 0.15, 8));
  const hole = roundedRectangle(door.width, door.height, door.radius, 8).map((p) => p.set(p.x + door.x, p.y + DOOR_Y - y));
  const small = doorHole(lock.width, lock.height).map((p) => p.set(p.x + lock.x, p.y + LOCK_Y - y));
  plate.holes.push(new Path(hole.reverse()), new Path(small.reverse()));
  parts.add(
    'hard',
    new ExtrudeGeometry(plate, { depth: 0.16, bevelEnabled: false }).translate(0, y, WALL - 0.16),
    blend(PALETTE.shellInside, PALETTE.shell, 0.25),
  );
  // The frame of the wide door has a seat for its leaf and a seal that is still good.
  const at = (x: number, up: number, z: number): Vector3 => v(door.x + x, DOOR_Y + up, WALL + z);
  parts.add(
    'hard',
    profileRing(
      { width: door.width, height: door.height, radius: door.radius, cornerSteps: 7 },
      [
        [0, -0.42],
        [0, 0.05],
        [0.03, 0.08],
        [0.16, 0.08],
        [0.2, 0.05],
        [0.2, 0],
      ],
      at,
      { orient: false },
    ),
    (position, normal) => {
      // Crates have knocked the paint off both sides at the height of a hand.
      const knock = Math.exp(-(((position.y - HOLD.floor - 1) / 0.7) ** 2)) * (Math.sin(position.y * 23) > 0.2 ? 1 : 0.4);
      return blend(wornEdges(PALETTE.shellDark)(position, normal), PALETTE.steel, 0.35 * knock);
    },
  );
  parts.add(
    'hard',
    profileRing({ width: door.width, height: door.height, radius: door.radius, cornerSteps: 7 }, [[0.05, 0.082], [0.075, 0.1], [0.1, 0.082]], at, { orient: false }),
    PALETTE.rubber,
  );
  // Stripes at both edges, for whoever backs out with a load.
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i += 1)
      parts.add(
        'hard',
        softBox([0.11, 0.2, 0.012], at(side * (door.width / 2 + 0.29), -1.7 + i * 0.32, 0.006).toArray(), 0),
        i % 2 ? PALETTE.accent : PALETTE.shellDark,
      );
}

/** The room behind the small door, in which people leave their suits. */
function addLock(parts: PartBin): void {
  const { lock, floor } = HOLD;
  const [near, far] = [WALL - 0.17, WALL - 2.4];
  const [w, h] = [2.1, 2.5];
  const z = (near + far) / 2;
  const add = (size: [number, number, number], at: [number, number, number], color = PALETTE.shellInside): void => {
    parts.add('lock', softBox(size, at, 0), color);
  };
  for (const side of [-1, 1]) add([0.03, h, near - far], [lock.x + (side * w) / 2, floor + h / 2, z]);
  add([w, h, 0.03], [lock.x, floor + h / 2, far]);
  add([w, 0.03, near - far], [lock.x, floor + h, z]);
  add([w, 0.04, near - far], [lock.x, floor + 0.04, z], PALETTE.fitting);
  // Suits on their hooks, in the colors of the bands that tell whose they are.
  [PALETTE.canvas, PALETTE.linen, PALETTE.canvas].forEach((cloth, i) => {
    add([0.24, 1.05, 0.34], [lock.x - w / 2 + 0.2, floor + 1.25, near - 0.5 - i * 0.55], cloth);
    add([0.25, 0.1, 0.35], [lock.x - w / 2 + 0.2, floor + 1.5, near - 0.5 - i * 0.55], [PALETTE.wool, PALETTE.ink, PALETTE.accent][i]!);
  });
  add([0.6, 1.3, 0.05], [lock.x + 0.2, floor + 1.1, far + 0.04], PALETTE.shell);
  lampStrip(parts, { at: { position: [lock.x, floor + 2.32, WALL + 0.12], facing: [0, -0.8, 0.6] }, groups: { glow: 'doorlamp', lining: 'hard' } });
}

/** The leaf of the wide door lies on the ground. Its cleats are bright where wheels have run. */
function addRamp(parts: PartBin, footing: Footing, wear: number): number {
  const { door, floor } = HOLD;
  const hinge = v(door.x, floor - 0.06, FRONT + 0.06);
  const drop = floor - 0.02;
  const length = door.height;
  const slope = Math.asin(drop / length);
  const [sin, cos] = [Math.sin(slope), Math.cos(slope)];
  const at = (x: number, y: number, z: number): Vector3 =>
    v(hinge.x + x, hinge.y + y * cos - z * sin, hinge.z + y * sin + z * cos);
  const half = door.width / 2 - 0.03;
  const r = door.radius;
  const outline = new Outline();
  outline.moveTo(-half, 0);
  outline.lineTo(half, 0);
  outline.lineTo(half, length - r);
  outline.quadraticCurveTo(half, length, half - r, length);
  outline.lineTo(-half + r, length);
  outline.quadraticCurveTo(-half, length, -half, length - r);
  outline.closePath();
  const plate = new ExtrudeGeometry(outline, { depth: 0.13, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 6 });
  const position = plate.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const p = at(position.getX(i), position.getZ(i) - 0.13, position.getY(i));
    position.setXYZ(i, p.x, p.y, p.z);
  }
  // The outline was drawn in a mirrored plane, so its faces are turned.
  const index = plate.index;
  if (!index) for (let i = 0; i < position.count; i += 3) {
    const a = [position.getX(i), position.getY(i), position.getZ(i)] as const;
    position.setXYZ(i, position.getX(i + 1), position.getY(i + 1), position.getZ(i + 1));
    position.setXYZ(i + 1, ...a);
  }
  plate.computeVertexNormals();
  parts.add('hard', plate, blend(PALETTE.shellDark, PALETTE.shell, 0.4));
  // Boards between the cleats, paler where people walk and wheels run.
  const boards = 21;
  const pitch = (length - 0.3) / boards;
  for (let i = 0; i < boards; i += 1) {
    const z = 0.12 + (i + 0.5) * pitch;
    const narrow = Math.max(0, z - (length - r)) * 0.5;
    const w = half - 0.12 - narrow;
    const row = (x: number): Vector3[] => [at(x, 0.02, z - pitch * 0.44), at(x, 0.045, z - pitch * 0.4), at(x, 0.045, z + pitch * 0.4), at(x, 0.02, z + pitch * 0.44)];
    const xs = [-1, -0.62, -0.42, -0.2, 0.2, 0.42, 0.62, 1].map((u) => u * w);
    parts.add('hard', gridSurface(xs.map(row)), (_p, _n, k) => {
      const x = xs[Math.floor(k / 4)]!;
      const track = Math.exp(-(((Math.abs(x) - 0.85) / 0.35) ** 2));
      const tone = 0.9 + 0.12 * Math.sin(i * 5.3);
      return blend(shade(blend(PALETTE.wood, PALETTE.ballast, 0.55), tone * 0.8), PALETTE.linen, (0.18 + 0.25 * wear) * track);
    });
  }
  for (const side of [-1, 1]) {
    parts.add('hard', rod(at(side * (half - 0.05), 0.05, 0.1), at(side * (half - 0.05), 0.05, length - r), 0.045, 7), PALETTE.accent);
    // The chains that lowered it hang slack now.
    const eye = at(side * (half + 0.02), 0.06, length * 0.62);
    parts.add('fittings', softBox([0.08, 0.1, 0.12], eye.toArray(), 0), PALETTE.steel);
    const high = v(hinge.x + side * (door.width / 2 + 0.14), floor + 2.9, WALL + 0.1);
    parts.add('fittings', rod(high, eye, 0.018, 5), PALETTE.steel);
    parts.add('fittings', softBox([0.12, 0.16, 0.12], high.toArray(), 0.02), PALETTE.fitting);
  }
  const end = hinge.z + length * cos;
  const loop = boxLoop(v(hinge.x, 0, end - 0.35), half * 2 - 0.1, 0.7, 0.3, 0);
  soilLip(parts, footing, loop, { heightMeters: 0.06, reachMeters: 0.35, overlapMeters: 0.05, detail: 0.5, seed: 4 });
  contactShade(parts, boxLoop(v(hinge.x, 0, hinge.z + 2.9), half * 2, 2.2, 0.2, 0), { reachMeters: 0.4, strength: 0.7, detail: 0.3, steps: 3 });
  return end;
}

/** A landing and a stair with a rail, beside the ramp and out of the way of the loads. */
function addStair(parts: PartBin, footing: Footing): void {
  const { lock, floor } = HOLD;
  const { x } = lock;
  const { landing, treads, run, width } = STAIR;
  const box = (size: [number, number, number], at: [number, number, number], color: Color, radius = 0): void => {
    parts.add('hard', softBox(size, at, radius), color);
  };
  const boards = (from: number, to: number, y: number, wide: number, count: number): void => {
    const pitch = (to - from) / count;
    for (let i = 0; i < count; i += 1)
      box([wide, 0.045, pitch - 0.018], [x, y - 0.022, from + (i + 0.5) * pitch], shade(blend(PALETTE.wood, PALETTE.ballast, 0.5), 0.86 + 0.1 * Math.sin(i * 4.1)));
  };
  const top = floor + 0.02;
  const [z0, z1] = [FRONT + 0.03, FRONT + landing];
  boards(z0, z1, top, 1.56, 7);
  for (const side of [-1, 1]) box([0.07, 0.16, landing], [x + side * 0.82, top - 0.07, (z0 + z1) / 2], PALETTE.shell, 0.012);
  box([1.7, 0.16, 0.07], [x, top - 0.09, z1], PALETTE.shell, 0.012);
  // Two boards for each tread, paler in the middle than at the sides.
  const rise = top / (treads + 1);
  for (let i = 1; i <= treads; i += 1) {
    const z = z1 + (i - 0.5) * run;
    boards(z - run / 2, z + run / 2 + 0.02, top - i * rise, width - 0.08, 2);
  }
  const slope = Math.atan2(rise * treads, run * treads);
  const long = Math.hypot(rise * treads, run * treads) + 0.3;
  const middle = [z1 + (run * treads) / 2, top - (rise * (treads + 1)) / 2] as const;
  const rail = (a: Vector3, b: Vector3, radius: number, color: Color): unknown => parts.add('hard', rod(a, b, radius, 7), color);
  const end = z1 + run * treads;
  for (const side of [-1, 1]) {
    const cheek = x + side * (width / 2);
    parts.add('hard', softBox([0.05, 0.22, long], [cheek, middle[1] - 0.02, middle[0]], 0.01, [slope, 0, 0]), PALETTE.shell);
    // One rail runs from the wall over the landing and down to the ground.
    const post = x + side * 0.8;
    const foot = x + side * (width / 2 + 0.02);
    const high = 1;
    rail(v(post, top, z0 + 0.12), v(post, top + high, z0 + 0.12), 0.024, PALETTE.shellDark);
    rail(v(post, top - 0.1, z1 - 0.03), v(post, top + high, z1 - 0.03), 0.026, PALETTE.shellDark);
    rail(v(foot, 0.1, end - 0.16), v(foot, high + rise * 0.9, end - 0.16), 0.026, PALETTE.shellDark);
    rail(v(post, top + high, z0 + 0.12), v(post, top + high, z1 - 0.03), 0.023, PALETTE.accent);
    rail(v(post, top + high, z1 - 0.03), v(foot, high + rise * 0.9, end - 0.16), 0.023, PALETTE.accent);
    rail(v(post, top + 0.52, z0 + 0.12), v(post, top + 0.52, z1 - 0.03), 0.013, PALETTE.steel);
    rail(v(post, top + 0.52, z1 - 0.03), v(foot, high + rise * 0.9 - 0.48, end - 0.16), 0.013, PALETTE.steel);
    // The landing stands on two legs of its own.
    const leg = v(post - side * 0.08, 0, z1 - 0.1);
    rail(leg.clone().setY(0.04), leg.clone().setY(top - 0.1), 0.045, PALETTE.shellDark);
    box([0.3, 0.05, 0.3], [leg.x, 0.02, leg.z], PALETTE.fitting);
    soilLip(parts, footing, boxLoop(leg, 0.3, 0.3, 0.04, 0), { heightMeters: 0.07, reachMeters: 0.16, overlapMeters: 0.05, detail: 0.25, seed: side });
  }
  contactShade(parts, boxLoop(v(x, 0, z1 + 1), 1.2, 2, 0.1, 0), { reachMeters: 0.4, strength: 0.6, detail: 0.3, steps: 3 });
}

/** What hangs beside the doors, where people pass all day: a hose, a switch, and the week's lists. */
function addDoorside(parts: PartBin, random: () => number): void {
  const { lock, door, floor } = HOLD;
  const at = (x: number, y: number, z: number): [number, number, number] => [x, floor + y, WALL + z];
  const add = (size: [number, number, number], place: [number, number, number], color: Color, radius = 0): void => {
    parts.add('hard', softBox(size, place, radius), color);
  };
  // A board with notes. Whoever comes back reads it before anything else.
  const board = lock.x + 1.32;
  add([0.62, 0.82, 0.04], at(board, 1.62, 0.02), PALETTE.shellDark, 0.012);
  const notes = [PALETTE.linen, PALETTE.canvas, PALETTE.accent, PALETTE.linen, blend(PALETTE.leaf, PALETTE.linen, 0.6), PALETTE.linen, blend(PALETTE.wool, PALETTE.linen, 0.5)];
  notes.forEach((color, i) => {
    const [column, row] = [i % 3, Math.floor(i / 3)];
    parts.add(
      'hard',
      softBox([0.13, 0.16 + 0.04 * random(), 0.006], at(board - 0.18 + column * 0.18, 1.86 - row * 0.24, 0.045), 0, [0, 0, (random() - 0.5) * 0.16]),
      color,
    );
  });
  // A bench below it, to brush the dust from one's legs, with a brush.
  add([0.8, 0.05, 0.3], at(board, 0.46, 0.17), PALETTE.wood);
  for (const side of [-1, 1]) add([0.05, 0.2, 0.26], at(board + side * 0.3, 0.34, 0.13), PALETTE.shellDark);
  add([0.24, 0.07, 0.09], at(board - 0.2, 0.52, 0.18), PALETTE.accent, 0.02);
  // The switch box of the wide door, with a lever where hands reach.
  const box = door.x + door.width / 2 + 0.62;
  add([0.34, 0.46, 0.14], at(box, 1.45, 0.07), PALETTE.shell, 0.025);
  add([0.05, 0.24, 0.05], at(box + 0.08, 1.5, 0.18), PALETTE.accent, 0.012);
  add([0.12, 0.09, 0.012], at(box - 0.08, 1.56, 0.146), PALETTE.linen);
  parts.add('hard', rod(v(box, floor + 1.68, WALL + 0.05), v(box, floor + 3.6, WALL + 0.05), 0.022, 6), PALETTE.shellDark);
  // A reel with the hose that fills whatever drives away from here.
  const reel = v(-HOLD.width / 2 + 0.72, floor + 1.35, WALL + 0.14);
  for (const [radius, depth, color] of [
    [0.33, 0.03, PALETTE.shellDark],
    [0.27, 0.16, PALETTE.rubber],
  ] as const)
    parts.add('hard', rod(reel.clone().setZ(reel.z - depth), reel.clone().setZ(reel.z + depth), radius, 16), color);
  parts.add('hard', rod(reel.clone().setZ(WALL), reel.clone().setZ(reel.z + 0.2), 0.05, 8), PALETTE.accent);
}

/** Two folding panels that give the warmth of 80 people to the sky, on the wall away from the sun. */
function addRadiator(parts: PartBin): void {
  const z = -HOLD.depth / 2;
  const y = (HOLD.top + HOLD.bottom) / 2 + 0.1;
  for (const x of [-2.1, 2.1]) {
    parts.add('hard', softBox([3.3, 2.9, 0.05], [x, y, z - 0.2], 0.012), PALETTE.shellInside);
    for (let i = 0; i < 9; i += 1)
      parts.add('hard', softBox([0.045, 2.84, 0.09], [x + (i - 4) * 0.39, y, z - 0.24], 0), i % 4 ? PALETTE.linen : PALETTE.shellDark);
    for (const up of [-1, 1]) parts.add('hard', rod(v(x - 1.7, y + up * 1.5, z - 0.2), v(x + 1.7, y + up * 1.5, z - 0.2), 0.05, 8), PALETTE.steel);
    for (const side of [-1, 1]) parts.add('hard', softBox([0.12, 0.12, 0.2], [x + side * 1.2, y + 1.5, z - 0.1], 0), PALETTE.shellDark);
  }
}

/** The floor of the crate is a frame of beams, dark from the fire of four engines. */
function addBelly(parts: PartBin): void {
  const { width, depth, bottom } = HOLD;
  const soot = shade(PALETTE.fitting, 0.9);
  for (const x of [-3.2, 0, 3.2]) parts.add('hard', softBox([0.24, 0.3, depth - 0.4], [x, bottom - 0.13, 0], 0), soot);
  for (const z of [-3, -1, 1, 3]) parts.add('hard', softBox([width - 1.6, 0.16, 0.16], [0, bottom - 0.07, z], 0), soot);
}

/** Nets with rolled mats and spare webbing on the wall toward the mast. */
function addNets(parts: PartBin, random: () => number): void {
  const x = -HOLD.width / 2 - 0.02;
  for (let i = 0; i < 3; i += 1) {
    const z = 0.2 + i * 0.62;
    const y = 2.05;
    const color = [PALETTE.canvas, PALETTE.ballast, PALETTE.canvasSoil][i]!;
    parts.add('canvas', rod(v(x - 0.2, y - 0.65, z), v(x - 0.2, y + 0.55 + random() * 0.2, z), 0.19, 10), color);
    for (const up of [-0.35, 0.25]) parts.add('canvas', rod(v(x - 0.2, y + up - 0.03, z), v(x - 0.2, y + up + 0.03, z), 0.2, 10), PALETTE.webbing);
  }
}

/** Beams that carry the ring of the cloak out over the walls of the hold. */
export function addRingBeams(parts: PartBin, shape: Shape, origin: Vector3): void {
  const center = shape.middle(0).add(origin);
  const reach = shape.radius(0);
  const y = RING_METERS - 0.17;
  const around = 40;
  const ring = (r: number, up: number): Vector3[] =>
    Array.from({ length: around }, (_, i) => center.clone().addScaledVector(outward((i / around) * Math.PI * 2), r).setY(up));
  parts.add('hard', gridSurface([ring(0.01, y), ring(reach * 0.5, y), ring(reach, y)], { closed: true }), shade(PALETTE.shellDark, 0.85));
  for (let i = 0; i < 16; i += 1) {
    const out = outward((i / 16) * Math.PI * 2 + 0.1);
    const from = center.clone().addScaledVector(out, 2.2).setY(y - 0.12);
    const to = center.clone().addScaledVector(out, reach - 0.05).setY(y - 0.08);
    const angle = Math.atan2(out.x, out.z);
    const long = from.distanceTo(to);
    parts.add('hard', softBox([0.12, 0.24, long], from.lerp(to, 0.5).toArray(), 0, [0, angle, 0]), PALETTE.shellDark);
  }
}
