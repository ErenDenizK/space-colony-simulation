import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  orientOutward,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { CABIN, DOOR, FLOOR_Y, WINDOW } from './cabin';
import { at3, BOX, FRONT_Z, GAP_HALF, OUTER_X } from './layout';

/** Inner faces of the cabin. */
const IN = {
  back: GAP_HALF + 0.14,
  front: OUTER_X - 0.14,
  rear: -FRONT_Z + 0.16,
  door: DOOR.z - 0.18,
  ceiling: CABIN.y + BOX.height / 2 - 0.15,
};
export const ROOM_LAMP = new Vector3(1.75, IN.ceiling - 0.42, -0.35);

/** Upright pads soften the walls: in flight, the crew leans on them. */
function pads(parts: PartBin, from: Vector3, to: Vector3, count: number, inward: Vector3): void {
  const color = shade(PALETTE.lining, 0.92);
  const levels = [FLOOR_Y, FLOOR_Y + 0.05, FLOOR_Y + 0.9, FLOOR_Y + 0.95, FLOOR_Y + 1, IN.ceiling];
  const steps = count * 10;
  const rows = levels.map((y, row) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const puff = 0.075 * Math.abs(Math.sin((i / steps) * count * Math.PI)) ** 0.5;
      return from
        .clone()
        .lerp(to, i / steps)
        .setY(y)
        .addScaledVector(inward, row === 3 ? 0.012 : row === 0 ? 0 : puff);
    }),
  );
  parts.add('room', gridSurface(rows), color);
}

/** A soft slab for seats: round edges, fuller in its middle. */
function cushion(parts: PartBin, size: [number, number, number], at: Vector3, tilt: number): void {
  parts.add(
    'room',
    softBox(size, at.toArray(), Math.min(...size) * 0.46, [0, 0, tilt], 3),
    PALETTE.wool,
  );
}

/** The seat for the landing. It hangs from straps, so that the shock goes into the walls. */
function addSeat(parts: PartBin, z: number): void {
  const x = 1.16;
  const seat = FLOOR_Y + 0.52;
  cushion(parts, [0.56, 0.13, 0.56], at3(x + 0.1, seat, z), 0.06);
  cushion(parts, [0.13, 0.78, 0.52], at3(x - 0.2, seat + 0.46, z), 0.14);
  parts.add(
    'room',
    softBox([0.12, 0.2, 0.34], [x - 0.27, seat + 0.98, z], 0.05, [0, 0, 0.14], 3),
    PALETTE.linen,
  );
  for (const side of [-1, 1]) {
    const dz = side * 0.31;
    parts.add(
      'room',
      rope(
        [
          at3(x + 0.4, seat - 0.05, z + dz),
          at3(x - 0.16, seat - 0.09, z + dz),
          at3(x - 0.24, seat - 0.04, z + dz),
          at3(x - 0.36, seat + 1.1, z + dz),
        ],
        0.022,
        10,
      ),
      PALETTE.wood,
    );
    // Harness over the shoulders.
    parts.add(
      'room',
      softBox([0.012, 0.74, 0.05], [x - 0.12, seat + 0.47, z + side * 0.13], 0.004, [0, 0, 0.14]),
      PALETTE.ballast,
    );
    parts.add(
      'room',
      rod(at3(x + 0.38, seat - 0.05, z + dz), at3(x + 0.36, FLOOR_Y, z + dz), 0.018, 10),
      PALETTE.steel,
    );
  }
}

/** A flap table under the window's end, with the log of the flight. */
function addTable(parts: PartBin): void {
  const y = WINDOW.y - WINDOW.height / 2 + 0.03;
  const [x, z] = [IN.front - 0.36, 0.36];
  parts.add('room', softBox([0.5, 0.035, 0.86], [x, y, z], 0.014, [0, 0, 0], 2), PALETTE.wood);
  parts.add(
    'room',
    turned(
      [
        [0.034, 0],
        [0.04, 0.01],
        [0.041, 0.09],
        [0.037, 0.09],
        [0.034, 0.03],
      ],
      [x + 0.08, y + 0.018, z - 0.27],
      24,
    ),
    PALETTE.linen,
  );
  const handle = Array.from({ length: 9 }, (_, i) => {
    const a = -Math.PI / 2 + (i / 8) * Math.PI;
    return at3(x + 0.08, y + 0.066 + Math.sin(a) * 0.027, z - 0.27 - 0.038 - Math.cos(a) * 0.024);
  });
  parts.add('room', rope(handle, 0.006, 8), PALETTE.linen);
  // An open book: two soft pages over a dark cover.
  parts.add(
    'room',
    softBox([0.27, 0.014, 0.4], [x + 0.02, y + 0.025, z + 0.1], 0.006),
    PALETTE.ink,
  );
  for (const side of [-1, 1]) {
    const page = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      const lift =
        0.034 + 0.022 * Math.sin(Math.min(1, u * 1.5 + 0.1) * Math.PI * 0.95) * (1 - u * 0.4);
      return [-0.125, 0.125].map((dx) => at3(x + 0.02 + dx, y + lift, z + 0.1 + side * u * 0.185));
    });
    parts.add('room', gridSurface(page, { flip: side > 0 }), PALETTE.linen);
  }
}

