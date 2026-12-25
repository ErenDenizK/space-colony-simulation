import { SphereGeometry, Vector2, Vector3 } from 'three';
import {
  clampedWindow,
  crateShell,
  doorHole,
  grabRail,
  lampStrip,
  pressureDoor,
} from '../../kit/hard-parts';
import { type Space, toSpace, within } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { addBedding, addNook, backing, carry, packedSack } from './places';
import { facePoint } from './printed-wall';
import { BOTTLE_BAY, REACH, type ShellPlan } from './shell';

/** What a builder hands on to the lamps of the house. */
export interface Entrance {
  /** Under the lamp of the door. */
  lamp: Vector3;
  /** In front of the lamp, where its light should fall. */
  target: Vector3;
  /** Behind the door. */
  hall: Vector3;
  step: Vector3;
  nooks: Vector3[];
}

/** This door and this window came from the ship's white hull, not from a crate. */
const PALE = blend(PALETTE.canvas, PALETTE.steel, 0.3);
const STRAP = blend(PALETTE.webbing, PALETTE.accent, 0.35);
const SACK = blend(PALETTE.ballast, PALETTE.canvas, 0.45);
const LEAF_GREEN = blend(PALETTE.leafDark, PALETTE.ink, 0.45);
const LEAF = { width: 1.02, height: 1.91 };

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
  pressureDoor(parts, {
    at: within(space, { position: [0, leafY, front - doorAt] }),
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
        [0, -0.2],
        [0, step - 0.014],
        [-0.014, step],
      ],
      (x, y, z) => space(x, z - middle, front + 0.24 - y),
      { capEnd: true },
    ),
    wornEdges(PALETTE.shell),
  );
  // Sacks of wet soil jammed into the gap between a square crate and a round arch.
  if (!plan.form.isIce)
    for (const [i, span] of (
      [
        [-0.72, -0.2],
        [-0.22, 0.27],
        [0.25, 0.74],
      ] as const
    ).entries())
      parts.add(
        'hard',
        packedSack(plan, plan.doorOpening, space, span, 0.18, 0.46),
        shade(SACK, 1 - 0.06 * ((i * 2) % 3)),
      );
  // The lock behind the round light.
  const back = front - doorAt - 0.17;
  const hall = (x: number, y: number, z: number): Vector3 => space(x, y + leafY, back + z);
  parts.add(
    'hall',
    profileRing(
      { width: 1.4, height: 2, radius: 0.2, cornerSteps: 4 },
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
  return {
    lamp: space(0, door.height / 2 - 0.32, front - 0.34),
    target: space(0, -door.height / 2, front - 0.1),
    hall: hall(-0.3, 0.72, -0.35),
    step: space(0, -middle, front + 0.5),
    nooks: [],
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

/** A round light and a chimney come up through the soil on the roof. */
function addRoof(parts: PartBin, plan: ShellPlan): Vector3 {
  const { crest } = plan.form;
  const heap = crest[0] + (crest[1] - crest[0]) * 0.52;
  const [x, z] = [0.35, -0.3];
  parts.add(
    'hard',
    turned(
      [
        [0.56, heap - 0.12],
        [0.56, heap + 0.24],
        [0.6, heap + 0.25],
        [0.6, heap + 0.3],
        [0.58, heap + 0.315],
        [0.48, heap + 0.315],
        [0.47, heap + 0.2],
      ],
      [x, 0, z],
      30,
    ),
    wornEdges(PALETTE.shell),
  );
  const chimney: [number, number, number] = [-2.75, 0, -1.1];
  parts.add(
    'hard',
    turned(
      [
        [0.13, heap - 0.35],
        [0.13, heap + 1.0],
      ],
      chimney,
      14,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.21, heap + 1.05],
        [0.22, heap + 1.08],
        [0.06, heap + 1.17],
      ],
      chimney,
      14,
    ),
    PALETTE.shellDark,
  );
  for (const angle of [0.4, 2.5, 4.6])
    parts.add(
      'fittings',
      rod(
        new Vector3(
          chimney[0] + Math.cos(angle) * 0.11,
          heap + 0.98,
          chimney[2] + Math.sin(angle) * 0.11,
        ),
        new Vector3(
          chimney[0] + Math.cos(angle) * 0.15,
          heap + 1.07,
          chimney[2] + Math.sin(angle) * 0.15,
        ),
        0.012,
        5,
      ),
      PALETTE.steel,
    );
  const lens = new SphereGeometry(0.5, 24, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  parts.add('glass', lens.scale(1, 0.3, 1).translate(x, heap + 0.29, z), PALETTE.linen);
  return new Vector3(x, heap + 0.24, z);
}

/**
 * Where things are light, nothing presses the rooms together: the air inside lifts the roof. The
 * first builders knew no better answer than straps from the hold, screwed into the ground.
 */
function addTieDowns(parts: PartBin, plan: ShellPlan): void {
  const { ring, wall } = plan;
  const front = [-3.55, -0.02].map((x) => ring.nearest(x, 3.4));
  for (const [index, s] of [...front, ring.nearest(-1.0, -3.4), ring.nearest(3.2, -3)].entries()) {
    const { nx, nz } = ring.at(s);
    const out = new Vector3(nx, 0, nz);
    const high = Math.min(wall.crest(s), 9);
    const face = (y: number, away: number): Vector3 =>
      new Vector3(...facePoint(wall, s, y)).addScaledVector(out, away);
    // It is taut: it touches the coils that stand out most and bridges what lies between.
    const base = face(1, 0);
    const heights = Array.from({ length: 61 }, (_, i) => 0.62 + ((high - 0.68) * i) / 60);
    const stand = heights.map((y) => face(y, 0.012).sub(base).dot(out));
    const path = Array.from({ length: 21 }, (_, k) => {
      const near = stand.slice(Math.max(0, k * 3 - 4), k * 3 + 5);
      const y = heights[k * 3]!;
      return face(y, 0).addScaledVector(out, Math.max(...near) + 0.012 - stand[k * 3]!);
    });
    const hold = path
      .reduce((best, p) => (Math.abs(p.y - 1.28) < Math.abs(best.y - 1.28) ? p : best))
      .clone();
    const last = path.at(-1)!;
    // One of them has to go over the bench.
    const overBench = index === 1 && plan.form.lift === 0;
    const foot = face(0.3, overBench ? 0.85 : 0.5).setY(0.05);
    const corner = overBench ? [face(0.72, 0.4), face(0.7, 0.44)] : [];
    const next = corner[1] ?? path[0]!;
    path.unshift(foot.clone().lerp(next, 0.04), foot.clone().lerp(next, 0.6), ...corner.reverse());
    path.push(
      last
        .clone()
        .addScaledVector(out, -0.12)
        .setY(last.y + 0.12),
    );
    path.push(
      last
        .clone()
        .addScaledVector(out, -0.55)
        .setY(last.y + 0.08),
    );
    path.push(
      last
        .clone()
        .addScaledVector(out, -1.1)
        .setY(last.y - 0.25),
    );
    const across = new Vector3(nz, 0, -nx);
    const normals = path.map((_, i) => {
      const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
      const normal = b.clone().sub(a).cross(across).normalize();
      return normal.dot(out) + normal.y < 0 ? normal.negate() : normal;
    });
    parts.add('hard', webbing(path, normals, 0.085, 0.012), STRAP);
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
      rod(foot.clone().setY(-0.1), foot.clone().setY(0.12), 0.022, 8),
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
  const { ring, wall } = plan;
  for (const [x, z, rows] of [
    [-3.75, 2.6, 6],
    [4.7, -1.8, 5],
    [-0.4, -3.4, 5],
  ] as const) {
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
export function addLandedParts(parts: PartBin, plan: ShellPlan): Entrance & { well: Vector3 } {
  const { window } = plan.form;
  const frame: Space = (x, y, z) => new Vector3(window.x + x, window.y + y, plan.glassZ + 0.2 + z);
  addBedding(parts, plan, frame, window, REACH.landed.window);
  if (!plan.form.isIce)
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
    gasket: plan.form.isIce,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  });
  const entrance = addPorchCrate(parts, plan);
  addBottles(parts, plan);
  plan.ports.forEach(({ width, height, space, opening }, index) => {
    addBedding(
      parts,
      plan,
      space,
      { width, height, radius: height / 2 },
      REACH.landed.port,
      opening,
    );
    clampedWindow(parts, {
      at: space,
      width,
      height,
      radius: height / 2,
      depth: 0.24,
      reach: 0.11,
      framePaint: wornEdges(PALE),
      boltPaint: PALETTE.shell,
      boltPitch: 0.2,
      detail: 0.55,
    });
    entrance.nooks.push(
      addNook(
        parts,
        `nook${index}`,
        within(space, { position: [0, 0, -0.24] }),
        { width: width + 0.4, height: 0.9, depth: 0.3 },
        { wall: PALETTE.lining, cloth: PALETTE.wool, floor: PALETTE.wood },
      ),
    );
  });
  if (plan.form.weight === 0) addTieDowns(parts, plan);
  if (plan.form.weight === 2 && !plan.form.isIce) addShoring(parts, plan);
  return { ...entrance, well: addRoof(parts, plan) };
}
