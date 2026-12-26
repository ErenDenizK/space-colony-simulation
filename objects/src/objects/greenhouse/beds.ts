import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  orientOutward,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
  stage,
} from '../../kit/shapes';
import { basil, fillCrate, Foliage, LOW_CROPS, type Planting, TALL_CROPS } from './crops';
import { BAY_METERS, type Hull } from './form';
import { LAMP_LINE } from './lamp-line';

const EARTH = new Color(0x4a3626);
const BED = {
  front: { from: 0.78, to: 1.84, height: 0.56 },
  back: { from: -1.66, to: -0.38, height: 0.4 },
} as const;
const WALK = { from: -0.34, to: 0.74, height: 0.13 };

/** Two rows of strings: a full one toward the walkway, and one behind it for the plants there. */
const ROWS = [
  { z: -0.68, wire: 2.42 },
  { z: -1.28, wire: 2.12 },
] as const;

/** A trough of sand-colored cloth in a metal frame, one for each bay, filled with dark earth. */
function addTrough(
  parts: PartBin,
  x: number,
  bed: { from: number; to: number; height: number },
): void {
  const width = BAY_METERS - 0.07;
  const middle = (bed.from + bed.to) / 2;
  const depth = bed.to - bed.from;
  parts.add(
    'room',
    softBox(
      [width - 0.02, bed.height - 0.1, depth - 0.02],
      [x, (bed.height + 0.02) / 2, middle],
      0.008,
    ),
    PALETTE.ballast,
  );
  for (const z of [bed.from, bed.to])
    parts.add('room', softBox([width, 0.06, 0.05], [x, bed.height, z], 0.008), PALETTE.shell);
  for (const side of [-1, 1])
    parts.add(
      'room',
      softBox([0.05, 0.06, depth], [x + (side * (width - 0.05)) / 2, bed.height, middle], 0.008),
      PALETTE.shell,
    );
  const [columns, rows] = [4, 9];
  const earth = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_, c) => {
      const [u, v] = [c / columns, r / rows];
      const mound = 0.012 * Math.sin(u * 17 + v * 5) + 0.014 * Math.sin(v * Math.PI * 6);
      return new Vector3(
        x + (u - 0.5) * width,
        bed.height - 0.01 + mound,
        middle + (v - 0.5) * depth,
      );
    }),
  );
  parts.add('room', gridSurface(earth, { flip: true }), (position) =>
    shade(EARTH, 1 + 6 * (position.y - bed.height)),
  );
}

function addFloor(parts: PartBin, hull: Hull): void {
  const [left, right] = [hull.end + 0.04, hull.crateBack];
  // The body narrows toward the crate, and the floor with it.
  for (const [from, to, depth] of [
    [left, hull.start, 3.7],
    [hull.start, right, 2.1],
  ] as const)
    parts.add(
      'room',
      softBox([to - from, 0.05, depth], [(from + to) / 2, 0.03, 0.08], 0.008),
      shade(EARTH, 1.3),
    );
  // Boards run across the walkway, so that a wheel feels them and a boot does not slip.
  const pitch = 0.21;
  const count = Math.floor((right - left) / pitch);
  for (let i = 0; i < count; i += 1)
    parts.add(
      'room',
      softBox(
        [pitch - 0.018, 0.035, WALK.to - WALK.from],
        [right - (i + 0.5) * pitch, WALK.height, (WALK.from + WALK.to) / 2],
        0.004,
      ),
      shade(PALETTE.wood, 0.9 + 0.1 * Math.sin(i * 2.4)),
    );
}

