import {
  type BufferGeometry,
  CatmullRomCurve3,
  type Color,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { clearOfLeaf, type HomeDoorway, intoLock } from '../../homes/doorway';
import {
  clampedWindow,
  crateShell,
  doorHole,
  type DoorOptions,
  grabRail,
  lampStrip,
  pressureDoor,
} from '../../kit/hard-parts';
import { type Space, toSpace, within } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  type Paint,
  PartBin,
  place,
  profileRing,
  rod,
  rope,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { sheet } from '../../kit/yard';
import { addAirPlant } from './air-plant';
import { addBedding, addNook, backing, carry, packedSack } from './places';
import { mix } from './plan-curve';
import { facePoint, liftedHeight } from './printed-wall';
import {
  BOTTLE_BAY,
  crownOf,
  DEEP_METERS,
  REACH,
  roofAt,
  type ShellPlan,
  UNFINISHED_METERS,
} from './shell';
import { addBoot } from './things';

/** What a builder hands on to the lamps of the house. */
export interface Entrance {
  /** Under the lamp of the door. */
  lamp: Vector3;
  /** In front of the lamp, where its light should fall. */
  target: Vector3;
  /** Behind the door. */
  hall: Vector3;
  /** The way through the door, on the line on which the leaf looks. */
  way: Pick<HomeDoorway, 'floorMeters' | 'outMeters' | 'inMeters'> & { at: Vector3 };
  nooks: Vector3[];
  /** Where the leaf of the door turns, how far, and which way. Its parts lie in the groups `leaf`. */
  leaf: { hinge: Vector3; angle: number };
}

/** A light in the roof. */
export interface Well {
  at: Vector3;
  radius: [x: number, z: number];
}

interface Piece {
  group: string;
  geometry: BufferGeometry;
  paint: Paint;
}

/** Takes the pieces of a part apart again. */
class Pieces extends PartBin {
  readonly all: Piece[] = [];

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    this.all.push({ group, geometry, paint });
    return this;
  }
}

/** Builds the door of the ship. What moves when it opens belongs to its leaf. */
function addShipDoor(parts: PartBin, options: DoorOptions): void {
  const [closed, open] = [1e-6, 0.4].map((angle) => {
    const pieces = new Pieces();
    pressureDoor(pieces, { ...options, open: angle });
    return pieces.all;
  });
  closed!.forEach(({ group, geometry, paint }, i) => {
    const [a, b] = [geometry, open![i]!.geometry].map((one) => one.getAttribute('position'));
    let moved = 0;
    for (let k = 0; k < a!.count; k += 1)
      moved = Math.max(moved, Math.abs(a!.getX(k) - b!.getX(k)), Math.abs(a!.getZ(k) - b!.getZ(k)));
    // The pins turn on the spot, and stay with the frame.
    const isLeaf = moved > 0.03;
    parts.add(isLeaf ? (group === 'glass' ? 'leaf-glass' : 'leaf') : group, geometry, paint);
  });
}

/** This door and this window came from the ship's white hull, not from a crate. */
const PALE = blend(PALETTE.canvas, PALETTE.steel, 0.3);
const STRAP = blend(PALETTE.webbing, PALETTE.accent, 0.35);
const SACK = blend(PALETTE.ballast, PALETTE.canvas, 0.45);
/** Dust covers a dark cloth until it looks like soil. */
const BLANKET = blend(PALETTE.shell, PALETTE.leafDark, 0.25);
const LEAF_GREEN = blend(PALETTE.leafDark, PALETTE.ink, 0.45);
const LEAF = { width: 1.02, height: 1.91 };
/** The floor in it, over the lowest point of the arch around it. */
const CRATE_FLOOR = 0.15;