/** The first plant of the colony travels in the cabin, tied to the wall. */
function addPlant(parts: PartBin, at: Vector3): void {
  parts.add(
    'room',
    turned(
      [
        [0.06, 0],
        [0.066, 0.01],
        [0.082, 0.13],
        [0.09, 0.132],
        [0.09, 0.158],
        [0.08, 0.158],
        [0.076, 0.14],
      ],
      at.toArray(),
      28,
    ),
    PALETTE.clay,
  );
  for (let i = 0; i < 11; i += 1) {
    const a = i * 2.4;
    const long = 0.2 + 0.1 * Math.sin(i * 1.9);
    const rise = 0.34 - i * 0.017;
    const out = at3(Math.cos(a), 0, Math.sin(a));
    const wide = at3(-Math.sin(a), 0, Math.cos(a));
    const root = at.clone().setY(at.y + 0.14);
    const rows = Array.from({ length: 11 }, (_, r) => {
      const u = r / 10;
      const leaf = Math.max(0, (u - 0.35) / 0.65);
      const half = 0.006 + 0.047 * Math.sin(leaf ** 0.75 * Math.PI);
      const middle = root.clone().addScaledVector(out, long * u ** 1.4);
      middle.y += rise * (1.5 * u - 0.75 * u * u);
      return [-1, 0, 1].map((s) =>
        middle
          .clone()
          .addScaledVector(wide, s * half)
          .setY(middle.y + Math.abs(s) * half * 0.45),
      );
    });
    parts.add('room', gridSurface(rows), blend(PALETTE.leafDark, PALETTE.leaf, (i % 4) / 3));
  }
}

/** Rear wall: a shelf with blankets, and a suit's helmet beside it, ready for the first walk. */
function addRearWall(parts: PartBin): void {
  const z = IN.rear + 0.24;
  const y = FLOOR_Y + 1.28;
  parts.add('room', softBox([1.9, 0.035, 0.36], [1.86, y, z], 0.014, [0, 0, 0], 2), PALETTE.wood);
  for (const x of [1.1, 2.62])
    parts.add('room', softBox([0.03, 0.12, 0.3], [x, y - 0.07, z - 0.02], 0.01), PALETTE.woodDark);
  for (const [x, dy, r, color] of [
    [1.66, 0.12, 0.1, PALETTE.ink],
    [1.88, 0.12, 0.1, PALETTE.linen],
    [1.77, 0.292, 0.1, PALETTE.wool],
  ] as const) {
    const turns = Array.from({ length: 60 }, (_, i) => {
      const a = (i / 59) * Math.PI * 5;
      return at3(
        x + Math.cos(a) * r * (0.15 + 0.8 * (i / 59)),
        y + dy + Math.sin(a) * r * (0.15 + 0.8 * (i / 59)),
        z + 0.155,
      );
    });
    parts.add('room', rod(at3(x, y + dy, z - 0.14), at3(x, y + dy, z + 0.15), r, 28), color);
    parts.add('room', rope(turns, 0.011, 6), shade(color, 0.86));
  }
  addPlant(parts, at3(2.42, y + 0.018, z));
  // The locker for tools is also the place to sit and look out.
  parts.add(
    'room',
    softBox([1.9, 0.62, 0.5], [1.9, FLOOR_Y + 0.31, z + 0.06], 0.04, [0, 0, 0], 2),
    PALETTE.shell,
  );
  cushion(parts, [1.84, 0.13, 0.5], at3(1.9, FLOOR_Y + 0.69, z + 0.06), 0);
  parts.add(
    'room',
    softBox([0.5, 0.34, 0.14], [2.52, FLOOR_Y + 0.93, z - 0.04], 0.065, [-0.22, 0, 0.05], 3),
    PALETTE.linen,
  );
}

export function addRoom(parts: PartBin): void {
  const [x, z] = [(IN.back + IN.front) / 2, (IN.rear + IN.door) / 2];
  const [w, d] = [IN.front - IN.back + 0.1, IN.door - IN.rear + 0.1];
  parts.add('room', softBox([w, 0.05, d], [x, FLOOR_Y - 0.03, z], 0.01), PALETTE.woodDark);
  parts.add('room', softBox([w, 0.05, d], [x, IN.ceiling + 0.02, z], 0.01), PALETTE.lining);
  pads(parts, at3(IN.back, 0, IN.rear), at3(IN.back, 0, IN.door), 7, at3(1, 0, 0));
  pads(parts, at3(IN.back, 0, IN.rear), at3(IN.front, 0, IN.rear), 6, at3(0, 0, 1));
  pads(parts, at3(IN.back, 0, IN.door), at3(IN.front, 0, IN.door), 6, at3(0, 0, -1));
  addSeat(parts, -0.62);
  addSeat(parts, 0.28);
  addTable(parts);
  addRearWall(parts);
  // The lamp: a shallow dish on a short stem.
  const { x: lx, y: ly, z: lz } = ROOM_LAMP;
  parts.add(
    'room',
    rod(at3(lx, ly + 0.1, lz), at3(lx, IN.ceiling, lz), 0.012, 10),
    PALETTE.fitting,
  );
  const dish = Array.from({ length: 10 }, (_, i): [number, number] => {
    const a = (i / 9) * (Math.PI / 2);
    return [Math.max(0.01, Math.sin(a) * 0.2), Math.cos(a) * 0.1];
  });
  parts.add('room', turned(dish, [lx, ly + 0.02, lz], 36), PALETTE.linen);
  parts.add(
    'glow',
    orientOutward(
      gridSurface(
        [0.01, 0.06, 0.1, 0.105].map((r, i) =>
          Array.from({ length: 28 }, (_, k) =>
            at3(
              lx + Math.cos((k / 28) * 6.2832) * r,
              ly - 0.02 + [0, 0.01, 0.04, 0.07][i]!,
              lz + Math.sin((k / 28) * 6.2832) * r,
            ),
          ),
        ),
        { closed: true },
      ),
    ),
    PALETTE.linen,
  );
}
