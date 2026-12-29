import { Vector3 } from 'three';
import { allIn, clampedWindow, crateShell, pressureGauge, radiator } from '../../kit/hard-parts';
import { PALETTE } from '../../kit/palette';
import {
  gridSurface,
  loftLoops,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';
import { LASHING } from './deck';
import { cutBox, type Plan } from './form';
import { addHatchWell } from './hatch';
import { addSonde } from './sonde';
import { addCounterweight, addKeel, addTanks, addUnderside, CRATE, crateX, KEEL_Y } from './keel';

const WINDOW = { width: 2.3, height: 1.15, y: -2.0 };
const FLOOR = -3.35;
/** Radius of the edges around both ends of the crate. */
const END_ROUND = 0.26;

export const roomLamp = (plan: Plan): Vector3 => new Vector3(crateX(plan) + 0.3, -1.45, 0.7);
export const windowCenter = (plan: Plan): Vector3 =>
  new Vector3(crateX(plan), WINDOW.y, CRATE.depth / 2);

export function addMachineCrate(parts: PartBin, plan: Plan): void {
  const x = crateX(plan);
  const y = CRATE.top - CRATE.height / 2;
  const windowCut = {
    z: 0,
    y: WINDOW.y - y,
    width: WINDOW.width + 0.2,
    height: WINDOW.height + 0.2,
    radius: 0.42,
  };
  const field = (z: number, width: number, isField = true) => ({
    z,
    y: WINDOW.y - y,
    width,
    height: WINDOW.height + 0.33,
    radius: 0.22,
    isField,
  });
  crateShell(parts, {
    at: { position: [x, y, 0], facing: [1, 0, 0] },
    width: CRATE.depth,
    height: CRATE.height,
    depth: CRATE.length - END_ROUND * 2,
    radius: 0.3,
    front: 'none',
    back: 'none',
    // Seen along the crate, the front of the platform is on the left.
    left: [field(-2.33, 1.15), windowCut, field(2.33, 1.15)],
    right: [field(-2.33, 1.15), field(2.33, 1.15)],
    hoops: [-1.62, 1.62],
    hoopHalfWidth: 0.09,
    groups: { hard: 'under' },
  });
  for (const side of [1, -1]) addRoundEnd(parts, x, y, side);
  clampedWindow(parts, {
    at: { position: windowCenter(plan).toArray() },
    width: WINDOW.width,
    height: WINDOW.height,
    radius: 0.32,
    depth: 0.4,
    mullions: [0.42],
    sill: true,
    boltPitch: 0.4,
    detail: 0.55,
    gasket: false,
    groups: { lining: 'room' },
  });
  radiator(parts, {
    at: { position: [x, y, -CRATE.depth / 2], facing: [0, 0, -1] },
    width: 2.7,
    height: 1.9,
    pitch: 0.6,
  });
  // Two beams between the lashing beams carry the crate at its hoops.
  for (const dx of [-1.62, 1.62])
    parts.add(
      'under',
      cutBox([0.26, 0.2, LASHING.z * 2], [x + dx, CRATE.top + 0.1, 0], 0.018),
      PALETTE.fitting,
    );
  addHatchWell(parts, plan, CRATE.top, FLOOR);
  addRoom(parts, plan);
}

/** The ends of the crate roll over as softly as its long edges do. */
function addRoundEnd(parts: PartBin, x: number, y: number, side: number): void {
  const start = CRATE.length / 2 - END_ROUND - 0.04;
  const rows = [
    [0, 0],
    [0, 0.04],
    ...Array.from({ length: 6 }, (_, i): [number, number] => {
      const angle = ((i + 1) / 6) * (Math.PI / 2);
      return [END_ROUND * (1 - Math.cos(angle)), 0.04 + END_ROUND * Math.sin(angle)];
    }),
    [END_ROUND + 0.06, END_ROUND + 0.04],
  ].map(([inset, out]) =>
    roundedRectangle(
      CRATE.depth - inset! * 2,
      CRATE.height - inset! * 2,
      Math.max(0.3 - inset!, 0.05),
      7,
    ).map((p) => new Vector3(x + side * (start + out!), y + p.y, -side * p.x)),
  );
  parts.add('under', gridSurface(rows, { closed: true }), PALETTE.shell);
  parts.add('under', loftLoops([rows[rows.length - 1]!], { capEnd: true }), PALETTE.shell);
}

/** A room for one person on watch, simple because it is seen from the outside only. */
function addRoom(parts: PartBin, plan: Plan): void {
  const x = crateX(plan);
  const [floor, ceiling, back, front] = [FLOOR, -0.95, -0.9, CRATE.depth / 2 - 0.38];
  const [w, h, d] = [4.6, ceiling - floor, front - back];
  const middle: [number, number, number] = [x, (floor + ceiling) / 2, (front + back) / 2];
  const slab = (
    size: [number, number, number],
    at: [number, number, number],
    color = PALETTE.lining,
  ): void => {
    parts.add('room', softBox(size, at, 0), color);
  };
  slab([w, h, 0.05], [x, middle[1], back]);
  slab([0.05, h, d], [x - w / 2, middle[1], middle[2]]);
  slab([0.05, h, d], [x + w / 2, middle[1], middle[2]]);
  slab([w, 0.05, d], [x, ceiling, middle[2]]);
  slab([w, 0.05, d], [x, floor, middle[2]], PALETTE.wood);
  // The desk with its instruments, a shelf, bottles, and somebody's plant and mug.
  slab([1.9, 0.06, 0.7], [x + 0.45, -2.46, back + 0.38], PALETTE.wood);
  slab([1.86, 0.8, 0.5], [x + 0.45, -2.9, back + 0.3], PALETTE.shell);
  slab([1.9, 0.72, 0.12], [x + 0.45, -1.86, back + 0.1], PALETTE.shell);
  for (const [i, reading] of [0.62, 0.4].entries())
    pressureGauge(parts, {
      at: { position: [x + 0.15 + i * 0.5, -1.82, back + 0.16] },
      radius: 0.15,
      reading,
      groups: allIn('room'),
    });
  for (const [i, paint] of [PALETTE.linen, PALETTE.wool, PALETTE.shell].entries())
    parts.add(
      'room',
      turned(
        [
          [0.17, 0],
          [0.18, 0.04],
          [0.18, 1.1],
          [0.14, 1.24],
          [0.05, 1.32],
          [0.05, 1.45],
        ],
        [x - 2.02 + i * 0.42, floor + 0.03, back + 0.3],
        14,
      ),
      paint,
    );
  parts.add(
    'room',
    turned(
      [
        [0.05, 0],
        [0.055, 0.12],
        [0.045, 0.12],
      ],
      [x + 0.6, -2.43, back + 0.5],
      20,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    turned(
      [
        [0.09, 0],
        [0.13, 0.2],
        [0.11, 0.2],
      ],
      [x - 0.02, -2.43, back + 0.4],
      24,
    ),
    PALETTE.clay,
  );
  for (let i = 0; i < 9; i += 1) {
    const angle = i * 2.4;
    const reach = 0.16 + 0.03 * (i % 3);
    const path = Array.from({ length: 6 }, (_, j) => {
      const u = j / 5;
      return new Vector3(
        x - 0.02 + Math.cos(angle) * reach * u,
        -2.24 + 0.42 * u * (1 - 0.45 * u),
        back + 0.4 + Math.sin(angle) * reach * u,
      );
    });
    parts.add(
      'room',
      rope(path, (t) => 0.006 + 0.03 * Math.sin(Math.PI * t) ** 1.2, 5),
      PALETTE.leaf,
    );
  }
  // The stool in front of the desk.
  parts.add(
    'room',
    turned(
      [
        [0.2, 0],
        [0.21, 0.04],
        [0.19, 0.08],
      ],
      [x + 0.5, -2.86, back + 1.05],
      28,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    rod(
      new Vector3(x + 0.5, floor, back + 1.05),
      new Vector3(x + 0.5, -2.84, back + 1.05),
      0.03,
      12,
    ),
    PALETTE.steel,
  );
  const lamp = roomLamp(plan);
  parts.add(
    'lamp',
    place(
      turned(
        [
          [0.1, 0.1],
          [0.19, 0],
          [0.15, -0.03],
          [0.02, -0.03],
        ],
        [0, 0, 0],
        28,
      ),
      [lamp.x, lamp.y + 0.12, lamp.z],
    ),
    PALETTE.linen,
  );
  parts.add(
    'room',
    rod(new Vector3(lamp.x, lamp.y + 0.2, lamp.z), new Vector3(lamp.x, ceiling, lamp.z), 0.008, 6),
    PALETTE.rubber,
  );
}

export function addHull(parts: PartBin, plan: Plan): void {
  addUnderside(parts, plan);
  addKeel(parts, plan);
  addCounterweight(parts, plan);
  addMachineCrate(parts, plan);
  addTanks(parts, plan);
  addSonde(parts, new Vector3(plan.bowX, KEEL_Y - 0.24, 0));
}