function addCrops(parts: PartBin, hull: Hull, planting: Planting): void {
  const { random } = planting;
  const lowStart = Math.floor(random() * 2);
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const x = hull.bayMiddle(bay);
    addTrough(parts, x, BED.back);
    const tall = TALL_CROPS[Math.floor(bay / 2) % TALL_CROPS.length]!;
    ROWS.forEach(({ z, wire }, row) => {
      const reach = wire - BED.back.height;
      const count = Math.max(1, Math.round((BAY_METERS / tall.pitch) * (row === 0 ? 1 : 0.55)));
      for (let i = 0; i < count; i += 1) {
        const at = new Vector3(
          x + ((i + 0.5) / count - 0.5) * BAY_METERS + (random() - 0.5) * 0.04,
          BED.back.height,
          z + (random() - 0.5) * 0.05,
        );
        tall.grow(reach)({ ...planting, detail: row === 0 ? 1 : 0.5 }, at);
        if (tall.isClimber)
          parts.add('room', rod(at, at.clone().setY(wire), 0.0035, 4), PALETTE.linen);
      }
    });
    for (let i = 0; i < 4; i += 1)
      basil(
        planting,
        new Vector3(
          x + ((i + 0.5) / 4 - 0.5) * (BAY_METERS - 0.1),
          BED.back.height,
          BED.back.to - 0.12 + (random() - 0.5) * 0.03,
        ),
      );
    // The first bay is where the harvest is packed, so nothing grows there.
    if (bay === 0) continue;
    addTrough(parts, x, BED.front);
    const low = LOW_CROPS[(bay - 1 + lowStart) % LOW_CROPS.length]!;
    const depth = BED.front.to - BED.front.from - 0.16;
    const rows = Math.round(depth / Math.max(0.29, low.pitch));
    const count = Math.floor((BAY_METERS - 0.05) / low.pitch);
    for (let row = 0; row < rows; row += 1)
      for (let i = 0; i < count; i += 1)
        low.grow(
          { ...planting, detail: row === rows - 1 ? 1 : row === rows - 2 ? 0.55 : 0.45 },
          new Vector3(
            x + ((i + 0.5 + (row % 2 ? 0.2 : -0.2)) / count - 0.5) * (BAY_METERS - 0.1),
            BED.front.height,
            BED.front.from + 0.08 + ((row + 0.5) / rows) * depth + (random() - 0.5) * 0.03,
          ),
        );
  }
  for (const { z, wire } of ROWS)
    parts.add(
      'room',
      rod(new Vector3(hull.start, wire, z), new Vector3(hull.end + 0.04, wire, z), 0.006, 6),
      PALETTE.steel,
    );
}

/** The packing table: a harvest crate, a watering can, and the tools on their rail. */
function addTable(parts: PartBin, hull: Hull, planting: Planting): void {
  const x = hull.bayMiddle(0);
  const top = 0.82;
  const z = 1.3;
  const width = BAY_METERS - 0.12;
  parts.add('room', softBox([width, 0.045, 0.86], [x, top - 0.022, z], 0.012), PALETTE.wood);
  parts.add('room', softBox([width - 0.1, 0.03, 0.7], [x, 0.36, z], 0.01), PALETTE.woodDark);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      parts.add(
        'room',
        softBox(
          [0.05, top - 0.06, 0.05],
          [x + sx * (width / 2 - 0.05), top / 2, z + sz * 0.37],
          0.009,
        ),
        PALETTE.shell,
      );
  // The crate has open slats, so that one sees that it is full.
  const crate = { x: x - 0.12, width: 0.56, depth: 0.4, height: 0.2, z: z + 0.14 };
  for (const side of [-1, 1]) {
    for (const y of [0.045, 0.115, 0.185]) {
      parts.add(
        'room',
        softBox(
          [crate.width, 0.05, 0.014],
          [crate.x, top + y, crate.z + (side * crate.depth) / 2],
          0.006,
        ),
        PALETTE.wood,
      );
      parts.add(
        'room',
        softBox(
          [0.014, 0.05, crate.depth],
          [crate.x + (side * crate.width) / 2, top + y, crate.z],
          0.006,
        ),
        shade(PALETTE.wood, 0.92),
      );
    }
    for (const end of [-1, 1])
      parts.add(
        'room',
        softBox(
          [0.035, 0.22, 0.035],
          [
            crate.x + side * (crate.width / 2 - 0.02),
            top + 0.11,
            crate.z + end * (crate.depth / 2 - 0.02),
          ],
          0.006,
        ),
        PALETTE.woodDark,
      );
  }
  parts.add(
    'room',
    softBox([crate.width, 0.015, crate.depth], [crate.x, top + 0.09, crate.z], 0.004),
    PALETTE.woodDark,
  );
  fillCrate(planting, new Vector3(crate.x, top + 0.14, crate.z), crate.width, crate.depth);
  addCan(parts, new Vector3(x + 0.33, top, z + 0.12));
  addTools(parts, new Vector3(x, 1.62, z - 0.36), width);
}

