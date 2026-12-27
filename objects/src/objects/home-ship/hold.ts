import {
  CatmullRomCurve3,
  type Color,
  ExtrudeGeometry,
  Path,
  Shape as Outline,
  Vector3,
} from 'three';
import type { Footing } from '../../contract';
import { hangingDoor, type Leaf } from '../../kit/hall/door';
import { crateShell, doorHole, grabRail, lampStrip } from '../../kit/hard-parts';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { HOLD, type HoldPlan, POD_ASIDE, STAIR } from './plan';
import type { Shape } from './cloak';
import { MovedBin, outward, SMALL } from './cloak';
import { addDrift } from './legs';
import { type Beam, cord, rod } from './shapes';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const FRONT = HOLD.depth / 2;
const WALL = FRONT - HOLD.set;
const DOOR_Y = HOLD.floor + HOLD.door.height / 2;

type Lock = NonNullable<HoldPlan['lock']>;

/** The small door, with the lamp above it and the one behind it. */
export interface Entry {
  leaf: Leaf;
  /** The lamp above it, and what the landing throws back to the canopy. */
  beams: Beam[];
  inside: Vector3;
  /** Middle of the threshold, on the landing in front of it. */
  threshold: Vector3;
}

const lockY = (lock: Lock): number => HOLD.floor + 0.08 + lock.height / 2;

/** The hard crate: what it carries is worth more than anything else on this world. */
export function addHold(
  parts: PartBin,
  plan: HoldPlan,
  footing: Footing,
  wear: number,
  random: () => number,
): Entry | null {
  const { width, depth, bottom, top, radius, lock } = plan;
  const height = top - bottom;
  const middle = (top + bottom) / 2;
  const field = (
    z: number,
    y: number,
    w: number,
    h: number,
  ): { z: number; y: number; width: number; height: number; radius: number; isField: true } => ({
    z,
    y,
    width: w,
    height: h,
    radius: 0.22,
    isField: true,
  });
  const fields = [-1.35, 1.35].flatMap((z) => [
    field(z, 0.72, 2.3, 1.15),
    field(z, -0.78, 2.3, 1.15),
  ]);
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
      return shade(
        blend(PALETTE.shell, PALETTE.canvasSoil, blown * (0.35 + 0.3 * wear)),
        normal.y < -0.7 ? 0.6 : 1,
      );
    },
    groups: { lining: 'hard' },
    detail: 0.8,
  });
  // Longerons where flat walls meet the round corners. They also close that seam, which opens from
  // afar because each side of it is drawn more plainly on its own.
  for (const side of [-1, 1])
    for (const up of [-1, 1]) {
      parts.add(
        'hard',
        softBox(
          [0.12, 0.5, depth - 0.8],
          [side * (width / 2 - 0.12), middle + up * (height / 2 - radius), 0],
          0,
        ),
        PALETTE.shellInside,
      );
      parts.add(
        'hard',
        softBox(
          [0.5, 0.12, depth - 0.8],
          [side * (width / 2 - radius), middle + up * (height / 2 - 0.12), 0],
          0,
        ),
        PALETTE.shellInside,
      );
    }
  addFrontWall(parts, plan);
  addRamp(parts, plan, footing, wear);
  addBelly(parts, plan);
  addRadiators(parts, plan);
  addDoorside(parts, plan);
  addRack(parts, plan);
  addBelow(parts, plan, footing);
  if (!lock) return null;
  const leaf = hangingDoor(parts, {
    at: { position: [lock.x, lockY(lock), WALL] },
    width: lock.width,
    height: lock.height,
    detail: 0.4,
    gauge: false,
  });
  for (const side of [-1, 1])
    grabRail(parts, { at: { position: [lock.x + side * 0.8, HOLD.floor + 1.2, WALL] } });
  addLock(parts, lock, true);
  addStair(parts, lock, footing);
  addBoard(parts, lock.x + 1.32, random);
  return {
    leaf,
    beams: doorBeams(v(lock.x, 0, 0)).slice(0, 1),
    inside: v(lock.x, HOLD.floor + 2, WALL - 1),
    threshold: v(lock.x, HOLD.floor + 0.02, WALL),
  };
}

/** Tilted toward the leaf, so that whoever comes home sees its handle. */
const doorBeams = (by: Vector3): Beam[] => [
  {
    position: v(0, HOLD.floor + 2.24, WALL + 0.38).add(by),
    target: v(0, HOLD.floor + 0.3, WALL + 1).add(by),
    halfAngle: 1.2,
    intensity: 2.4,
    isLamp: true,
  },
  {
    position: v(0, HOLD.floor + 0.3, WALL + 1.2).add(by),
    target: v(0, HOLD.floor + 3, WALL + 1.8).add(by),
    halfAngle: 1.2,
    intensity: 4,
    isLamp: false,
  },
];

