import { SphereGeometry, Vector2, Vector3 } from 'three';
import {
  clampedWindow,
  crateShell,
  doorHole,
  grabRail,
  lampStrip,
  pressureDoor,
} from '../../kit/hard-parts';
import { within } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  profileRing,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { addNook, carry, closingWall, doorReveal, openingSpace, windowField } from './places';
import type { ShellPlan } from './shell';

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

const LEAF = { width: 1.02, height: 1.91 };

/** The crate that everything came in is the porch now. The coils had to go around its corners. */
function addPorchCrate(parts: PartBin, plan: ShellPlan): Entrance {
  const { door } = plan.form;
  const depth = 1.7;
  const middle = door.floor + door.height / 2;
  const space = openingSpace(plan, plan.doorOpening, middle, 0.42);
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
    closingWall(plan, plan.doorOpening, middle, within(space, { position: [0, 0, -0.1] }), {
      y: 0,
      width: door.width - 0.08,
      height: door.height - 0.08,
      radius: 0.3,
    }),
    PALETTE.canvas,
  );
  parts.add('hard', doorReveal(plan, plan.doorOpening, middle, space), PALETTE.canvas);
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
  // Bags jammed into the gap between a square crate and a round arch.
  const roof = middle + door.height / 2 + 0.03;
  for (const [x, turn, wide] of [
    [-0.36, 0.06, 0.62],
    [0.34, -0.05, 0.6],
  ] as const) {
    const bag = softBox([wide, 0.24, 0.42], [0, 0, 0], 0.115, [0, 0, 0], 4);
    const place = within(space, { position: [x, roof - middle + 0.11, 0.4] });
    parts.add(
      'hard',
      carry(bag, (px, py, pz) =>
        place(px, py + (py > 0 ? 0.03 * Math.cos((px / wide) * Math.PI) : 0), pz + turn * px),
      ),
      shade(PALETTE.ballast, x < 0 ? 1 : 0.92),
    );
  }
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
  const opening = plan.backOpening;
  const low = opening.sill;
  const space = openingSpace(plan, opening, low, 0.42);
  parts.add(
    'hard',
    carry(softBox([2.3, 1.75, 0.05], [0, 0.85, -0.3], 0.01), space),
    PALETTE.shellDark,
  );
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

/** Everything of the ship that the landed put into their first printed house. */
export function addLandedParts(parts: PartBin, plan: ShellPlan): Entrance & { well: Vector3 } {
  const { window } = plan.form;
  // Ship's canvas, blown tight inside the coils. It shows wherever they leave a gap.
  parts.add('hard', windowField(plan, { z: plan.glassZ + 0.13, pads: 0.045 }), PALETTE.canvas);
  clampedWindow(parts, {
    at: { position: [window.x, window.y, plan.glassZ + 0.2] },
    groups: { lining: 'room' },
    width: window.width,
    height: window.height,
    radius: window.radius,
    depth: 0.52,
    mullions: [0.72],
    sill: true,
    detail: 0.9,
    innerReach: 0.2,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.5),
  });
  const entrance = addPorchCrate(parts, plan);
  addBottles(parts, plan);
  const y = plan.form.floor + 1.36;
  plan.ports.forEach(({ opening, width }, index) => {
    const space = openingSpace(plan, opening, y, 0.34);
    const height = Math.min(width, 0.5);
    parts.add(
      'hard',
      closingWall(plan, opening, y, within(space, { position: [0, 0, -0.06] }), {
        y: 0,
        width: width + 0.02,
        height: height + 0.02,
        radius: height / 2,
      }),
      PALETTE.canvas,
    );
    clampedWindow(parts, {
      at: space,
      width,
      height,
      radius: height / 2,
      depth: 0.24,
      reach: 0.11,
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
  return { ...entrance, well: addRoof(parts, plan) };
}