/** The crate that everything came in is the porch now. The coils had to go around its corners. */
function addPorchCrate(parts: PartBin, plan: ShellPlan): Entrance {
  const { door } = plan.form;
  const depth = 1.7;
  const middle = door.floor + door.height / 2;
  const space = plan.doorSpace;
  const doorAt = 0.66;
  const leafY = 0.24 + LEAF.height / 2 - door.height / 2;
  crateShell(parts, {
    at: space,
    groups: { lining: 'porch' },
    width: door.width,
    height: door.height,
    depth,
    radius: 0.32,
    wall: 0.12,
    recess: doorAt + 0.1,
    // The lock reaches through to the coat and the boots at its far end.
    back: 'none',
    bulkhead: {
      at: doorAt,
      hole: doorHole(LEAF.width, LEAF.height).map((p) => p.add(new Vector2(0, leafY))),
    },
    hoops: [0.62],
  });
  // Behind the crate the canvas of the ship closes what the arch leaves open.
  parts.add(
    'hard',
    backing(plan, plan.doorOpening, space, { ...door, radius: 0.3 }, -0.3),
    PALETTE.canvas,
  );
  const front = depth / 2;
  parts.add(
    'hard',
    gridSurface([
      [-1, 1].map((side) => space(side * 0.7, 0.19 - door.height / 2, front - 0.02)),
      [-1, 1].map((side) => space(side * 0.7, 0.19 - door.height / 2, front - doorAt)),
    ]),
    PALETTE.fitting,
  );
  const leafSpace = within(space, { position: [0, leafY, front - doorAt] });
  addShipDoor(parts, {
    at: leafSpace,
    ...LEAF,
    detail: 0.7,
    leafPaint: LEAF_GREEN,
  });
  lampStrip(parts, {
    at: within(space, {
      position: [0, door.height / 2 - 0.125, front - 0.34],
      facing: [0, -1, 0],
      up: [0, 0, 1],
    }),
  });
  grabRail(parts, {
    at: within(space, { position: [0.66, leafY + 0.02, front - doorAt] }),
    length: 0.7,
    paint: PALETTE.accent,
  });
  // The first step has the height of steps on Earth, whatever that costs here.
  const step = 0.15;
  parts.add(
    'hard',
    profileRing(
      { width: 1.36, height: 0.42, radius: 0.07, cornerSteps: 4 },
      [
        [0, -DEEP_METERS],
        [0, step - 0.014],
        [-0.014, step],
      ],
      (x, y, z) => space(x, z - middle, front + 0.24 - y),
      { capEnd: true },
    ),
    wornEdges(PALETTE.shell),
  );
  // The crate lies on a bed of the same coils, not on loose ground.
  parts.add(
    'hard',
    carry(
      softBox(
        [door.width - 0.24, DEEP_METERS + door.floor + 0.02, 0.7],
        [0, (door.floor + 0.02 - DEEP_METERS) / 2 - middle, front - 0.41],
        0.05,
      ),
      space,
    ),
    SACK,
  );
  // Sacks of wet soil jammed into the gap between a square crate and a round arch.
  if (!plan.form.isIce)
    for (const [i, span] of (
      [
        [-0.74, -0.22, 0, 0.56],
        [-0.24, 0.27, 0, 0.53],
        [0.25, 0.76, 0, 0.56],
        [-0.5, 0.03, 0.5, 1],
        [0.01, 0.5, 0.5, 1],
      ] as const
    ).entries()) {
      const [from, to, under, over] = span;
      parts.add(
        'hard',
        packedSack(plan, plan.doorOpening, space, [from, to], 0.18, 0.46, [under, over]),
        shade(SACK, 1 - 0.07 * ((i * 2) % 3)),
      );
    }
  // The lock behind the round light.
  const back = front - doorAt - 0.17;
  const hall = (x: number, y: number, z: number): Vector3 => space(x, y + leafY, back + z);
  parts.add(
    'hall',
    profileRing(
      { width: 1.34, height: 1.96, radius: 0.36, cornerSteps: 5 },
      [
        [0, 0],
        [0, -1.1],
      ],
      hall,
      { capEnd: true, orient: false },
    ),
    PALETTE.lining,
  );
  // Whoever is out wears the suit. Its empty hook and a coat are left.
  parts.add('hall', rod(hall(-0.5, 0.62, -1.04), hall(0.5, 0.62, -1.04), 0.02, 6), PALETTE.wood);
  parts.add(
    'hall',
    gridSurface(
      Array.from({ length: 5 }, (_, r) =>
        Array.from({ length: 17 }, (_, c) => {
          const [v, u] = [r / 4, c / 16];
          const wide = 0.2 + 0.12 * v;
          const fold = 0.05 * Math.sin(u * 17) * v;
          return hall(0.06 + (u - 0.5) * 2 * wide, 0.58 - v * 0.95, -0.9 + fold);
        }),
      ),
    ),
    PALETTE.ink,
  );
  // Boots from Earth, too large for the grate that somebody cut for them.
  for (const [i, color] of [PALETTE.accent, PALETTE.shell].entries())
    for (const side of [-1, 1])
      addBoot(parts, hall(0.36, -1, -0.45 - 0.3 * i + side * 0.07), 1.05, color);
  return {
    lamp: space(0, door.height / 2 - 0.32, front - 0.34),
    // It shines out over the step, where feet look for it.
    target: space(0, -door.height / 2, front + 0.45),
    hall: hall(-0.3, 0.72, -0.35),
    way: {
      at: space(0, CRATE_FLOOR - middle + door.floor, front - doorAt),
      floorMeters: doorAt,
      // Past the step, and past the leaf, which swings toward whoever comes.
      outMeters: Math.max(doorAt + 0.5, clearOfLeaf(LEAF.width)) + 0.15,
      // A coat hangs on the back wall.
      inMeters: intoLock(0.17 + 0.9),
    },
    nooks: [],
    leaf: { hinge: leafSpace(-LEAF.width / 2 - 0.012, 0, 0.087), angle: -1.75 },
  };
}