/** The work lamp over the ramp, and what hold and ramp throw up to the canopy and back to the wall. */
export const rampBeams = ({ door }: HoldPlan, x = 0): Beam[] => [
  {
    position: v(x + door.x, HOLD.top - 0.35, WALL + 0.4),
    target: v(x + door.x, 0, FRONT + 3.4),
    halfAngle: 0.9,
    intensity: 55,
    isLamp: true,
  },
  {
    position: v(x + door.x, HOLD.floor + 0.8, FRONT + 0.4),
    target: v(x + door.x, HOLD.top + 2, FRONT + 2.8),
    halfAngle: 1.2,
    intensity: 45,
    isLamp: false,
  },
  {
    position: v(x + door.x + 0.9, HOLD.floor + 2.1, FRONT + 3),
    target: v(x + door.x + 1.4, HOLD.floor + 2.1, WALL),
    halfAngle: 1.2,
    intensity: 15,
    isLamp: false,
  },
];

/** From the threshold to the edge of the landing, and to where the stair has ended. */
export const WAY_IN = {
  floorMeters: HOLD.set + STAIR.landing,
  outMeters: HOLD.set + STAIR.landing + STAIR.treads * STAIR.run + 0.25,
  inMeters: 1.35,
  sillMeters: 0.04,
} as const;

/** Space that a gate takes, from its floor and the middle of its front lip. */
export const GATE = { width: 2.7, depth: 2.4, below: 0.25, above: 2.5 } as const;

/**
 * The crate that every home has too, with its door and a stair, for a cloak that stands on the
 * ground. `at` is the middle of its front lip, on the floor.
 */
export function addGate(parts: PartBin, footing: Footing, at: Vector3): Entry {
  const by = at.clone().sub(v(0, HOLD.floor, FRONT));
  const moved = new MovedBin(parts, by);
  const lock = { x: 0, width: HOLD.lock.width, height: HOLD.lock.height };
  const height = GATE.above + GATE.below;
  const y = HOLD.floor - GATE.below + height / 2;
  crateShell(moved, {
    at: { position: [0, y, FRONT - GATE.depth / 2] },
    width: GATE.width,
    height,
    depth: GATE.depth,
    radius: 0.34,
    recess: HOLD.set + 0.05,
    bulkhead: {
      at: HOLD.set,
      hole: doorHole(lock.width, lock.height).map((p) => p.set(p.x, p.y + lockY(lock) - y)),
    },
    groups: { lining: 'hard' },
    detail: 0.5,
  });
  const leaf = hangingDoor(moved, {
    at: { position: [0, lockY(lock), WALL] },
    width: lock.width,
    height: lock.height,
    detail: 0.4,
    gauge: false,
  });
  leaf.hinge.position.add(by);
  for (const side of [-1, 1])
    grabRail(moved, { at: { position: [side * 0.8, HOLD.floor + 1.2, WALL] } });
  addLock(moved, lock);
  addStair(moved, lock, footing);
  return {
    leaf,
    beams: doorBeams(by),
    inside: v(0, HOLD.floor + 2, WALL - 1).add(by),
    threshold: v(0, HOLD.floor + 0.02, WALL).add(by),
  };
}

/**
 * Cover plates over the wires and pipes in the front wall. They also give the evening something to
 * lie on: light is kept at corners, and a plain wall has none between its doors.
 */
function addCovers(parts: PartBin, { width, door, lock }: HoldPlan): void {
  const [left, right] = [-1, 1].map((side) => door.x + side * (door.width / 2 + 0.43)) as [
    number,
    number,
  ];
  const edge = width / 2 - 0.36;
  const covers: [from: number, to: number, low: number, high: number][] = [
    [-edge, left, 1.7, 3.55],
    [-edge, left, 3.62, 5.3],
  ];
  if (lock) {
    const [near, far] = [lock.x - 0.9, lock.x + 0.96];
    covers.push([right, near, 1.62, 3.55], [right, near, 3.62, 5.3]);
    covers.push([near + 0.07, far - 0.07, 3.92, 5.3]);
    covers.push([far, edge, 1.62, 3.55], [far, edge, 3.62, 5.3]);
  }
  covers.forEach(([from, to, low, high], i) =>
    parts.add(
      'hard',
      softBox(
        [to - from, high - low, 0.06],
        [(from + to) / 2, (low + high) / 2, WALL - 0.008],
        0.012,
      ),
      shade(blend(PALETTE.shellInside, PALETTE.shell, 0.25), i % 3 ? 1.04 : 0.97),
    ),
  );
}

