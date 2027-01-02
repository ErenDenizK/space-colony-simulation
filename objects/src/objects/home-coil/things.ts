import { type BufferGeometry, Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  orientOutward,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';

/** Things on tables, sills, and shelves. The same hands as in the first house made most of them. */
const from = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A stuffed cushion: round corners, a dent where somebody leaned, and a piped seam. */
export function addCushion(
  parts: PartBin,
  size: [number, number, number],
  center: [number, number, number],
  color: Color,
  rotation: [number, number, number] = [0, 0, 0],
  isClose = false,
): void {
  const [width, height, depth] = size;
  const corner = Math.min(width, depth) * 0.24;
  const outline = roundedRectangle(width, depth, corner, isClose ? 5 : 3, isClose ? 3 : 2);
  const rings = isClose ? 5 : 3;
  const at = (ring: number, index: number, face: 1 | -1): Vector3 => {
    const v = ring / rings;
    const reach = Math.sin((v * Math.PI) / 2);
    const p = outline[index % outline.length]!;
    // The stuffing never fills the corners, so the sides draw in between them.
    const along = Math.abs((p.x / width) * 2) ** 3 * Math.abs((p.y / depth) * 2) ** 3;
    const drawn = 1 - 0.05 * (1 - along) * v;
    const [x, z] = [p.x * reach * drawn, p.y * reach * drawn];
    const full = Math.cos((v * Math.PI) / 2) ** 0.72;
    const crease = 0.05 * v * v * (1 - v) * 4 * Math.sin(index * 1.9);
    const dent =
      face === 1 ? 0.34 * Math.exp(-(((x / width) * 4) ** 2 + ((z / depth) * 3.4) ** 2)) : 0;
    return from(x, (face * height * (full * (1 - dent) + crease * full)) / 2, z);
  };
  const row = (ring: number, face: 1 | -1): Vector3[] =>
    outline.map((_, index) => at(ring, index, face));
  const rows = [
    ...Array.from({ length: rings + 1 }, (_, ring) => row(ring, 1)),
    ...Array.from({ length: rings }, (_, ring) => row(rings - 1 - ring, -1)),
  ];
  parts.add(
    'room',
    place(orientOutward(gridSurface(rows, { closed: true })), center, rotation),
    color,
  );
  parts.add(
    'room',
    place(rope(row(rings, 1), 0.0065, isClose ? 5 : 4, true), center, rotation),
    shade(color, 0.86),
  );
}

/** A mattress or a thick blanket: a slab with full, round ends. */
export function addMattress(
  parts: PartBin,
  size: [number, number, number],
  center: [number, number, number],
  color: Color,
): void {
  parts.add('room', softBox(size, center, Math.min(...size) * 0.46, [0, 0, 0], 2), color);
}

/** Cloth that hangs over an edge, with folds that open toward the hem. */
export function drape(
  top: [Vector3, Vector3],
  over: Vector3,
  drop: number,
  folds: number,
  depth: number,
): ReturnType<typeof gridSurface> {
  const columns = 26;
  const rows: Vector3[][] = [];
  const along = top[1].clone().sub(top[0]);
  const out = over.clone().normalize();
  for (let r = 0; r <= 6; r += 1) {
    const v = r / 6;
    rows.push(
      Array.from({ length: columns + 1 }, (_, c) => {
        const u = c / columns;
        const wave = Math.sin(u * folds * Math.PI * 2 + Math.sin(u * 7) * 0.8);
        return top[0]
          .clone()
          .addScaledVector(along, u)
          .addScaledVector(out, wave * depth * (0.35 + 0.65 * v))
          .add(from(0, -drop * v - 0.012 * wave * v, 0));
      }),
    );
  }
  return gridSurface(rows);
}

export const book = (
  parts: PartBin,
  at: [number, number, number],
  size: [number, number, number],
  color: Color,
  turn = 0,
): void => {
  parts.add('room', softBox(size, at, 0.004, [0, turn, 0]), color);
};

export function mug(parts: PartBin, x: number, y: number, z: number, color: Color): void {
  parts.add(
    'room',
    turned(
      [
        [0.03, 0],
        [0.036, 0.006],
        [0.038, 0.085],
        [0.033, 0.085],
        [0.031, 0.02],
      ],
      [x, y, z],
      14,
    ),
    color,
  );
  const handle = Array.from({ length: 7 }, (_, i) => {
    const angle = -Math.PI / 2 + (i / 6) * Math.PI;
    return from(x + 0.036 + Math.cos(angle) * 0.026, y + 0.045 + Math.sin(angle) * 0.026, z);
  });
  parts.add('room', rope(handle, 0.005, 5), color);
}

export function jar(
  parts: PartBin,
  x: number,
  y: number,
  z: number,
  height: number,
  color: Color,
): void {
  parts.add(
    'room',
    turned(
      [
        [0.04, 0],
        [0.047, 0.01],
        [0.047, height * 0.75],
        [0.034, height * 0.88],
      ],
      [x, y, z],
      12,
    ),
    color,
  );
  parts.add(
    'room',
    turned(
      [
        [0.037, height * 0.88],
        [0.037, height],
      ],
      [x, y, z],
      12,
    ),
    PALETTE.woodDark,
  );
}

/** Leaves are curved strips with a folded middle. They throw the shadows on the ground outside. */
export function plant(
  parts: PartBin,
  at: Vector3,
  options: {
    leaves: number;
    height: number;
    reach: number;
    width: number;
    droop: number;
    seed: number;
  },
): void {
  const { leaves, height, reach, width, droop, seed } = options;
  for (let leaf = 0; leaf < leaves; leaf += 1) {
    const share = leaf / leaves;
    const angle = leaf * 2.4 + seed;
    const rise = height * (0.45 + 0.6 * ((share * 7.3 + seed) % 1));
    const outward = from(Math.cos(angle), 0, Math.sin(angle) * 0.75);
    const across = from(-Math.sin(angle), 0, Math.cos(angle));
    const length = reach * (0.65 + 0.5 * ((share * 4.1 + seed * 2) % 1));
    const stem: Vector3[] = [];
    const rows: Vector3[][] = [];
    const curve = (u: number): Vector3 =>
      at
        .clone()
        .addScaledVector(outward, length * (0.12 * u + 0.88 * u * u))
        .add(from(0, rise * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) - droop * u ** 3, 0));
    const joints = width > 0.03 ? 7 : 4;
    for (let i = 0; i <= joints; i += 1) stem.push(curve((i / joints) * 0.5));
    const lengthwise = width > 0.03 ? 11 : 6;
    const lanes = width > 0.03 ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1];
    for (let i = 0; i <= lengthwise; i += 1) {
      const v = i / lengthwise;
      // Broad below the middle, drawn out to a point.
      const half = width * 3 * v ** 0.65 * (1 - v) + 0.0008;
      const middle = curve(0.46 + 0.54 * v);
      const ahead = curve(0.47 + 0.54 * v).sub(curve(0.45 + 0.54 * v));
      const up = across.clone().cross(ahead).normalize();
      if (up.y < 0) up.negate();
      // Both halves rise from the midrib and roll down again at the edge.
      rows.push(
        lanes.map((lane) => {
          const a = Math.abs(lane);
          const wave = 0.07 * a * a * Math.sin(v * 9 + leaf + (lane > 0 ? 1.4 : 0));
          return middle
            .clone()
            .addScaledVector(across, half * lane * 0.96)
            .addScaledVector(up, half * (0.62 * a - 0.5 * a ** 3 + wave));
        }),
      );
    }
    const color = blend(PALETTE.leafDark, PALETTE.leaf, (share * 5.7) % 1);
    parts.add(
      'room',
      rope(stem, (u) => 0.0068 - 0.003 * u, width > 0.03 ? 5 : 3),
      PALETTE.leafDark,
    );
    parts.add('room', gridSurface(rows), (_position, _normal, index) =>
      // The midrib is paler than the leaf.
      shade(color, index % lanes.length === (lanes.length - 1) / 2 ? 1.28 : 1),
    );
  }
}