/** Bottles stand outside the rooms, where they can be changed without a suit lock. */
function addBottles(parts: PartBin, plan: ShellPlan): void {
  const { width, height: tall, radius } = BOTTLE_BAY;
  const middle = plan.backSpace;
  const bay = (z: number, more: number): readonly [number, number] => [more, z];
  parts.add(
    'hard',
    profileRing(
      { width, height: tall, radius, cornerSteps: 7 },
      [bay(-0.2, 0.012), bay(0.03, 0.012), bay(0.045, 0), bay(0.045, -0.05), bay(0.03, -0.062)],
      middle,
      { orient: false },
    ),
    wornEdges(PALETTE.shell),
  );
  parts.add(
    'hard',
    profileRing(
      { width, height: tall, radius, cornerSteps: 7 },
      [bay(0.03, -0.062), bay(-0.52, -0.062)],
      middle,
      { capEnd: true, orient: false },
    ),
    PALETTE.shellInside,
  );
  // The coils rise higher over the bay than its frame does. Soil fills the gap, or snow.
  parts.add(
    'hard',
    gridSurface(
      [0.46, 0.28, 0.02, -0.05].map((up) =>
        [-0.8, -0.4, 0, 0.4, 0.8].map((x) =>
          middle(x, tall / 2 + up, -0.12 - 0.34 * Math.max(0, up)),
        ),
      ),
    ),
    plan.form.isIce
      ? blend(PALETTE.linen, PALETTE.ink, 0.18)
      : blend(PALETTE.canvasSoil, PALETTE.webbing, 0.35),
  );
  const space = within(middle, { position: [0, 0.062 - tall / 2, -0.22] });
  for (const [x, height] of [
    [-0.52, 1.02],
    [0, 1.1],
    [0.52, 1.02],
  ] as const) {
    const at = space(x, 0, 0);
    parts.add(
      'hard',
      turned(
        [
          [0.16, 0],
          [0.215, 0.05],
          [0.215, height - 0.2],
          [0.17, height - 0.08],
          [0.06, height - 0.02],
        ],
        at.toArray(),
        20,
      ),
      x === 0 ? PALETTE.canvas : PALETTE.shell,
    );
    parts.add(
      'fittings',
      turned(
        [
          [0.045, height - 0.03],
          [0.045, height + 0.06],
          [0.02, height + 0.07],
        ],
        at.toArray(),
        10,
      ),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      rope(
        Array.from({ length: 21 }, (_, i) => {
          const angle = (i / 20) * Math.PI;
          return space(x + Math.cos(angle) * 0.222, 0.62, Math.sin(angle) * 0.222);
        }),
        0.014,
        5,
      ),
      PALETTE.webbing,
    );
  }
}