/** The wall with both doors, a step behind the lip of the crate. */
function addFrontWall(parts: PartBin, plan: HoldPlan): void {
  const { width, top, bottom, radius, door, lock } = plan;
  const y = (top + bottom) / 2;
  const plate = new Outline(roundedRectangle(width - 0.3, top - bottom - 0.3, radius - 0.15, 8));
  // The frame covers the edge of the plate, which would lie in the same place otherwise.
  const hole = roundedRectangle(door.width + 0.12, door.height + 0.12, door.radius + 0.06, 8).map(
    (p) => p.set(p.x + door.x, p.y + DOOR_Y - y),
  );
  plate.holes.push(new Path(hole.reverse()));
  if (lock) {
    const small = doorHole(lock.width, lock.height).map((p) =>
      p.set(p.x + lock.x, p.y + lockY(lock) - y),
    );
    plate.holes.push(new Path(small.reverse()));
  }
  parts.add(
    'hard',
    new ExtrudeGeometry(plate, { depth: 0.16, bevelEnabled: false }).translate(0, y, WALL - 0.16),
    shade(PALETTE.shell, 0.86),
  );
  addCovers(parts, plan);
  // The frame of the wide door has a seat for its leaf and a seal that is still good.
  const at = (x: number, up: number, z: number): Vector3 => v(door.x + x, DOOR_Y + up, WALL + z);
  parts.add(
    'hard',
    profileRing(
      { width: door.width, height: door.height, radius: door.radius, cornerSteps: 7 },
      [
        [0.2, 0],
        [0.2, 0.05],
        [0.16, 0.08],
        [0.03, 0.08],
        [0, 0.05],
        [0, -0.42],
      ],
      at,
      { orient: false },
    ),
    (position, normal) => {
      // Crates have knocked the paint off both sides at the height of a hand.
      const knock =
        Math.exp(-(((position.y - HOLD.floor - 1) / 0.7) ** 2)) *
        (Math.sin(position.y * 23) > 0.2 ? 1 : 0.4);
      return blend(wornEdges(PALETTE.shellDark)(position, normal), PALETTE.steel, 0.35 * knock);
    },
  );
  parts.add(
    'hard',
    profileRing(
      { width: door.width, height: door.height, radius: door.radius, cornerSteps: 7 },
      [
        [0.1, 0.082],
        [0.075, 0.1],
        [0.05, 0.082],
      ],
      at,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  // The work lamps for the ramp, between the frame and the edge of the crate.
  for (const side of [-1, 1])
    lampStrip(parts, {
      at: {
        position: [door.x + side * 1.05, DOOR_Y + door.height / 2 + 0.33, WALL + 0.05],
        facing: [0, -0.6, 0.8],
      },
      length: 1.3,
      groups: { glow: 'doorlamp', lining: 'hard' },
    });
  // Stripes at both edges, for whoever backs out with a load.
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i += 1)
      parts.add(
        'hard',
        softBox(
          [0.11, 0.2, 0.012],
          at(side * (door.width / 2 + 0.29), -1.7 + i * 0.32, 0.006).toArray(),
          0,
        ),
        i % 2 ? PALETTE.accent : PALETTE.shellDark,
      );
}

/** The room behind the small door, in which people leave their suits. */
function addLock(parts: PartBin, lock: Lock, hasStair = false): void {
  const { floor } = HOLD;
  const [near, far] = [WALL - 0.17, WALL - 1.95];
  // Well within the crate, or its walls would shine past the edge of the plate from afar.
  const [w, h] = [1.6, 2.16];
  const z = (near + far) / 2;
  const add = (
    size: [number, number, number],
    at: [number, number, number],
    color = PALETTE.shellInside,
  ): void => {
    parts.add('lock', softBox(size, at, 0), color);
  };
  for (const side of [-1, 1])
    add([0.03, h, near - far], [lock.x + (side * w) / 2, floor + h / 2, z]);
  addInnerDoor(parts, lock, far, hasStair);
  add([w, 0.03, near - far], [lock.x, floor + h, z]);
  add([w, 0.04, near - far], [lock.x, floor + 0.04, z], PALETTE.fitting);
  // Suits on their hooks, in the colors of the bands that tell whose they are.
  [PALETTE.canvas, PALETTE.linen, PALETTE.canvas].forEach((cloth, i) => {
    add([0.24, 1.05, 0.34], [lock.x - w / 2 + 0.2, floor + 1.25, near - 0.4 - i * 0.5], cloth);
    add(
      [0.25, 0.1, 0.35],
      [lock.x - w / 2 + 0.2, floor + 1.5, near - 0.4 - i * 0.5],
      [PALETTE.wool, PALETTE.ink, PALETTE.accent][i]!,
    );
  });
  lampStrip(parts, {
    at: { position: [lock.x, floor + 2.24, WALL + 0.12], facing: [0, -0.8, 0.6] },
    groups: { glow: 'doorlamp', lining: 'hard' },
  });
}

/**
 * The door from the lock into the ship. It stays closed while the outer one opens, so it has a pane,
 * and behind that one sees where people go: up to the others, or into the room of the kitchen.
 */
function addInnerDoor(parts: PartBin, { x }: Lock, z: number, hasStair: boolean): void {
  const { floor } = HOLD;
  const add = (
    size: [number, number, number],
    [ax, ay, az]: [number, number, number],
    color: Color,
    turn: [number, number, number] = [0, 0, 0],
  ): void => {
    parts.add('lock', softBox(size, [x + ax, floor + ay, z + az], 0, turn), color);
  };
  const wall = PALETTE.shellInside;
  const [w, h] = [1.6, 2.16];
  // Beside the suits, so that these do not hide it.
  const at = 0.2;
  const [half, top] = [0.42, 1.98];
  const [left, right] = [at - half - 0.05, at + half + 0.05];
  add([left + w / 2, h, 0.03], [(left - w / 2) / 2, h / 2, 0], wall);
  add([w / 2 - right, h, 0.03], [(right + w / 2) / 2, h / 2, 0], wall);
  add([right - left, h - top, 0.03], [at, (h + top) / 2, 0], wall);
  for (const side of [-1, 1])
    add([0.05, top, 0.09], [at + side * (half + 0.03), top / 2, 0.03], PALETTE.shellDark);
  add([right - left, 0.05, 0.09], [at, top, 0.03], PALETTE.shellDark);
  // The leaf around its tall pane.
  const [pane, low, high] = [0.25, 0.62, 1.72];
  const green = blend(PALETTE.shell, PALETTE.shellInside, 0.15);
  for (const side of [-1, 1])
    add([half - pane, top, 0.05], [at + (side * (half + pane)) / 2, top / 2, 0.01], green);
  add([pane * 2, low, 0.05], [at, low / 2, 0.01], green);
  add([pane * 2, top - high, 0.05], [at, (top + high) / 2, 0.01], green);
  add([0.05, 0.26, 0.06], [at - half + 0.1, 1.05, 0.06], PALETTE.accent);
  // What lies behind it.
  const deep = hasStair ? 1.15 : 0.45;
  const warm = blend(PALETTE.lining, PALETTE.accent, 0.12);
  add([w, h, 0.03], [0, h / 2, -deep], warm);
  add([w, 0.04, deep], [0, 0.02, -deep / 2], blend(PALETTE.wood, PALETTE.ballast, 0.35));
  for (const side of [-1, 1]) add([0.03, h, deep], [(side * w) / 2, h / 2, -deep / 2], warm);
  if (!hasStair) return;
  for (let i = 0; i < 9; i += 1)
    add([0.2, 0.045, 0.62], [at + 0.42 - i * 0.13, 0.2 + i * 0.23, -0.62], PALETTE.wood);
  const slope = Math.atan2(0.23, 0.13);
  for (const side of [-0.93, -0.31])
    add([2.3, 0.05, 0.05], [at - 0.12, 1.12, side], PALETTE.woodDark, [0, 0, -slope]);
  add([2, 0.04, 0.04], [at - 0.02, 1.85, -0.3], PALETTE.accent, [0, 0, -slope]);
}

/** The leaf of the wide door lies on the ground. Its cleats are bright where wheels have run. */
function addRamp(parts: PartBin, { door, floor }: HoldPlan, footing: Footing, wear: number): void {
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
  const plate = new ExtrudeGeometry(outline, {
    depth: 0.13,
    bevelSize: 0.015,
    bevelThickness: 0.015,
    bevelSegments: 1,
    curveSegments: 6,
  });
  const position = plate.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const p = at(position.getX(i), position.getZ(i) - 0.13, position.getY(i));
    position.setXYZ(i, p.x, p.y, p.z);
  }
  // The outline was drawn in a mirrored plane, so its faces are turned.
  const index = plate.index;
  if (!index)
    for (let i = 0; i < position.count; i += 3) {
      const a = [position.getX(i), position.getY(i), position.getZ(i)] as const;
      position.setXYZ(i, position.getX(i + 1), position.getY(i + 1), position.getZ(i + 1));
      position.setXYZ(i + 1, ...a);
    }
  plate.computeVertexNormals();
  // Its paint has gone where chains and wheels have rubbed it, and the bare metal is gray.
  parts.add('footing', plate, (position) =>
    blend(
      blend(PALETTE.shell, PALETTE.shellInside, 0.25),
      PALETTE.steel,
      0.45 * smoothstep(0.35, 0.9, 0.5 + 0.5 * Math.sin(position.x * 3.1 + position.z * 1.7)),
    ),
  );
  // Boards between the cleats, paler where people walk and wheels run.
  const boards = 21;
  const pitch = (length - 0.3) / boards;
  for (let i = 0; i < boards; i += 1) {
    const z = 0.12 + (i + 0.5) * pitch;
    const narrow = Math.max(0, z - (length - r)) * 0.5;
    const w = half - 0.12 - narrow;
    const row = (x: number): Vector3[] => [
      at(x, 0.02, z - pitch * 0.44),
      at(x, 0.045, z - pitch * 0.4),
      at(x, 0.045, z + pitch * 0.4),
      at(x, 0.02, z + pitch * 0.44),
    ];
    const xs = [-1, -0.62, -0.42, -0.2, 0.2, 0.42, 0.62, 1].map((u) => u * w);
    parts.add('footing', gridSurface(xs.map(row)), (_p, _n, k) => {
      const x = xs[Math.floor(k / 4)]!;
      const track = Math.exp(-(((Math.abs(x) - 0.85) / 0.35) ** 2));
      const tone = 0.92 + 0.1 * Math.sin(i * 5.3);
      return blend(
        shade(blend(PALETTE.ballast, PALETTE.shellInside, 0.5), tone * 0.92),
        PALETTE.linen,
        (0.2 + 0.25 * wear) * track,
      );
    });
  }
  // Dust that boots and wheels have carried up lies along both edges, and thick at the foot. Between
  // them, some is left in the gaps of the boards.
  for (const side of [-1, 1])
    addDrift(
      parts,
      (along, out) => {
        const wide = 0.05 + 0.4 * (1 - along) ** 1.6;
        return at(side * (half - 0.1 - (1 - out) * wide), 0.052, length - 0.3 - 2.9 * along);
      },
      { seed: side, steps: 17, fray: 0.5 },
    );
  addDrift(
    parts,
    (along, out) => {
      const x = (along - 0.5) * 2 * (half - 0.16);
      const deep = 0.3 + 0.24 * Math.abs(2 * along - 1) ** 2 + 0.07 * Math.sin(along * 7);
      const bend = Math.max(0, Math.abs(x) - (half - r)) * 0.5;
      return at(x, 0.056, length - 0.14 - bend - (1 - out) * deep);
    },
    { seed: 4, steps: 27, fray: 0.45 },
  );
  for (let i = 1; i < 9; i += 1) {
    const z = 0.12 + (boards - i) * pitch;
    const [from, to] = [Math.sin(i * 7.3), Math.sin(i * 3.1 + 2)].sort((one, two) => one - two);
    addDrift(
      parts,
      (along, out) => at((half - 0.3) * lerp(from!, to!, along), 0.047, z + (out - 0.5) * 0.075),
      { seed: i, steps: 7, fray: 0.4 },
    );
  }
  for (const side of [-1, 1]) {
    parts.add(
      'footing',
      rod(
        at(side * (half - 0.05), 0.05, 0.1),
        at(side * (half - 0.05), 0.05, length - r),
        0.045,
        7,
      ),
      PALETTE.accent,
    );
    // The chains that lowered it hang slack now.
    const eye = at(side * (half + 0.02), 0.06, length * 0.62);
    parts.add('fittings', softBox([0.08, 0.1, 0.12], eye.toArray(), 0), PALETTE.steel);
    const high = v(hinge.x + side * (door.width / 2 + 0.14), floor + 2.9, WALL + 0.1);
    parts.add('fittings', rod(high, eye, 0.018), PALETTE.steel);
    parts.add('fittings', softBox([0.12, 0.16, 0.12], high.toArray(), 0.02), PALETTE.fitting);
  }
  const end = hinge.z + length * cos;
  const loop = boxLoop(v(hinge.x, 0, end - 0.35), half * 2 - 0.1, 0.7, 0.3, 0);
  soilLip(parts, footing, loop, {
    heightMeters: 0.06,
    reachMeters: 0.35,
    overlapMeters: 0.05,
    detail: 0.5,
    seed: 4,
  });
  contactShade(parts, boxLoop(v(hinge.x, 0, hinge.z + 2.9), half * 2, 2.2, 0.2, 0), {
    reachMeters: 0.4,
    strength: 0.7,
    detail: 0.3,
    steps: 3,
  });
}