export function pot(
  parts: PartBin,
  at: Vector3,
  radius: number,
  height: number,
  color: Color,
): void {
  parts.add(
    'room',
    turned(
      [
        [radius * 0.68, 0],
        [radius * 0.92, height * 0.8],
        [radius * 1.05, height * 0.8],
        [radius * 1.05, height],
        [radius * 0.9, height],
        [radius * 0.86, height * 0.86],
      ],
      at.toArray(),
      18,
    ),
    color,
  );
}

/**
 * A vessel wound from one roll of clay, the way the house was. `outline` gives its radius from the
 * foot, 0, to the rim, 1.
 */
export function coiledPot(
  parts: PartBin,
  at: Vector3,
  size: { height: number; coils: number; sides?: number },
  outline: (v: number) => number,
  color: Color,
): void {
  const { height, coils, sides = 20 } = size;
  const pitch = height / coils;
  const points: [number, number][] = [];
  for (let i = 0; i < coils; i += 1) {
    const radius = outline((i + 0.5) / coils);
    const groove = pitch * 0.2;
    if (i === 0) points.push([radius - groove, 0]);
    points.push([radius, (i + 0.3) * pitch], [radius, (i + 0.72) * pitch]);
    points.push([
      Math.min(radius, outline(Math.min(1, (i + 1.5) / coils))) - groove,
      (i + 1) * pitch,
    ]);
  }
  // Over the rim and a little way in, so that the vessel is hollow.
  const rim = points.at(-1)![0];
  points.push([rim - pitch * 0.35, height * 0.985], [rim - pitch * 0.5, height * 0.8]);
  parts.add('room', turned(points, at.toArray(), sides), (p) =>
    shade(color, 1 - 0.1 * Math.abs(Math.sin(((p.y - at.y) / pitch) * Math.PI + 1.57))),
  );
}