/** A round light in a collar from the hull, where the coils come together. */
function addRoofLight(parts: PartBin, at: Vector3, wide: number): Well {
  const scale = wide / 0.6;
  const y = at.y;
  parts.add(
    'hard',
    turned(
      [
        [0.6 * scale, y - 0.35],
        [0.6 * scale, y + 0.1],
        [0.64 * scale, y + 0.11],
        [0.64 * scale, y + 0.17],
        [0.62 * scale, y + 0.185],
        [0.5 * scale, y + 0.185],
        [0.49 * scale, y + 0.07],
      ],
      [at.x, 0, at.z],
      30,
    ),
    wornEdges(PALETTE.shell),
  );
  const lens = new SphereGeometry(0.52 * scale, 24, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  parts.add('glass', lens.scale(1, 0.3, 1).translate(at.x, y + 0.16, at.z), PALETTE.linen);
  return { at: at.clone().setY(y + 0.1), radius: [0.47 * scale, 0.47 * scale] };
}

/** A pipe from the hold, set through the coils. */
function addFlue(parts: PartBin, plan: ShellPlan, x: number, z: number, high = 0.9): void {
  const y = roofAt(plan.main, x, z);
  const at: [number, number, number] = [x, y, z];
  const ring = (outline: [number, number][], color: Color): unknown =>
    parts.add('hard', turned(outline, at, 14), color);
  ring(
    [
      [0.13, -0.4],
      [0.13, high],
    ],
    PALETTE.shell,
  );
  ring(
    [
      [0.24, -0.25],
      [0.24, 0.08],
      [0.15, 0.13],
    ],
    PALETTE.shellDark,
  );
  ring(
    [
      [0.21, high + 0.05],
      [0.22, high + 0.08],
      [0.06, high + 0.17],
    ],
    PALETTE.shellDark,
  );
  for (const angle of [0.4, 2.5, 4.6]) {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    parts.add(
      'fittings',
      rod(
        new Vector3(x + c * 0.11, y + high - 0.02, z + s * 0.11),
        new Vector3(x + c * 0.15, y + high + 0.07, z + s * 0.15),
        0.012,
        5,
      ),
      PALETTE.steel,
    );
  }
}

/** The way up the wall and over the roof at a place along the ring, in steps of one length. */
function climb(plan: ShellPlan, s: number, from: number, to: number, away: number): Vector3[] {
  const { wall } = plan.main;
  const fine = Array.from(
    { length: 121 },
    (_, i) => new Vector3(...facePoint(wall, s, from + ((to - from) * i) / 120, -away)),
  );
  const path = [fine[0]!];
  for (const p of fine) if (p.distanceTo(path.at(-1)!) >= 0.3) path.push(p);
  return path;
}

/**
 * Coils make poor steps: their ends are round, and boots wore them out. So each got a plate of the
 * hull, and the side where one could fall down got a rail.
 */
function addStair(parts: PartBin, plan: ShellPlan): void {
  const { wall, line } = plan.arm!;
  const long = line.lengthMeters;
  /** Where the line comes down to a height, and so where the course there ends. */
  const endAt = (y: number): number => {
    let [near, far] = [0.3, long];
    for (let i = 0; i < 24; i += 1) {
      const s = (near + far) / 2;
      if (wall.crest(s) > y) near = s;
      else far = s;
    }
    return near;
  };
  const middleOf = (s: number, y: number, aside = 0): Vector3 =>
    new Vector3(...facePoint(wall, s, y, wall.thickness(s, y) / 2 - aside));
  const ends = wall.levels
    .slice(0, -1)
    .map((low, k) => ({ low, top: wall.levels[k + 1]! }))
    .filter(({ low, top }) => low > -0.01 && (low + top) / 2 < wall.crest(0.3))
    .map(({ low, top }) => ({ top, s: endAt((low + top) / 2) }));
  // The rail stands on the side away from the door.
  const probe = line.at(long / 2);
  const door = plan.doorSpace(0, 0, 0);
  const away = (probe.x - door.x) * probe.nx + (probe.z - door.z) * probe.nz > 0 ? 1 : -1;
  const rail: Vector3[] = [];
  ends.forEach(({ top, s }, k) => {
    const upper = ends[k + 1]?.s ?? s - 0.6;
    const [from, to] = [upper - 0.05, s + 0.035];
    const at = (from + to) / 2;
    const { nx, nz } = line.at(at);
    const wide = wall.thickness(at, top) + 0.07;
    const turn = Math.atan2(nx, nz);
    // The ground falls away from the lowest, so it is a whole block.
    const thick = k === 0 ? top + 0.75 : 0.1;
    parts.add(
      'hard',
      place(
        // Each reaches down over the round end of its coil.
        softBox([to - from, thick, wide], [0, 0, 0], 0.016, [0, 0, 0], 1),
        middleOf(at, top).setY(top + 0.038 - thick / 2),
        [0, turn, 0],
      ),
      wornEdges(k === 6 ? PALETTE.canvas : PALETTE.shell),
    );
    if (k % 4 !== 0 && k !== ends.length - 1) return;
    const side = away * (wide / 2 - 0.045);
    const foot = middleOf(at, top, side).setY(top);
    const hand = foot.clone().setY(top + 0.88);
    parts.add('hard', rod(foot, hand, 0.021, 5), PALETTE.shellDark);
    rail.push(hand);
  });
  const [first, second] = rail;
  // Both ends bend down, so that no sleeve catches on them.
  const beyond = first!
    .clone()
    .addScaledVector(first!.clone().sub(second!).setY(0).normalize(), 0.16);
  rail.unshift(beyond.clone().setY(first!.y - 0.34), beyond.clone().setY(first!.y - 0.1));
  parts.add(
    'hard',
    rope(new CatmullRomCurve3(rail, false, 'centripetal').getPoints(15), 0.027, 6),
    PALETTE.accent,
  );
}

/** Who lives here sits outside: a blanket over the bench, and boots too dusty for the house. */
function addSeat(parts: PartBin, plan: ShellPlan): void {
  const { bench } = plan;
  if (!bench) return;
  const long = bench.line.lengthMeters;
  const top = bench.levels.at(-1)!;
  const at = (s: number, y: number, away: number): Vector3 =>
    new Vector3(...facePoint(bench, s, Math.min(y, top - 0.02)))
      .setY(y)
      .add(new Vector3(bench.line.at(s).nx, 0, bench.line.at(s).nz).multiplyScalar(away));
  const wide = 0.9;
  const straps = (plan.form.weight === 0 ? tieDownsOf(plan) : []).map((s) => {
    const strap = plan.main.ring.at(s);
    return (along: number): number => {
      const { x, z } = bench.line.at(along);
      return Math.hypot(x - strap.x, z - strap.z);
    };
  });
  /** The first of these places that no strap crosses. */
  const free = (places: readonly number[], half: number): number =>
    places.find((s) => straps.every((awayFrom) => awayFrom(s) > half)) ?? places[0]!;
  const from =
    free(
      [0.5, 0.35, 0.62, 0.25, 0.75].map((u) => u * long),
      0.75,
    ) -
    wide / 2;
  // From the back of the seat over its edge, and down in front.
  const way = [
    [0.06, -0.36],
    [0.07, -0.2],
    [0.065, -0.05],
    [0.02, 0.065],
    [-0.24, 0.09],
    [-0.36, 0.095],
  ] as const;
  const strip = (u0: number, u1: number, columns: number, lift: number): Vector3[][] =>
    way.map(([up, away], r) =>
      Array.from({ length: columns + 1 }, (_, c) => {
        const u = mix(u0, u1, c / columns);
        const hangs = Math.max(0, r - 3) / 2;
        const fold = 0.022 * Math.sin(u * 16 + 0.6) * hangs;
        const hem = 0.03 * Math.sin(u * 5) * hangs;
        return at(from + u * wide, top + up + hem + (r < 3 ? lift : 0), away + fold + lift);
      }),
    );
  const middle = bench.line.at(from + wide / 2);
  const outward = new Vector3(middle.nx, 1, middle.nz);
  parts.add('hard', sheet(strip(0, 1, 8, 0), outward), BLANKET);
  for (const u of [0.1, 0.8])
    parts.add('hard', sheet(strip(u, u + 0.1, 1, 0.01), outward), PALETTE.linen);
  const pair = free(
    [0.75, 1.15, 1.5].map((end) => long - end),
    0.35,
  );
  const seat = at(pair, top, -0.2);
  const { nx, nz } = bench.line.at(pair);
  for (const side of [-1, 1])
    addBoot(
      parts,
      seat.clone().add(new Vector3(nz * side * 0.1, 0.005, -nx * side * 0.1)),
      1,
      PALETTE.rubber,
      'hard',
    );
}

/** The ladder of the ship leads on from the stair to the light, because someone has to sweep it. */
function addLadder(parts: PartBin, plan: ShellPlan): void {
  const { ring, body } = plan.main;
  const s = 0.55;
  const { nx, nz } = ring.at(s);
  const from = plan.arm!.wall.crest(0.3) - 0.1;
  const path = climb(plan, s, from, body.top - 0.16, 0.11);
  const side = new Vector3(nz, 0, -nx);
  const rail = (k: number): Vector3[] => path.map((p) => p.clone().addScaledVector(side, k * 0.21));
  for (const k of [-1, 1]) parts.add('hard', rope(rail(k), 0.024, 5), wornEdges(PALETTE.shell));
  path.forEach((p, i) => {
    if (i === 0) return;
    parts.add(
      'fittings',
      rod(p.clone().addScaledVector(side, -0.21), p.clone().addScaledVector(side, 0.21), 0.017, 5),
      PALETTE.steel,
    );
    // Every sixth rung is pinned into the coils.
    if (i % 6 === 2)
      for (const k of [-0.21, 0.21]) {
        const foot = p.clone().addScaledVector(side, k);
        parts.add(
          'fittings',
          rod(foot, foot.clone().add(new Vector3(-nx * 0.1, -0.12, -nz * 0.1)), 0.016, 4),
          PALETTE.steel,
        );
      }
  });
}

/**
 * The machine cannot close a long roof: its head finds no wall to lean on. The last gap is covered
 * with plates of the hull, one lapped over the next like tiles, and tied down.
 */
function addRidge(parts: PartBin, plan: ShellPlan): Well {
  const { body, ring, wall } = plan.main;
  const { at, radius } = crownOf(plan.main);
  const count = 8;
  const [from, to] = [at.x - radius[0] + 0.12, at.x + radius[0] - 0.12];
  const pitch = (to - from) / count;
  const half = 0.78;
  // One plate is left out for a light.
  const open = 2;
  for (let i = 0; i < count; i += 1) {
    const x = from + (i + 0.5) * pitch;
    if (i === open) continue;
    const tilt = 0.035;
    // Over the door and the windows the coils rise as far as the ridge, and the plates with them.
    const risen = (dx: number, y: number): number =>
      liftedHeight(wall, ring.nearest(x + dx, body.halfDepth), y);
    const over = (dz: number): number => {
      const y = roofAt(plan.main, x, at.z + dz);
      return dz > 0 ? Math.max(...[-0.4, 0, 0.4].map((dx) => risen(dx, y))) : y;
    };
    const ridge = Math.max(...[-0.4, 0, 0.4].map((dx) => risen(dx, body.top - 0.06))) + 0.06;
    // Three pieces across, so that the plate bends over the ridge.
    for (const side of [-1, 1]) {
      const edge = over(side * half) + 0.05;
      const wing = place(
        softBox([pitch + 0.14, 0.045, 0.62], [0, 0, 0], 0.018, [0, 0, 0], 2),
        [x, (edge + ridge) / 2 + 0.05, at.z + side * (half * 0.72)],
        [side * Math.atan2(ridge - edge, half * 0.62), 0, tilt],
      );
      parts.add('hard', wing, i % 3 === 1 ? PALETTE.canvas : wornEdges(PALETTE.shell));
    }
    parts.add(
      'hard',
      softBox([pitch + 0.12, 0.05, 0.62], [x, ridge + 0.075, at.z], 0.02, [0, 0, tilt], 2),
      i % 3 === 1 ? PALETTE.canvas : wornEdges(PALETTE.shell),
    );
    if (i % 2 === 0) {
      const path = [-1.25, -0.85, -0.3, 0.3, 0.85, 1.25].map((dz) => {
        const y = Math.abs(dz) < 0.5 ? ridge + 0.112 : over(dz) + (Math.abs(dz) < 1 ? 0.13 : 0.03);
        return new Vector3(x + 0.1, y, at.z + dz);
      });
      parts.add(
        'hard',
        webbing(
          path,
          path.map(() => new Vector3(0, 1, 0)),
          0.11,
          0.04,
        ),
        STRAP,
      );
    }
  }
  return addRoofLight(parts, new Vector3(from + (open + 0.5) * pitch, body.top, at.z), 0.5);
}

/**
 * The machine from the ship still stands in the room that it has not finished. Its arm reaches to
 * the end of the last coil.
 */
function addMachine(parts: PartBin, plan: ShellPlan): void {
  const { wall, ring, body } = plan.annex!;
  const { lift } = plan.form;
  const ground = lift > 0 ? lift + 0.1 : 0;
  const end = ring.lengthMeters - UNFINISHED_METERS - 0.1;
  const [ex, , ez] = facePoint(wall, end, body.top, 0.3);
  const high = body.rim![1] + 0.95;
  const at = new Vector3(body.x, 0, body.z);
  const out = new Vector3(ex - body.x, 0, ez - body.z);
  const reach = out.length();
  out.normalize();
  const across = new Vector3(out.z, 0, -out.x);
  const p = (away: number, y: number, aside = 0): Vector3 =>
    at.clone().addScaledVector(out, away).addScaledVector(across, aside).setY(y);
  const turnedAt = (away: number, outline: [number, number][], color: Paint): unknown =>
    parts.add('hard', turned(outline, p(away, 0).toArray(), 20), color);
  turnedAt(
    0,
    [
      [0.62, -DEEP_METERS],
      [0.62, ground + 0.06],
      [0.56, ground + 0.1],
      [0.2, ground + 0.12],
    ],
    PALETTE.shellDark,
  );
  turnedAt(
    0,
    [
      [0.15, ground + 0.1],
      [0.15, high * 0.55],
      [0.19, high * 0.55 + 0.02],
      [0.19, high * 0.55 + 0.12],
      [0.11, high * 0.55 + 0.14],
      [0.11, high + 0.2],
      [0.16, high + 0.22],
      [0.16, high + 0.36],
    ],
    wornEdges(PALETTE.shell),
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.6;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    parts.add(
      'hard',
      rod(
        new Vector3(at.x + c * 0.9, ground - 0.1, at.z + s * 0.9),
        new Vector3(at.x + c * 0.12, high * 0.52, at.z + s * 0.12),
        0.035,
        8,
      ),
      PALETTE.shellDark,
    );
  }
  // The arm: two bars with rungs between them, a weight behind, a stay from the top.
  const back = -0.75;
  for (const side of [-0.11, 0.11])
    parts.add('hard', rod(p(back, high, side), p(reach, high, side), 0.032, 8), PALETTE.accent);
  for (let i = 0; i <= 7; i += 1) {
    const away = back + ((reach - back) * i) / 7;
    parts.add('fittings', rod(p(away, high, -0.11), p(away, high, 0.11), 0.016, 6), PALETTE.steel);
  }
  parts.add(
    'hard',
    rod(p(back, high - 0.02, -0.22), p(back, high - 0.02, 0.22), 0.17, 16),
    PALETTE.shellDark,
  );
  parts.add(
    'fittings',
    rod(p(0, high + 0.34), p(reach * 0.9, high + 0.03), 0.012, 6),
    PALETTE.steel,
  );
  parts.add('fittings', rod(p(0, high + 0.34), p(back, high + 0.03), 0.012, 6), PALETTE.steel);
  const mouth = wall.crest(end) + 0.1;
  turnedAt(
    reach,
    [
      [0.055, mouth],
      [0.07, mouth + 0.12],
      [0.15, mouth + 0.24],
      [0.155, mouth + 0.46],
      [0.1, mouth + 0.5],
      [0.05, mouth + 0.51],
      [0.05, high + 0.1],
    ],
    wornEdges(PALETTE.shell),
  );
  // Wet soil comes up through a hose out of a crate.
  const crate = p(-1.05, ground, 0.55);
  parts.add(
    'hard',
    place(softBox([0.8, 0.62, 0.8], [0, 0.28, 0], 0.09, [0, 0, 0], 3), crate, [
      0,
      Math.atan2(out.x, out.z),
      0,
    ]),
    wornEdges(PALETTE.shell),
  );
  parts.add(
    'hard',
    place(softBox([0.62, 0.2, 0.62], [0, 0.55, 0], 0.09, [0, 0, 0], 3), crate, [
      0,
      Math.atan2(out.x, out.z),
      0,
    ]),
    SACK,
  );
  const hose = [
    p(-1.0, ground + 0.6, 0.5),
    p(-0.8, ground + 1.0, 0.42),
    p(-0.45, high * 0.7, 0.3),
    p(-0.1, high + 0.12, 0.24),
    p(reach * 0.35, high + 0.02, 0.17),
    p(reach * 0.7, high - 0.12, 0.14),
    p(reach * 0.88, mouth + 0.72, 0.08),
    p(reach * 0.98, mouth + 0.5, 0),
  ];
  parts.add('hard', rope(new CatmullRomCurve3(hose).getPoints(36), 0.052, 9), PALETTE.rubber);
}

/** Where the straps run down, along the ring. */
function tieDownsOf(plan: ShellPlan): number[] {
  const { ring, body } = plan.main;
  // Between the openings, so that none of them runs over a pane.
  const [front, back] = (
    [
      [
        [-3.85, 1.12],
        [-3.4, -0.4, 3.6],
      ],
      [
        [-5.3, -0.85, 1.9],
        [-4.4, -1.2, 2],
      ],
      [
        [-2.45, 1.45],
        [-0.8, 1.8],
      ],
    ] as const
  )[plan.form.plan];
  return [
    ...front.map((x) => ring.nearest(x, body.halfDepth)),
    ...back.map((x) => ring.nearest(x, -body.halfDepth)),
  ];
}

/**
 * Where things are light, nothing presses the rooms together: the air inside lifts the roof. The
 * first builders knew no better answer than straps from the hold, screwed into the ground.
 */
function addTieDowns(parts: PartBin, plan: ShellPlan): void {
  const { ring, wall, body } = plan.main;
  const places = tieDownsOf(plan);
  const bench = plan.bench && [
    plan.windowOpening.center - plan.windowOpening.halfWidth,
    plan.doorOpening.center - plan.doorOpening.halfWidth,
  ];
  for (const s of places) {
    const { nx, nz } = ring.at(s);
    const out = new Vector3(nx, 0, nz);
    const high = body.top - 0.12;
    const face = (y: number, away: number): Vector3 =>
      new Vector3(...facePoint(wall, s, y)).addScaledVector(out, away);
    // It is taut: it touches the coils that stand out most and bridges what lies between.
    const base = face(1, 0);
    const heights = Array.from(
      { length: 61 },
      (_, i) => 0.62 + (high - 0.62) * (1 - (1 - i / 60) ** 1.7),
    );
    const stand = heights.map((y) => face(y, 0.012).sub(base).dot(out));
    const path = Array.from({ length: 21 }, (_, k) => {
      const near = stand.slice(Math.max(0, k * 3 - 4), k * 3 + 5);
      const y = heights[k * 3]!;
      return face(y, 0).addScaledVector(out, Math.max(...near) + 0.012 - stand[k * 3]!);
    });
    const hold = path
      .reduce((best, p) => (Math.abs(p.y - 1.28) < Math.abs(best.y - 1.28) ? p : best))
      .clone();
    // One of them has to go over the bench.
    const overBench = Boolean(bench && s > bench[0]! && s < bench[1]!);
    const foot = face(0.3, overBench ? 0.85 : 0.5).setY(0.05);
    const corner = overBench ? [face(0.72, 0.4), face(0.7, 0.44)] : [];
    const next = corner[1] ?? path[0]!;
    path.unshift(foot.clone().lerp(next, 0.04), foot.clone().lerp(next, 0.6), ...corner.reverse());
    const across = new Vector3(nz, 0, -nx);
    const normals = path.map((_, i) => {
      const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
      const normal = b.clone().sub(a).cross(across).normalize();
      return normal.dot(out) + normal.y < 0 ? normal.negate() : normal;
    });
    parts.add('hard', webbing(path, normals, 0.13, 0.045), STRAP);
    // A ratchet at the height of the hands, and a screw in the ground.
    const at = toSpace({ position: hold, facing: out });
    parts.add(
      'hard',
      carry(softBox([0.14, 0.2, 0.05], [0, 0, 0.01], 0.015), at),
      PALETTE.shellDark,
    );
    parts.add(
      'fittings',
      rod(at(-0.09, 0.05, 0.03), at(0.09, 0.05, 0.03), 0.016, 8),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      rod(foot.clone().setY(-DEEP_METERS), foot.clone().setY(0.12), 0.022, 8),
      PALETTE.steel,
    );
    parts.add(
      'hard',
      turned(
        [
          [0.1, -0.02],
          [0.1, 0.014],
          [0.04, 0.03],
        ],
        [foot.x, 0, foot.z],
        14,
      ),
      PALETTE.shellDark,
    );
  }
}

/**
 * Where things are heavy, the fresh wall sank and bulged before it had set. Sacks were piled
 * against it by hand, in a hurry, and stayed.
 */
function addShoring(parts: PartBin, plan: ShellPlan): void {
  const { ring, wall } = plan.main;
  const piles = (
    [
      [
        [-3.9, 2.6, 6],
        [4.7, -1.8, 5],
      ],
      [
        [-5.6, 1.6, 6],
        [1.95, 3.2, 5],
        [5.6, -1.5, 5],
      ],
      [
        [1.7, 3.6, 5],
        [4.3, -1.8, 6],
      ],
    ] as const
  )[plan.form.plan];
  for (const [x, z, rows] of piles) {
    const s = ring.nearest(x, z);
    // A pile leans on the wall: each layer is shorter than the one below, and so is each row outward.
    for (let k = 0; k < 2; k += 1)
      for (let row = 0; row < rows - k * 3; row += 1) {
        const many = Math.max(1, Math.round((rows - k * 2 - row) * 0.62));
        for (let i = 0; i < many; i += 1) {
          const along = (i - (many - 1) / 2) * 0.58 + 0.05 * Math.sin(row * 5 + i * 3 + x);
          const y = 0.08 + row * 0.175;
          const { nx, nz } = ring.at(s + along);
          const [fx, , fz] = facePoint(wall, s + along, Math.max(0.1, y));
          const out = 0.1 + k * 0.36 + 0.02 * Math.sin(i * 4 + row);
          const turn = Math.atan2(nx, nz) + 0.1 * Math.sin(row * 7.3 + i * 2.9 + k);
          parts.add(
            'hard',
            place(
              softBox([0.6, 0.21, 0.42], [0, 0, 0], 0.095, [0, 0, 0], 4),
              [fx + nx * out, y, fz + nz * out],
              [0.05 * Math.sin(i + row * 2), turn, 0.05 * Math.cos(i * 3 + row)],
            ),
            shade(SACK, 0.9 + 0.08 * Math.sin(row * 3.1 + i * 5.7 + k * 2)),
          );
        }
      }
  }
}

/** Everything of the ship that the landed put into their first printed house. */
export function addLandedParts(parts: PartBin, plan: ShellPlan): Entrance & { wells: Well[] } {
  const { form, main } = plan;
  const { window } = form;
  const frame: Space = (x, y, z) => new Vector3(window.x + x, window.y + y, plan.glassZ + 0.2 + z);
  addBedding(parts, plan, frame, window, REACH.landed.window);
  if (!form.isIce)
    for (const [i, span] of (
      [
        [-1.12, -0.52],
        [-0.54, -0.02],
        [-0.03, 0.5],
        [0.48, 1.12],
      ] as const
    ).entries())
      parts.add(
        'hard',
        packedSack(plan, plan.windowOpening, frame, span, -0.03 + 0.02 * (i % 2), 0.36),
        shade(SACK, 1 - 0.05 * ((i * 2) % 3)),
      );
  clampedWindow(parts, {
    at: frame,
    groups: { lining: 'room' },
    width: window.width,
    height: window.height,
    radius: window.radius,
    depth: 0.52,
    sill: true,
    framePaint: wornEdges(PALE),
    boltPaint: PALETTE.shell,
    detail: 0.9,
    innerReach: 0.2,
    // Coils close on the frame while they are wet. Only ice needs a seal of rubber.
    gasket: form.isIce,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  });
  const entrance = addPorchCrate(parts, plan);
  addBottles(parts, plan);
  addAirPlant(parts, plan);
  const small = [...plan.ports, ...(plan.second ? [plan.second] : [])];
  small.forEach((port, index) => {
    const { width, height, radius, space, opening } = port;
    addBedding(parts, plan, space, { width, height, radius }, REACH.landed.port, opening);
    clampedWindow(parts, {
      at: space,
      width,
      height,
      radius,
      depth: 0.24,
      reach: 0.11,
      framePaint: wornEdges(PALE),
      boltPaint: PALETTE.shell,
      boltPitch: 0.2,
      detail: 0.55,
    });
    const isBed = port === plan.second;
    entrance.nooks.push(
      addNook(
        parts,
        `nook${index}`,
        within(space, { position: [0, isBed ? -0.1 : 0, -0.24] }),
        isBed
          ? { width: 1.75, height: 1.4, depth: 0.95 }
          : { width: width + 0.4, height: 0.76, depth: 0.34 },
        { wall: PALETTE.lining, cloth: PALETTE.ink, floor: PALETTE.wood, thing: PALETTE.wool },
        isBed ? 'bed' : (['books', 'leaves', 'vessels'] as const)[(index + form.plan) % 3]!,
      ),
    );
  });
  if (form.weight === 0) addTieDowns(parts, plan);
  if (form.weight === 2 && !form.isIce) addShoring(parts, plan);
  const wells: Well[] = [];
  if (form.plan === 1) {
    wells.push(addRidge(parts, plan));
    addFlue(parts, plan, 1.9, -1.1);
  } else {
    wells.push(addRoofLight(parts, crownOf(main).at, 0.72));
    addFlue(parts, plan, main.body.x + (form.plan === 0 ? -2.3 : 1.9), -0.9);
  }
  if (form.arm === 'stair') {
    addStair(parts, plan);
    addLadder(parts, plan);
  }
  addSeat(parts, plan);
  if (plan.annex) addMachine(parts, plan);
  return { ...entrance, wells };
}