/** A landing and a stair with a rail, beside the ramp and out of the way of the loads. */
function addStair(parts: PartBin, { x }: Lock, footing: Footing): void {
  const { floor } = HOLD;
  const { landing, treads, run, width } = STAIR;
  const box = (
    size: [number, number, number],
    at: [number, number, number],
    color: Color,
    radius = 0,
    group = 'hard',
  ): void => {
    parts.add(group, softBox(size, at, radius), color);
  };
  const boards = (from: number, to: number, y: number, wide: number, count: number): void => {
    const pitch = (to - from) / count;
    for (let i = 0; i < count; i += 1)
      box(
        [wide, 0.045, pitch - 0.018],
        [x, y - 0.022, from + (i + 0.5) * pitch],
        shade(blend(PALETTE.wood, PALETTE.shellInside, 0.6), 0.86 + 0.1 * Math.sin(i * 4.1)),
        0,
        'footing',
      );
  };
  const top = floor + 0.02;
  const [z0, z1] = [FRONT + 0.03, FRONT + landing];
  boards(z0, z1, top, 1.56, 7);
  for (const side of [-1, 1])
    box([0.07, 0.16, landing], [x + side * 0.82, top - 0.07, (z0 + z1) / 2], PALETTE.shell, 0.012);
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
  const rail = (a: Vector3, b: Vector3, radius: number, color: Color): unknown =>
    parts.add('hard', rod(a, b, radius, 7), color);
  const end = z1 + run * treads;
  for (const side of [-1, 1]) {
    const cheek = x + side * (width / 2);
    parts.add(
      'hard',
      softBox([0.05, 0.22, long], [cheek, middle[1] - 0.02, middle[0]], 0.01, [slope, 0, 0]),
      PALETTE.shell,
    );
    // One rail runs from the wall over the landing and down to the ground.
    const post = x + side * 0.8;
    const foot = x + side * (width / 2 + 0.02);
    const high = 1;
    rail(v(post, top, z0 + 0.12), v(post, top + high, z0 + 0.12), 0.024, PALETTE.shellDark);
    rail(v(post, top - 0.1, z1 - 0.03), v(post, top + high, z1 - 0.03), 0.026, PALETTE.shellDark);
    rail(
      v(foot, 0.1, end - 0.16),
      v(foot, high + rise * 0.9, end - 0.16),
      0.026,
      PALETTE.shellDark,
    );
    rail(v(post, top + high, z0 + 0.12), v(post, top + high, z1 - 0.03), 0.023, PALETTE.accent);
    rail(
      v(post, top + high, z1 - 0.03),
      v(foot, high + rise * 0.9, end - 0.16),
      0.023,
      PALETTE.accent,
    );
    rail(v(post, top + 0.52, z0 + 0.12), v(post, top + 0.52, z1 - 0.03), 0.013, PALETTE.steel);
    rail(
      v(post, top + 0.52, z1 - 0.03),
      v(foot, high + rise * 0.9 - 0.48, end - 0.16),
      0.013,
      PALETTE.steel,
    );
    // The landing stands on two legs of its own.
    const leg = v(post - side * 0.08, 0, z1 - 0.1);
    rail(leg.clone().setY(0.04), leg.clone().setY(top - 0.1), 0.045, PALETTE.shellDark);
    box([0.3, 0.09, 0.3], [leg.x, 0, leg.z], PALETTE.steel, 0, 'footing');
    soilLip(parts, footing, boxLoop(leg, 0.3, 0.3, 0.04, 0), {
      heightMeters: 0.07,
      reachMeters: 0.16,
      overlapMeters: 0.05,
      detail: 0.25,
      seed: side,
    });
  }
  contactShade(parts, boxLoop(v(x, 0, z1 + 1), 1.2, 2, 0.1, 0), {
    reachMeters: 0.4,
    strength: 0.6,
    detail: 0.3,
    steps: 3,
  });
}

