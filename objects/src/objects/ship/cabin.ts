import { Vector2, Vector3 } from 'three';
import {
  clampedWindow,
  crateShell,
  doorHole,
  grabRail,
  lampStrip,
  pressureDoor,
  radiator,
} from '../../kit/hard-parts';
import { PALETTE } from '../../kit/palette';
import { lerp, type PartBin, softBox } from '../../kit/shapes';
import { quilt, type Spot, strap } from '../../kit/soft-parts';
import { sealSeams } from './crates';
import { eyePlate } from './fittings';
import { BOX, FRONT_Z, LOWER_MIDDLE, OUTER_X, STACK_X, at3 } from './layout';

export const CABIN = new Vector3(STACK_X, LOWER_MIDDLE, 0);
export const FLOOR_Y = CABIN.y - BOX.height / 2 + 0.18;
export const DOOR = { z: FRONT_Z - 0.7, y: FLOOR_Y + 0.1 + 1.91 / 2 };
/** The head of the window shares its line with the head of the door. */
export const WINDOW = { z: -0.32, y: DOOR.y + 0.33, width: 1.9, height: 1.25, radius: 0.24 };
export const DOOR_LAMP = at3(CABIN.x, CABIN.y + BOX.height / 2 - 0.2, FRONT_Z - 0.25);

export function addCabin(parts: PartBin): void {
  crateShell(parts, {
    at: { position: CABIN },
    groups: { lining: 'porch' },
    ...BOX,
    recess: 0.8,
    bulkhead: {
      at: FRONT_Z - DOOR.z,
      hole: doorHole().map((p) => p.add(new Vector2(0, DOOR.y - CABIN.y))),
    },
    right: [
      {
        ...WINDOW,
        y: WINDOW.y - CABIN.y,
        width: WINDOW.width + 0.06,
        height: WINDOW.height + 0.06,
        radius: WINDOW.radius + 0.03,
      },
    ],
    hoops: [-1.6, 0.98],
  });
  sealSeams(parts, CABIN, 1);
  // Heat leaves through the back, in the shade of the stacks.
  radiator(parts, {
    at: { position: [CABIN.x, CABIN.y, -FRONT_Z + 0.031], facing: [0, 0, -1] },
    width: 1.98,
    height: 2.06,
    pitch: 0.15,
  });
  pressureDoor(parts, {
    at: { position: [CABIN.x, DOOR.y, DOOR.z] },
    portAt: FLOOR_Y + 1.5 - DOOR.y,
    detail: 0.7,
  });
  for (const side of [-1, 1])
    grabRail(parts, {
      at: { position: [CABIN.x + side * 0.76, DOOR.y + 0.08, DOOR.z] },
      length: 0.9,
    });
  clampedWindow(parts, {
    at: { position: [OUTER_X, WINDOW.y, WINDOW.z], facing: [1, 0, 0] },
    groups: { lining: 'room' },
    ...WINDOW,
    reach: 0.12,
    depth: 0.3,
    gasket: true,
    boltPitch: 0.3,
    detail: 0.7,
    mullions: [0.55],
    liningPaint: PALETTE.wood,
  });
  addBlanket(parts);
  parts.add(
    'hard',
    softBox([BOX.width - 0.34, 0.05, 0.72], [CABIN.x, FLOOR_Y - 0.025, DOOR.z + 0.34], 0.01),
    PALETTE.fitting,
  );
  lampStrip(parts, {
    at: {
      position: DOOR_LAMP.clone().setY(CABIN.y + BOX.height / 2 - BOX.wall),
      facing: [0, -1, 0],
      up: [0, 0, 1],
    },
  });
}

/** Quilt between the rear hoop and the front rim, held at the other hoop and above the window. */
const BLANKET = { from: -1.5, to: 1.79, straps: [-0.32, 0.98] } as const;
/** Lowest edge on the outer side, clear of the window, and on the side of the locks. */
const HEM = { outer: 0.5, inner: 0.36 };

/**
 * The crew's crate keeps the quilt on its back, like the crate of the house. It needs warmth where
 * the cargo needs none, and so it is the one crate that shows from afar.
 */
function addBlanket(parts: PartBin): void {
  const lift = 0.038;
  const r = BOX.radius + lift;
  const [w, h] = [BOX.width / 2 + lift, BOX.height / 2 + lift];
  const arc = (r * Math.PI) / 2;
  const flat = (w - r) * 2;
  const [first, last] = [HEM.inner - BOX.radius, HEM.outer - BOX.radius];
  const total = first + arc + flat + arc + last;
  const section = (meters: number): { x: number; y: number; nx: number; ny: number } => {
    let d = meters;
    if (d < first) return { x: -w, y: h - r - first + d, nx: -1, ny: 0 };
    d -= first;
    if (d < arc) {
      const a = d / r;
      return {
        x: -w + r - Math.cos(a) * r,
        y: h - r + Math.sin(a) * r,
        nx: -Math.cos(a),
        ny: Math.sin(a),
      };
    }
    d -= arc;
    if (d < flat) return { x: -w + r + d, y: h, nx: 0, ny: 1 };
    d -= flat;
    if (d < arc) {
      const a = d / r;
      return {
        x: w - r + Math.sin(a) * r,
        y: h - r + Math.cos(a) * r,
        nx: Math.sin(a),
        ny: Math.cos(a),
      };
    }
    d -= arc;
    return { x: w, y: h - r - d, nx: 1, ny: 0 };
  };
  const length = BLANKET.to - BLANKET.from;
  const surface = (u: number, v: number): Spot => {
    const { x, y, nx, ny } = section(u * total);
    return {
      point: at3(CABIN.x + x, CABIN.y + y, lerp(BLANKET.from, BLANKET.to, v)),
      normal: at3(nx, ny, 0),
    };
  };
  const on = quilt(parts, surface, {
    sizeMeters: [total, length],
    strapsV: BLANKET.straps.map((z) => (z - BLANKET.from) / length),
    swellMeters: 0.075,
    hemRadius: 0.02,
    perMeter: 7,
    seed: 5,
  });
  for (const z of BLANKET.straps) {
    const v = (z - BLANKET.from) / length;
    const hem = surface(1, v).point;
    const foot = at3(OUTER_X + (z > 0 ? 0.032 : 0), hem.y - 0.14, z);
    const ring = eyePlate(parts, {
      at: foot,
      facing: at3(1, 0, 0),
      pull: at3(0, 1, 0),
      across: at3(0, 0, 1),
      strapWidth: 0.07,
      detail: 0.8,
    });
    strap(
      parts,
      Array.from({ length: 26 }, (_, i) => on(0.02 + (i / 25) * 0.96, v, 0.004)),
      { ring, stitched: false, buckle: 'cam', buckleMeters: 0.36, bendMeters: 0.05 },
    );
  }
}