/** Two crossed frames and a piece of canvas between them: it folds flat with one hand. */
export function addStool(parts: PartBin, at: Vector3, turn: number, group = 'room'): void {
  // The canvas sags to the height of a seat.
  const [width, depth, height] = [0.36, 0.32, 0.52];
  const rotation: [number, number, number] = [0, turn, 0];
  const add = (geometry: BufferGeometry, color: Color): unknown =>
    parts.add(group, place(geometry, at, rotation), color);
  for (const dz of [-depth / 2, depth / 2])
    for (const side of [-1, 1])
      add(
        rod(
          from((-side * width) / 2, 0.01, dz + side * 0.012),
          from((side * width) / 2, height, dz + side * 0.012),
          0.013,
          8,
        ),
        PALETTE.woodDark,
      );
  for (const side of [-1, 1]) {
    const x = (side * width) / 2;
    add(rod(from(x, height, -0.19), from(x, height, 0.19), 0.016, 10), PALETTE.woodDark);
    add(rod(from(x, 0.03, -0.17), from(x, 0.03, 0.17), 0.011, 8), PALETTE.woodDark);
  }
  // The seat wraps both bars and sags between them.
  const seat = Array.from({ length: 13 }, (_, i) => {
    const u = i / 12;
    const sag = 0.075 * (1 - (2 * u - 1) ** 2);
    const x = (u - 0.5) * (width + 0.036);
    const y = height + 0.017 - sag - (i === 0 || i === 12 ? 0.02 : 0);
    return [-0.15, -0.05, 0.05, 0.15].map((z) => from(x, y - 0.012 * (1 - (z / 0.15) ** 2), z));
  });
  add(gridSurface(seat, { flip: true }), PALETTE.shell);
}

/** Stiff leaves like blades, with pale edges, that stand up from one root. */
export function uprightPlant(parts: PartBin, at: Vector3, seed: number, tall = 1): void {
  for (let leaf = 0; leaf < 9; leaf += 1) {
    const angle = leaf * 2.4 + seed;
    const height = (0.34 + 0.27 * ((leaf * 0.37 + seed) % 1)) * tall;
    const [lean, half] = [0.05 + 0.07 * (leaf / 9), 0.024 + 0.006 * (leaf % 2)];
    const out = from(Math.cos(angle), 0, Math.sin(angle));
    const across = from(-Math.sin(angle + 0.5), 0, Math.cos(angle + 0.5));
    const rows = Array.from({ length: 10 }, (_, i) => {
      const v = i / 9;
      const wide = half * (0.72 + 0.6 * Math.sin(v * 2.2)) * (1 - v ** 5) + 0.0005;
      const middle = at
        .clone()
        .addScaledVector(out, 0.012 + 0.03 * (leaf / 9) + lean * v * v)
        .add(from(0, height * v, 0));
      return [-1, -0.8, 0, 0.8, 1].map((lane) =>
        middle
          .clone()
          .addScaledVector(across, wide * lane)
          .addScaledVector(out, wide * 0.4 * Math.abs(lane)),
      );
    });
    const color = blend(PALETTE.leafDark, PALETTE.leaf, 0.25 + 0.3 * (leaf % 3));
    parts.add('room', gridSurface(rows), (_position, _normal, index) => {
      const lane = index % 5;
      if (lane === 0 || lane === 4) return blend(color, PALETTE.linen, 0.45);
      // Bands of paler green, as this plant has.
      return shade(color, 1 + 0.14 * Math.sin(Math.floor(index / 5) * 2.6 + leaf));
    });
  }
}

/** One soft boot, its toe to the right. */
export function addBoot(
  parts: PartBin,
  at: Vector3,
  size: number,
  color: Color,
  group = 'hall',
): void {
  const { x, y, z } = at;
  parts.add(
    group,
    softBox(
      [0.27 * size, 0.1 * size, 0.1 * size],
      [x + 0.05 * size, y + 0.05 * size, z],
      0.04 * size,
      [0, 0, 0],
      2,
    ),
    color,
  );
  parts.add(
    group,
    softBox(
      [0.13 * size, 0.3 * size, 0.11 * size],
      [x - 0.02 * size, y + 0.16 * size, z],
      0.045 * size,
      [0, 0, 0],
      2,
    ),
    color,
  );
}