type Add = (
  size: [number, number, number],
  place: [number, number, number],
  color: Color,
  radius?: number,
) => void;

/** Adds plain things on the wall with the doors, with y from the floor and z out of the wall. */
const onWall =
  (parts: PartBin): Add =>
  (size, [x, y, z], color, radius = 0) => {
    parts.add('hard', softBox(size, [x, HOLD.floor + y, WALL + z], radius), color);
  };

/** The week's lists. Whoever comes back reads them before anything else, on a bench below them. */
function addBoard(parts: PartBin, x: number, random: () => number): void {
  const add = onWall(parts);
  add([0.62, 0.82, 0.04], [x, 1.62, 0.02], PALETTE.shellDark, 0.012);
  const notes = [
    PALETTE.linen,
    PALETTE.canvas,
    PALETTE.accent,
    PALETTE.linen,
    blend(PALETTE.leaf, PALETTE.linen, 0.6),
    PALETTE.linen,
    blend(PALETTE.wool, PALETTE.linen, 0.5),
  ];
  notes.forEach((color, i) => {
    const [column, row] = [i % 3, Math.floor(i / 3)];
    const place = [x - 0.18 + column * 0.18, HOLD.floor + 1.86 - row * 0.24, WALL + 0.045] as const;
    const size = [0.13, 0.16 + 0.04 * random(), 0.006] as const;
    parts.add('hard', softBox([...size], [...place], 0, [0, 0, (random() - 0.5) * 0.16]), color);
  });
  add([0.8, 0.05, 0.3], [x, 0.46, 0.17], PALETTE.wood);
  for (const side of [-1, 1])
    add([0.05, 0.2, 0.26], [x + side * 0.3, 0.34, 0.13], PALETTE.shellDark);
  // A brush, because dust that comes in stays in.
  add([0.24, 0.07, 0.09], [x - 0.2, 0.52, 0.18], PALETTE.accent, 0.02);
}

