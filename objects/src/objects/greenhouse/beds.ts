import { type BufferGeometry, Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
  stage,
} from '../../kit/shapes';
import { beam } from './beam';
import { fillCrate, growBlock, growClover, LOW_CROPS } from './crops';
import { Foliage } from './foliage';
import { BAY_METERS, type Hull } from './form';
import type { Planting } from './greens';
import { growHedge } from './hedge';
import { LAMP_LINE } from './lamp-line';

const EARTH = new Color(0x4a3626);
const BED = {
  front: { from: 0.78, to: 1.84, height: 0.56 },
  back: { from: -1.66, to: -0.38, height: 0.4 },
} as const;
const WALK = { from: -0.34, to: 0.74, height: 0.13 };

/** Two wires carry the tall crops: one over the front of their bed, and a lower one behind. */
const WIRES = [
  { z: -0.68, y: 2.42, foot: -0.45 },
  { z: -1.28, y: 2.12, foot: -1.58 },
] as const;

/**
 * A long trough of cloth between two rails. Its foot is dark with damp.
 */
function addTrough(
  parts: PartBin,
  hull: Hull,
  bed: { from: number; to: number; height: number },
  firstBay: number,
): void {
  const right = hull.start - firstBay * BAY_METERS - 0.05;
  const left = hull.end + 0.12;
  const middle = (right + left) / 2;
  const cloth = shade(PALETTE.ballast, 0.8);
  const count = hull.bays - firstBay;
  for (const [z, out] of [
    [bed.to, 1],
    [bed.from, -1],
  ] as const) {
    const rows = [0.05, 0.96].map((share) =>
      Array.from(
        { length: count + 1 },
        (_, i) =>
          new Vector3(
            lerp(left, right, i / count),
            bed.height * share,
            z - out * (share < 0.5 ? 0.07 : 0.01),
          ),
      ),
    );
    parts.add('room', gridSurface(rows, { flip: out < 0 }), ({ y }) =>
      shade(cloth, lerp(0.4, 1, y / bed.height)),
    );
    parts.add(
      'room',
      beam([right - left, 0.07, 0.06], [middle, bed.height - 0.02, z - out * 0.03]),
      PALETTE.shell,
    );
  }
  const [deep, center] = [bed.to - bed.from, (bed.from + bed.to) / 2];
  parts.add(
    'room',
    beam([0.05, bed.height - 0.03, deep], [right, bed.height / 2, center]),
    shade(cloth, 0.75),
  );
  // The end that everybody sees through the wheel is boarded, with the rim running around it.
  for (const [i, tone] of [0.62, 0.95].entries()) {
    const high = (bed.height - 0.07) / 2;
    parts.add(
      'room',
      beam([0.05 - i * 0.012, high - 0.012, deep - 0.05], [left, 0.02 + (i + 0.5) * high, center]),
      shade(PALETTE.wood, tone),
    );
  }
  parts.add('room', beam([0.07, 0.07, deep], [left, bed.height - 0.02, center]), PALETTE.shell);
  parts.add('room', slab([left, right], [bed.from, bed.to], bed.height - 0.01), EARTH);
}

/** The upper face of something flat. Nobody sees the rest of it. */
const slab = (
  x: readonly [number, number],
  z: readonly [number, number],
  y: number,
): BufferGeometry =>
  gridSurface(
    z.map((at) => x.map((along) => new Vector3(along, y, at))),
    { flip: true },
  );

/** The same face, seen from below. */
function turnedDown(face: BufferGeometry): BufferGeometry {
  face.index!.array.reverse();
  face.computeVertexNormals();
  return face;
}

function addFloor(parts: PartBin, hull: Hull): void {
  const [left, right] = [hull.end + 0.04, hull.crateBack];
  // The body narrows toward the crate, and the floor with it.
  parts.add('room', slab([left, hull.start], [-1.77, 1.93], 0.055), shade(EARTH, 1.3));
  parts.add('room', slab([hull.start, right], [-0.97, 1.13], 0.055), shade(EARTH, 1.3));
  // Four long boards run the way the harvest cart rolls.
  const wide = (WALK.to - WALK.from) / 4;
  for (let i = 0; i < 4; i += 1) {
    const z = WALK.from + i * wide;
    parts.add(
      'room',
      slab([left, right], [z + 0.009, z + wide - 0.009], WALK.height),
      shade(PALETTE.wood, [0.92, 1.04, 0.98, 0.86][i]!),
    );
  }
}

function addCrops(parts: PartBin, hull: Hull, planting: Planting): void {
  const { random } = planting;
  const lowStart = Math.floor(random() * 2);
  addTrough(parts, hull, BED.back, 0);
  growHedge(
    parts,
    planting,
    {
      from: hull.start - 0.06,
      to: hull.end + 0.2,
      bed: BED.back.height,
      wires: WIRES,
      bays: hull.bays,
    },
    (z) => hull.roofAt(z),
  );
  // The first bay is where the harvest is packed, so nothing grows there.
  addTrough(parts, hull, BED.front, 1);
  const [inner, outer] = [BED.front.from + 0.05, BED.front.to - 0.05];
  for (let bay = 1; bay < hull.bays; bay += 1) {
    const middle = hull.bayMiddle(bay);
    const half = BAY_METERS / 2 - 0.03;
    const isLast = bay === hull.bays - 1;
    growBlock(planting, LOW_CROPS[(bay - 1 + lowStart) % LOW_CROPS.length]!, {
      from: middle - half + (isLast ? 0.12 : 0),
      to: middle + half - (bay === 1 ? 0.04 : 0),
      inner,
      outer,
      height: BED.front.height,
    });
  }
  growClover(planting, {
    from: hull.end + 0.14,
    to: hull.start - BAY_METERS - 0.07,
    height: BED.front.height,
    outer: BED.front.to,
  });
  for (const { y, z } of WIRES)
    parts.add(
      'room',
      rod(new Vector3(hull.start, y, z), new Vector3(hull.end + 0.04, y, z), 0.006, 6),
      PALETTE.steel,
    );
}