/** A watering can: painted body, long spout, and a round handle. */
function addCan(parts: PartBin, at: Vector3): void {
  const { x, y, z } = at;
  parts.add(
    'room',
    turned(
      [
        [0.085, 0],
        [0.09, 0.012],
        [0.084, 0.17],
        [0.078, 0.185],
        [0.055, 0.19],
      ],
      [x, y, z],
      28,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    rope(
      [
        [0.07, 0.05],
        [0.125, 0.12, 0.42, 0.62],
        [0.18, 0.19],
        [0.22, 0.24],
      ].map(([out, up]) => new Vector3(x, y + up!, z + out!)),
      (u) => 0.02 - 0.009 * u,
      12,
    ),
    PALETTE.wool,
  );
  const handle = Array.from({ length: 15 }, (_, i) => {
    const angle = -0.75 + (i / 14) * 3.1;
    return new Vector3(x, y + 0.15 + Math.sin(angle) * 0.1, z - 0.045 - Math.cos(angle) * 0.085);
  });
  parts.add('room', rope(handle, 0.009, 10), PALETTE.wool);
}

/** Trowel, fork, and shears hang by size on one rail, where a hand finds them without looking. */
function addTools(parts: PartBin, at: Vector3, width: number): void {
  for (const side of [-1, 1])
    parts.add(
      'room',
      rod(
        at.clone().add(new Vector3((side * width) / 2, 0.03, 0)),
        at.clone().add(new Vector3((side * width) / 2, -0.8, 0)),
        0.014,
        10,
      ),
      PALETTE.shell,
    );
  parts.add('room', softBox([width, 0.05, 0.022], [at.x, at.y, at.z], 0.009), PALETTE.wood);
  const hang = (
    dx: number,
    handle: number,
    blade: [number, number, number, number],
    color: Color,
  ): void => {
    const x = at.x + dx;
    const z = at.z + 0.035;
    const y = at.y - 0.03;
    parts.add(
      'room',
      rod(new Vector3(x, y + 0.045, at.z), new Vector3(x, y + 0.045, z + 0.02), 0.005, 8),
      PALETTE.steel,
    );
    parts.add(
      'room',
      rope(
        [0, 0.01, 0.05, handle - 0.03, handle].map((d) => new Vector3(x, y + 0.03 - d, z)),
        (u) => (u < 0.05 ? 0.011 : 0.015),
        10,
      ),
      color,
    );
    const neck = y + 0.03 - handle;
    parts.add(
      'room',
      rod(new Vector3(x, neck, z), new Vector3(x, neck - 0.06, z), 0.006, 8),
      PALETTE.steel,
    );
    // One closed blade: a flat oval section, dished, that narrows to its shoulder and its tip.
    const around = 16;
    const rows = Array.from({ length: 13 }, (_, r) => {
      const u = (1 - Math.cos((r / 12) * Math.PI)) / 2;
      const half = (blade[0] / 2) * Math.max(0.02, (u ** 0.32 * (1 - u) ** blade[2]) / blade[3]);
      return Array.from({ length: around }, (_, i) => {
        const angle = (i / around) * Math.PI * 2;
        const v = Math.cos(angle);
        const dish = 0.2 * half * (1 - v * v) * Math.sin(Math.PI * u ** 0.6);
        return new Vector3(
          x + v * half,
          neck - 0.05 - u * blade[1],
          z - dish + 0.0026 * Math.sin(angle),
        );
      });
    });
    parts.add('room', orientOutward(gridSurface(rows, { closed: true })), PALETTE.steel);
  };
  hang(-0.3, 0.13, [0.078, 0.18, 0.6, 0.55], PALETTE.accent);
  hang(-0.1, 0.13, [0.045, 0.19, 0.5, 0.58], PALETTE.accent);
  hang(0.1, 0.16, [0.125, 0.12, 0.42, 0.62], blend(PALETTE.accent, PALETTE.wood, 0.5));
}

/** One lamp in each bay, all hooked to one cable from the hoop to the crate. */
function addLights(parts: PartBin, hull: Hull): void {
  const { y, z } = LAMP_LINE;
  const cable = y + 0.13;
  parts.add(
    'room',
    rod(new Vector3(hull.crateBack - 0.05, cable, z), new Vector3(hull.end, cable, z), 0.006, 6),
    PALETTE.steel,
  );
  const half = BAY_METERS / 2 - 0.09;
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const x = hull.bayMiddle(bay);
    parts.add('room', softBox([half * 2, 0.05, 0.2], [x, y, z], 0.016), PALETTE.shell);
    for (const side of [-1, 1]) {
      parts.add(
        'glow',
        softBox([half * 2 - 0.07, 0.016, 0.055], [x, y - 0.024, z + side * 0.05], 0.004),
        PALETTE.linen,
      );
      const hook = new Vector3(x + side * half * 0.8, y + 0.02, z);
      parts.add('room', rod(hook, hook.clone().setY(cable + 0.006), 0.005, 5), PALETTE.steel);
    }
  }
}

export function addBeds(
  parts: PartBin,
  hull: Hull,
  options: { random: () => number; growth: number },
): void {
  const planting: Planting = { ...options, foliage: new Foliage(), detail: 1 };
  stage('floor', () => addFloor(parts, hull));
  stage('beds', () => addCrops(parts, hull, planting));
  stage('table', () => addTable(parts, hull, planting));
  stage('lights', () => addLights(parts, hull));
  planting.foliage.addTo(parts, 'plants');
}