/** What hangs beside the wide door: its switch, and the hose for whatever drives away from here. */
function addDoorside(parts: PartBin, { door, width }: HoldPlan): void {
  const { floor } = HOLD;
  const add = onWall(parts);
  const box = door.x + door.width / 2 + (width > 8 ? 0.62 : 0.47);
  add([0.34, 0.46, 0.14], [box, 1.45, 0.07], PALETTE.shell, 0.025);
  add([0.05, 0.24, 0.05], [box + 0.08, 1.5, 0.18], PALETTE.accent, 0.012);
  add([0.12, 0.09, 0.012], [box - 0.08, 1.56, 0.146], PALETTE.linen);
  parts.add(
    'hard',
    rod(v(box, floor + 1.68, WALL + 0.05), v(box, floor + 3.6, WALL + 0.05), 0.022, 6),
    PALETTE.shellDark,
  );
  const reel = v(-width / 2 + 0.72, floor + 1.35, WALL + 0.14);
  const out = (z: number): Vector3 => reel.clone().setZ(z);
  for (const [radius, half, color] of [
    [0.33, 0.03, PALETTE.shellDark],
    [0.27, 0.16, PALETTE.rubber],
  ] as const)
    parts.add('hard', rod(out(reel.z - half), out(reel.z + half), radius, 16), color);
  parts.add('hard', rod(out(WALL), out(reel.z + 0.2), 0.05, 8), PALETTE.accent);
}