/** The packing table: a harvest crate, a watering can, and the tools on their rail. */
function addTable(parts: PartBin, hull: Hull, planting: Planting): void {
  const x = hull.bayMiddle(0);
  const top = 0.82;
  const z = 1.3;
  const width = BAY_METERS - 0.12;
  parts.add('room', softBox([width, 0.05, 0.86], [x, top - 0.025, z], 0.012), PALETTE.wood);
  // It stands on two boards on edge, so that a bucket fits below.
  for (const side of [-1, 1])
    parts.add(
      'room',
      beam([0.04, top - 0.05, 0.74], [x + side * (width / 2 - 0.05), (top - 0.05) / 2, z]),
      shade(PALETTE.wood, 0.8),
    );
  // The crate has open slats, so that one sees that it is full.
  const crate = { x: x - 0.12, width: 0.56, depth: 0.4, height: 0.2, z: z + 0.14 };
  for (const side of [-1, 1])
    for (const y of [0.055, 0.155]) {
      parts.add(
        'room',
        beam([crate.width, 0.07, 0.014], [crate.x, top + y, crate.z + (side * crate.depth) / 2]),
        PALETTE.wood,
      );
      parts.add(
        'room',
        beam([0.014, 0.07, crate.depth], [crate.x + (side * crate.width) / 2, top + y, crate.z]),
        shade(PALETTE.wood, 0.92),
      );
    }
  parts.add(
    'room',
    beam([crate.width, 0.015, crate.depth], [crate.x, top + 0.09, crate.z]),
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
      14,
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
      7,
    ),
    PALETTE.wool,
  );
  const handle = Array.from({ length: 9 }, (_, i) => {
    const angle = -0.75 + (i / 8) * 3.1;
    return new Vector3(x, y + 0.15 + Math.sin(angle) * 0.1, z - 0.045 - Math.cos(angle) * 0.085);
  });
  parts.add('room', rope(handle, 0.009, 5), PALETTE.wool);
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
        6,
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
      rod(new Vector3(x, y + 0.045, at.z), new Vector3(x, y + 0.045, z + 0.02), 0.005, 4),
      PALETTE.steel,
    );
    parts.add(
      'room',
      rope(
        [0, 0.01, 0.05, handle - 0.03, handle].map((d) => new Vector3(x, y + 0.03 - d, z)),
        (u) => (u < 0.05 ? 0.011 : 0.015),
        6,
      ),
      color,
    );
    const neck = y + 0.03 - handle;
    parts.add(
      'room',
      rod(new Vector3(x, neck, z), new Vector3(x, neck - 0.06, z), 0.006, 5),
      PALETTE.steel,
    );
    // One closed blade: a flat oval section, dished, that narrows to its shoulder and its tip.
    const around = 8;
    const rows = Array.from({ length: 7 }, (_, r) => {
      const u = (1 - Math.cos((r / 6) * Math.PI)) / 2;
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

/** One lamp for every two bays, all hooked to one cable from the hoop to the crate. */
function addLights(parts: PartBin, hull: Hull): void {
  const { y, z } = LAMP_LINE;
  const cable = y + 0.12;
  parts.add(
    'room',
    rod(new Vector3(hull.crateBack - 0.05, cable, z), new Vector3(hull.end, cable, z), 0.006, 6),
    PALETTE.steel,
  );
  const count = Math.ceil(hull.bays / 2);
  const pitch = (hull.start - hull.end) / count;
  const half = pitch / 2 - 0.09;
  for (let i = 0; i < count; i += 1) {
    const x = hull.start - (i + 0.5) * pitch;
    parts.add('room', beam([half * 2, 0.05, 0.22], [x, y, z]), PALETTE.shell);
    parts.add(
      'glow',
      turnedDown(slab([x - half + 0.035, x + half - 0.035], [z - 0.085, z + 0.085], y - 0.031)),
      PALETTE.linen,
    );
    for (const side of [-1, 1])
      parts.add(
        'room',
        beam([0.012, 0.094, 0.012], [x + side * half * 0.8, y + 0.072, z]),
        PALETTE.steel,
      );
  }
}

export function addBeds(
  parts: PartBin,
  hull: Hull,
  options: { random: () => number; growth: number },
): void {
  const planting: Planting = { ...options, foliage: new Foliage() };
  stage('floor', () => addFloor(parts, hull));
  stage('beds', () => addCrops(parts, hull, planting));
  stage('table', () => addTable(parts, hull, planting));
  stage('lights', () => addLights(parts, hull));
  planting.foliage.addTo(parts, 'plants');
}