/** Two folding panels that give the warmth of 80 people to the sky, on the wall away from the sun. */
function addRadiators(parts: PartBin, { width }: HoldPlan): void {
  const z = -HOLD.depth / 2;
  const y = (HOLD.top + HOLD.bottom) / 2 + 0.1;
  for (const x of width > 8 ? [-2.1, 2.1] : [0]) {
    parts.add('hard', softBox([3.3, 2.9, 0.05], [x, y, z - 0.2], 0.012), PALETTE.shellInside);
    for (let i = 0; i < 9; i += 1)
      parts.add(
        'hard',
        softBox([0.045, 2.84, 0.09], [x + (i - 4) * 0.39, y, z - 0.24], 0),
        i % 4 ? PALETTE.linen : PALETTE.shellDark,
      );
    for (const up of [-1, 1])
      parts.add(
        'hard',
        rod(v(x - 1.7, y + up * 1.5, z - 0.2), v(x + 1.7, y + up * 1.5, z - 0.2), 0.05, 8),
        PALETTE.steel,
      );
    for (const side of [-1, 1])
      parts.add(
        'hard',
        softBox([0.12, 0.12, 0.2], [x + side * 1.2, y + 1.5, z - 0.1], 0),
        PALETTE.shellDark,
      );
  }
}

/** The floor of the crate is a frame of beams, dark from the fire of four engines. */
function addBelly(parts: PartBin, { width, depth, bottom }: HoldPlan): void {
  const soot = shade(PALETTE.fitting, 0.9);
  for (const x of [1.5 - width / 2, 0, width / 2 - 1.5])
    parts.add('hard', softBox([0.24, 0.3, depth - 0.4], [x, bottom - 0.13, 0], 0), soot);
  for (const z of [-3, -1, 1, 3])
    parts.add('hard', softBox([width - 1.6, 0.16, 0.16], [0, bottom - 0.07, z], 0), soot);
}

/** Spare cloth on a rack, on the wall toward the mast: rolls that stand on its board, and one lies. */
function addRack(parts: PartBin, { width }: HoldPlan): void {
  const wall = -width / 2 - 0.02;
  const [front, back] = [2.36, 0.1];
  const y = 1.5;
  const box = (
    size: [number, number, number],
    x: number,
    up: number,
    z: number,
    color: Color,
    group = 'hard',
  ): void => {
    parts.add(group, softBox(size, [wall - x, y + up, z], 0), color);
  };
  const iron = blend(PALETTE.shellDark, PALETTE.fitting, 0.3);
  const middle = (front + back) / 2;
  box([0.5, 0.05, front - back], 0.27, 0, middle, blend(PALETTE.wood, PALETTE.ballast, 0.4));
  box([0.05, 0.12, front - back + 0.06], 0.53, 0.03, middle, iron);
  box([0.05, 0.08, front - back + 0.06], 0.03, 0.95, middle, iron);
  for (const z of [back + 0.12, middle, front - 0.12]) {
    box([0.06, 1.3, 0.07], 0.03, 0.42, z, iron);
    parts.add('hard', rod(v(wall - 0.04, y - 0.42, z), v(wall - 0.5, y - 0.03, z), 0.024), iron);
  }
  const sand = blend(PALETTE.canvasSoil, PALETTE.webbing, 0.45);
  const rolls = [
    { z: 0.4, high: 1.28, radius: 0.19, color: sand },
    { z: 0.83, high: 1.05, radius: 0.17, color: blend(PALETTE.ballast, PALETTE.webbing, 0.35) },
  ];
  for (const { z, high, radius, color } of rolls) {
    parts.add(
      'canvas',
      rod(v(wall - 0.27, y + 0.04, z), v(wall - 0.27, y + high, z), radius, 12),
      color,
    );
    parts.add(
      SMALL,
      rod(v(wall - 0.27, y + high, z), v(wall - 0.27, y + high + 0.012, z), radius * 0.45, 9),
      shade(color, 0.55),
    );
  }
  parts.add(
    'canvas',
    rod(v(wall - 0.27, y + 0.2, 1.16), v(wall - 0.27, y + 0.2, 2.24), 0.17, 12),
    shade(sand, 0.9),
  );
  // Each strap runs from a ring in the wall around the roll and back to the next ring.
  const strap = shade(PALETTE.webbing, 0.8);
  for (const { z, radius } of rolls) {
    const out = 0.27 + radius + 0.012;
    box([0.014, 0.06, radius * 1.5], out, 0.78, z, strap, 'canvas');
    for (const side of [-1, 1]) {
      const [from, to] = [
        v(wall - out, y + 0.78, z + side * radius * 0.74),
        v(wall - 0.05, y + 0.78, z + side * (radius + 0.03)),
      ];
      const long = from.distanceTo(to);
      const turn = Math.atan2(to.x - from.x, to.z - from.z);
      parts.add(
        'canvas',
        softBox([0.014, 0.06, long], from.clone().lerp(to, 0.5).toArray(), 0, [0, turn, 0]),
        strap,
      );
      box([0.04, 0.09, 0.03], 0.05, 0.78, z + side * (radius + 0.03), PALETTE.steel, SMALL);
    }
  }
  for (const z of [1.42, 1.98])
    parts.add(
      'canvas',
      rod(v(wall - 0.27, y + 0.2, z - 0.03), v(wall - 0.27, y + 0.2, z + 0.03), 0.182, 12),
      strap,
    );
}

/** What was put down below the ship and has stayed there: hoses, pallets, and what holds it down. */
function addBelow(parts: PartBin, { width, depth, bottom }: HoldPlan, footing: Footing): void {
  const half = width / 2;
  // From each tank a hose runs to one valve below the floor. They hold the water of the town later.
  const valve = v(half * 0.16, bottom - 0.42, -0.6);
  parts.add(
    'hard',
    softBox([0.5, 0.5, 0.36], [valve.x, bottom - 0.3, valve.z], 0.04),
    blend(PALETTE.shell, PALETTE.shellInside, 0.3),
  );
  for (const side of width > 8 ? [-1, 1] : [-1])
    for (const end of [-1, 1]) {
      const from = v(side * (half + 0.42), 1.5, end * (POD_ASIDE - 0.5));
      const line = [
        from,
        v(side * (half + 0.2), 0.7, end * 2.9),
        v(side * (half - 0.25), 0.1, end * 2.45),
        v(side * (half - 1.3), 0.05, end * 1.9 + side * 0.25),
        v(side * (half - 2.4), 0.05, end * 1.1 - side * 0.12),
        v(valve.x + side * 0.7, 0.07, valve.z + end * 0.42),
        v(valve.x + side * 0.34, 0.4, valve.z + end * 0.12),
        v(valve.x + side * 0.2, valve.y, valve.z + end * 0.08),
      ];
      const smooth = new CatmullRomCurve3(line).getPoints(26);
      parts.add('footing', cord(smooth, 0.042), blend(PALETTE.rubber, PALETTE.fitting, 0.5));
    }
  // Boards on which the first crates came down, in a stack that nobody has needed since.
  const wood = blend(PALETTE.wood, PALETTE.ballast, 0.45);
  const [px, pz] = [-half + 0.75, depth / 2 - 0.55];
  for (let i = 0; i < 4; i += 1) {
    const turn = [0.12, 0.05, 0.16, -0.06][i]!;
    const y = -0.02 + i * 0.15;
    parts.add(
      'footing',
      softBox([1.15, 0.035, 0.85], [px, y + 0.13, pz], 0, [0, turn, 0]),
      shade(wood, [0.78, 0.9, 0.84, 0.96][i]!),
    );
    for (const off of [-0.5, 0, 0.5])
      parts.add(
        'footing',
        softBox(
          [0.1, 0.12, 0.83],
          [px + off * Math.cos(turn), y + 0.055, pz - off * Math.sin(turn)],
          0,
          [0, turn, 0],
        ),
        shade(wood, 0.62),
      );
  }
  // Its weight is little here, and the wind is strong, so cables hold the crate to the ground.
  for (const side of width > 8 ? [-1, 1] : [-1])
    for (const z of [-1.5, 1.35]) {
      const high = v(side * (half - 0.05), bottom + 0.5, z);
      const low = v(side * (half + 1.55), 0.16, z * 1.18);
      parts.add('fittings', rod(high, low, 0.017), PALETTE.steel);
      parts.add('hard', softBox([0.14, 0.2, 0.18], high.toArray(), 0.02), PALETTE.shellDark);
      parts.add(
        'footing',
        rod(
          low.clone().add(v(-side * 0.06, 0.1, 0)),
          low.clone().add(v(side * 0.22, -0.4, 0)),
          0.032,
          8,
        ),
        PALETTE.steel,
      );
      parts.add(
        'footing',
        softBox([0.36, 0.05, 0.36], [low.x + side * 0.05, 0.02, low.z], 0.01, [0, 0.3, 0]),
        blend(PALETTE.shell, PALETTE.shellInside, 0.35),
      );
      soilLip(parts, footing, boxLoop(v(low.x + side * 0.05, 0, low.z), 0.36, 0.36, 0.05, 0.3), {
        heightMeters: 0.06,
        reachMeters: 0.2,
        overlapMeters: 0.04,
        detail: 0.2,
        seed: z,
      });
    }
}

/** Beams that carry the ring of the cloak out over the walls of the hold. */
export function addRingBeams(parts: PartBin, shape: Shape): void {
  const center = shape.middle(0);
  const reach = shape.radius(0);
  const y = -0.17;
  const around = 40;
  const ring = (r: number, up: number): Vector3[] =>
    Array.from({ length: around }, (_, i) =>
      center
        .clone()
        .addScaledVector(outward((i / around) * Math.PI * 2), r)
        .setY(up),
    );
  parts.add(
    'hard',
    gridSurface([ring(0.01, y), ring(reach * 0.5, y), ring(reach, y)], { closed: true }),
    shade(PALETTE.shellDark, 0.85),
  );
  for (let i = 0; i < 16; i += 1) {
    const out = outward((i / 16) * Math.PI * 2 + 0.1);
    const from = center
      .clone()
      .addScaledVector(out, 2.2)
      .setY(y - 0.12);
    const to = center
      .clone()
      .addScaledVector(out, reach - 0.05)
      .setY(y - 0.08);
    const angle = Math.atan2(out.x, out.z);
    const long = from.distanceTo(to);
    parts.add(
      'hard',
      softBox([0.12, 0.24, long], from.lerp(to, 0.5).toArray(), 0, [0, angle, 0]),
      PALETTE.shellDark,
    );
  }
}
