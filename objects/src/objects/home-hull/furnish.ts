import type { BufferGeometry, Color } from 'three';
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  loftLoops,
  orientOutward,
  type Paint,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';

export type Triple = [number, number, number];
export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Split bamboo, pale where it is new. */
/** Old culms turn gray-brown in acid mist, not red. */
const CORD_TONE = blend(PALETTE.woodDark, PALETTE.webbing, 0.5);
export const BAMBOO = blend(PALETTE.wood, PALETTE.lining, 0.3);
export const BAMBOO_OLD = blend(PALETTE.wood, CORD_TONE, 0.42);
export const CORD = blend(PALETTE.woodDark, PALETTE.fitting, 0.35);

/** Puts parts into one group of a bin, so that furniture does not repeat the name of its room. */
export class Corner {
  constructor(
    readonly parts: PartBin,
    readonly group: string,
  ) {}

  add(geometry: BufferGeometry, paint: Paint): this {
    this.parts.add(this.group, geometry, paint);
    return this;
  }
}

/** A culm with its nodes. The path should have a point about every tenth of a meter. */
export function culm(
  path: Vector3[],
  radius: number,
  options: { sides?: number; taper?: number; every?: number; phase?: number } = {},
): BufferGeometry {
  const { sides = 7, taper = 1, every = 5, phase = 0 } = options;
  const last = path.length - 1;
  return rope(
    path,
    (t) => {
      const i = Math.round(t * last);
      return radius * (1 + (taper - 1) * t) * ((i + phase) % every === 0 ? 1.13 : 1);
    },
    sides,
  );
}

export function straight(from: Vector3, to: Vector3, steps: number): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => from.clone().lerp(to, i / steps));
}

/** Cord wound around a joint: the only fastener that needs nothing but a garden bed. */
export function lashing(
  center: Vector3,
  axis: Vector3,
  radius: number,
  width = 0.07,
  sides = 12,
): BufferGeometry {
  const turns = Math.max(2, Math.round(width / 0.032));
  const along = axis.clone().normalize();
  const side = Math.abs(along.y) > 0.9 ? v3(1, 0, 0) : v3(0, 1, 0);
  const across = side.addScaledVector(along, -side.dot(along)).normalize();
  const other = along.clone().cross(across);
  const loops: Vector3[][] = [];
  const ring = (r: number, offset: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(along, offset)
        .addScaledVector(across, Math.cos(angle) * r)
        .addScaledVector(other, Math.sin(angle) * r);
    });
  for (let i = 0; i < turns; i += 1) {
    const from = (i / turns - 0.5) * width;
    loops.push(ring(radius * 0.96, from), ring(radius + 0.011, from + width / turns / 2));
  }
  loops.push(ring(radius * 0.96, width / 2));
  return orientOutward(gridSurface(loops, { closed: true }));
}

export function cushion(
  corner: Corner,
  size: Triple,
  center: Triple,
  color: Color,
  rotation: Triple = [0, 0, 0],
  isClose = false,
): void {
  const [width, height, depth] = size;
  const outline = roundedRectangle(
    width,
    depth,
    Math.min(width, depth) * 0.26,
    isClose ? 5 : 3,
    isClose ? 3 : 2,
  );
  const rings = isClose ? 5 : 3;
  const row = (ring: number, face: 1 | -1): Vector3[] =>
    outline.map((p, index) => {
      const share = ring / rings;
      const reach = Math.sin((share * Math.PI) / 2);
      const [x, z] = [p.x * reach, p.y * reach];
      const full = Math.cos((share * Math.PI) / 2) ** 0.72;
      const crease = 0.2 * share * share * (1 - share) * Math.sin(index * 1.9);
      const dent =
        face === 1 ? 0.3 * Math.exp(-(((x / width) * 4) ** 2 + ((z / depth) * 3.4) ** 2)) : 0;
      return v3(x, (face * height * full * (1 - dent + crease)) / 2, z);
    });
  const rows = [
    ...Array.from({ length: rings + 1 }, (_, ring) => row(ring, 1)),
    ...Array.from({ length: rings }, (_, ring) => row(rings - 1 - ring, -1)),
  ];
  corner.add(place(orientOutward(gridSurface(rows, { closed: true })), center, rotation), color);
  corner.add(place(rope(row(rings, 1), 0.007, 4, true), center, rotation), shade(color, 0.82));
}

/** A slab with full, round ends: a mattress, a futon, a folded blanket. */
export function slab(corner: Corner, size: Triple, center: Triple, color: Paint, turn = 0): void {
  corner.add(softBox(size, center, Math.min(...size) * 0.46, [0, turn, 0], 2), color);
}

/** Cloth that hangs from an edge, with folds that open toward the hem. */
export function drape(
  from: Vector3,
  to: Vector3,
  out: Vector3,
  drop: number,
  folds: number,
  depth: number,
): BufferGeometry {
  const columns = Math.max(8, Math.round(folds * 7));
  const along = to.clone().sub(from);
  return gridSurface(
    Array.from({ length: 7 }, (_, r) => {
      const down = r / 6;
      return Array.from({ length: columns + 1 }, (_, c) => {
        const u = c / columns;
        const wave = Math.sin(u * folds * Math.PI * 2 + Math.sin(u * 7) * 0.8);
        return from
          .clone()
          .addScaledVector(along, u)
          .addScaledVector(out, wave * depth * (0.35 + 0.65 * down))
          .add(v3(0, -drop * down, 0));
      });
    }),
  );
}

/** A vessel turned around its upright axis, with a wall. The outline runs up the outside. */
export function vessel(
  corner: Corner,
  at: Vector3,
  outline: readonly (readonly [number, number])[],
  color: Paint,
  sides = 18,
): void {
  const rim = outline[outline.length - 1]!;
  const inner = outline
    .slice(1, -1)
    .reverse()
    .map(([r, y]) => [r * 0.86, y + 0.008] as const);
  corner.add(turned([...outline, [rim[0] * 0.9, rim[1]], ...inner], at.toArray(), sides), color);
}

export function mug(corner: Corner, at: Vector3, color: Color): void {
  vessel(
    corner,
    at,
    [
      [0.029, 0],
      [0.037, 0.008],
      [0.039, 0.085],
    ],
    color,
    14,
  );
  corner.add(
    rope(
      Array.from({ length: 7 }, (_, i) => {
        const angle = -Math.PI / 2 + (i / 6) * Math.PI;
        return at
          .clone()
          .add(v3(0.037 + Math.cos(angle) * 0.026, 0.045 + Math.sin(angle) * 0.026, 0));
      }),
      0.005,
      5,
    ),
    color,
  );
}

export function jar(corner: Corner, at: Vector3, height: number, color: Color, lid: Color): void {
  corner.add(
    turned(
      [
        [0.04, 0],
        [0.047, 0.01],
        [0.047, height * 0.75],
        [0.036, height * 0.88],
      ],
      at.toArray(),
      14,
    ),
    color,
  );
  corner.add(
    turned(
      [
        [0.039, height * 0.88],
        [0.039, height],
      ],
      at.toArray(),
      14,
    ),
    lid,
  );
}

export function bowl(corner: Corner, at: Vector3, radius: number, color: Color): void {
  vessel(
    corner,
    at,
    [
      [radius * 0.4, 0],
      [radius * 0.72, radius * 0.16],
      [radius * 0.94, radius * 0.38],
      [radius, radius * 0.56],
    ],
    color,
    22,
  );
}

export function fruit(corner: Corner, at: Vector3, radius: number, color: Color): void {
  const rows = Array.from({ length: 8 }, (_, ring) => {
    const tilt = -Math.PI / 2 + (ring / 7) * Math.PI;
    const wide = Math.max(0.0004, Math.cos(tilt) * radius);
    const dimple = 0.2 * radius * Math.exp(-(((Math.PI / 2 - tilt) / 0.35) ** 2));
    return Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      return at
        .clone()
        .add(
          v3(
            Math.cos(angle) * wide,
            Math.sin(tilt) * radius * 0.94 - dimple,
            Math.sin(angle) * wide,
          ),
        );
    });
  });
  corner.add(orientOutward(gridSurface(rows, { closed: true })), color);
}

export interface PlantShape {
  leaves: number;
  height: number;
  reach: number;
  width: number;
  droop: number;
  seed: number;
}

/** Leaves on stems. Each leaf is a curved strip with a folded middle. */
export function plant(corner: Corner, at: Vector3, shape: PlantShape): void {
  const { leaves, height, reach, width, droop, seed } = shape;
  const isBroad = width > 0.03;
  for (let leaf = 0; leaf < leaves; leaf += 1) {
    const share = leaf / leaves;
    const angle = leaf * 2.4 + seed;
    const rise = height * (0.45 + 0.6 * ((share * 7.3 + seed) % 1));
    const outward = v3(Math.cos(angle), 0, Math.sin(angle) * 0.75);
    const across = v3(-Math.sin(angle), 0, Math.cos(angle));
    const length = reach * (0.65 + 0.5 * ((share * 4.1 + seed * 2) % 1));
    const curve = (u: number): Vector3 =>
      at
        .clone()
        .addScaledVector(outward, length * (0.12 * u + 0.88 * u * u))
        .add(v3(0, rise * Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5) - droop * u ** 3, 0));
    const joints = isBroad ? 6 : 3;
    corner.add(
      rope(
        Array.from({ length: joints + 1 }, (_, i) => curve((i / joints) * 0.5)),
        (u) => 0.0068 - 0.003 * u,
        isBroad ? 5 : 3,
      ),
      PALETTE.leafDark,
    );
    const steps = isBroad ? 9 : 5;
    const lanes = isBroad ? [-1, -0.55, 0, 0.55, 1] : [-1, 0, 1];
    const rows = Array.from({ length: steps + 1 }, (_, i) => {
      const u = i / steps;
      const half = width * 3 * u ** 0.65 * (1 - u) + 0.0008;
      const middle = curve(0.46 + 0.54 * u);
      const ahead = curve(0.47 + 0.54 * u).sub(curve(0.45 + 0.54 * u));
      const up = across.clone().cross(ahead).normalize();
      if (up.y < 0) up.negate();
      return lanes.map((lane) => {
        const a = Math.abs(lane);
        return middle
          .clone()
          .addScaledVector(across, half * lane * 0.96)
          .addScaledVector(up, half * (0.62 * a - 0.5 * a ** 3));
      });
    });
    const color = blend(PALETTE.leafDark, PALETTE.leaf, (share * 5.7) % 1);
    corner.add(gridSurface(rows), (_p, _n, index) =>
      shade(color, index % lanes.length === (lanes.length - 1) / 2 ? 1.28 : 1),
    );
  }
}

/** A plant whose stems hang over the rim of what it grows in. */
export function trailing(
  corner: Corner,
  at: Vector3,
  stems: number,
  drop: number,
  seed: number,
): void {
  for (let i = 0; i < stems; i += 1) {
    const angle = i * 2.4 + seed;
    const out = v3(Math.cos(angle), 0, Math.sin(angle));
    const length = drop * (0.55 + 0.45 * ((i * 0.37 + seed) % 1));
    const curve = (u: number): Vector3 =>
      at
        .clone()
        .addScaledVector(out, 0.17 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5))
        .add(v3(0, 0.05 * Math.sin(Math.min(1, u * 3) * Math.PI) - length * u * u, 0));
    corner.add(
      rope(
        Array.from({ length: 7 }, (_, k) => curve(k / 6)),
        0.0035,
        3,
      ),
      PALETTE.leafDark,
    );
    for (let k = 1; k <= 7; k += 1) {
      const p = curve(k / 7);
      const turn = k * 2.2 + i;
      const side = v3(Math.cos(turn), 0.15, Math.sin(turn)).normalize();
      const wide = side
        .clone()
        .cross(v3(0, 1, 0))
        .normalize();
      const size = 0.032 + 0.012 * ((k * 0.61 + i * 0.3) % 1);
      const rows = [0, 0.45, 1].map((u) =>
        [-1, 0, 1].map((lane) =>
          p
            .clone()
            .addScaledVector(side, size * 1.7 * u)
            .addScaledVector(wide, size * 0.8 * lane * Math.sin(Math.PI * (0.12 + 0.86 * u)))
            .add(v3(0, -0.3 * size * u * u + 0.2 * size * Math.abs(lane), 0)),
        ),
      );
      corner.add(
        gridSurface(rows),
        blend(PALETTE.leafDark, PALETTE.leaf, (k * 0.31 + i * 0.2) % 1),
      );
    }
  }
}

/** A bean on its string: a stem that winds up, and a leaf at every half turn. */
export function climber(corner: Corner, from: Vector3, to: Vector3, seed: number): void {
  const long = from.distanceTo(to);
  const turn = (u: number): number => seed + u * long * 7.5;
  const stem = (u: number): Vector3 =>
    from
      .clone()
      .lerp(to, u)
      .add(v3(Math.cos(turn(u)) * 0.014, 0, Math.sin(turn(u)) * 0.014));
  const steps = Math.round(long / 0.06);
  corner.add(
    rope(
      Array.from({ length: steps + 1 }, (_, i) => stem(i / steps)),
      0.0055,
      4,
    ),
    PALETTE.leafDark,
  );
  const leaves = Math.round(long / 0.085);
  for (let i = 1; i <= leaves; i += 1) {
    const u = i / leaves;
    const angle = i * 2.4 + seed;
    const out = v3(Math.cos(angle), 0, Math.sin(angle) * 0.8).normalize();
    const side = v3(-out.z, 0, out.x);
    const size = 0.115 * (1 - 0.6 * u ** 3) * (0.8 + 0.35 * ((i * 0.61 + seed) % 1));
    const base = stem(u).addScaledVector(out, 0.035);
    const rows = [0, 0.3, 0.65, 1].map((w, k) =>
      [-1, 0, 1].map((lane) =>
        base
          .clone()
          .addScaledVector(out, size * w)
          .addScaledVector(side, size * [0.1, 0.52, 0.38, 0.02][k]! * lane)
          .add(v3(0, size * (0.12 * Math.abs(lane) - 0.55 * w * w + 0.1), 0)),
      ),
    );
    corner.add(
      gridSurface(rows),
      blend(PALETTE.leafDark, PALETTE.leaf, 0.25 + 0.75 * ((i * 0.37 + seed) % 1)),
    );
  }
}

export function pot(
  corner: Corner,
  at: Vector3,
  radius: number,
  height: number,
  color: Color,
): void {
  corner.add(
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
      20,
    ),
    color,
  );
}

/** Woven work around an upright axis: rows of thick thread that go over and under the stakes. */
export function basket(
  corner: Corner,
  at: Vector3,
  outline: (share: number) => number,
  height: number,
  options: { color?: Color; sides?: number; rows?: number; hasLid?: boolean } = {},
): void {
  const { color = PALETTE.accent, sides = 20, hasLid = false } = options;
  const rows = options.rows ?? Math.max(5, Math.round(height / 0.035));
  const loops: Vector3[][] = [];
  const ring = (radius: number, y: number, row: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const r = radius + ((i + row) % 2 ? 0.006 : -0.002);
      return at.clone().add(v3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    });
  for (let row = 0; row < rows; row += 1) {
    const y = (row / rows) * height;
    loops.push(ring(outline(row / rows) - 0.008, y, 1));
    loops.push(ring(outline((row + 0.5) / rows), y + height / rows / 2, row % 2));
  }
  const top = outline(1);
  loops.push(ring(top, height, 0));
  if (!hasLid) loops.push(ring(top - 0.02, height, 0), ring(top - 0.03, height * 0.6, 0));
  corner.add(gridSurface(loops, { closed: true, flip: true }), (_p, _n, index) =>
    shade(color, 0.86 + 0.2 * ((Math.floor(index / sides) + (index % sides)) % 2)),
  );
  corner.add(
    rope(
      Array.from({ length: sides }, (_, i) => {
        const angle = (i / sides) * Math.PI * 2;
        return at.clone().add(v3(Math.cos(angle) * top, height, Math.sin(angle) * top));
      }),
      0.013,
      6,
      true,
    ),
    shade(color, 0.72),
  );
  corner.add(
    button(
      at.clone().setY(at.y + (hasLid ? height : height * 0.6)),
      v3(0, 1, 0),
      top - 0.005,
      0.012,
      sides,
    ),
    shade(color, hasLid ? 1.05 : 0.5),
  );
}

export function book(
  corner: Corner,
  at: Triple,
  size: Triple,
  color: Color,
  turn: Triple = [0, 0, 0],
): void {
  corner.add(softBox(size, at, 0.004, turn), color);
}

/** An open book, face up: pages that dive into the spine. */
export function openBook(corner: Corner, at: Vector3, turn: number, cover: Color): void {
  const rows = [-0.09, 0.09].map((z) =>
    Array.from({ length: 13 }, (_, i) => {
      const u = i / 6 - 1;
      const lift = 0.018 * (1 - (1 - Math.min(1, Math.abs(u) * 3)) ** 2) - 0.006 * Math.abs(u);
      return v3(u * 0.13, 0.008 + lift, z);
    }),
  );
  corner.add(place(gridSurface(rows, { flip: true }), at, [0, turn, 0]), (_p, _n, index) =>
    shade(PALETTE.linen, index % 13 === 6 ? 0.6 : 1),
  );
  corner.add(place(softBox([0.275, 0.008, 0.192], [0, 0.004, 0], 0.003), at, [0, turn, 0]), cover);
}

/** A round seat on splayed legs, 0.45 m high. */
export function stool(corner: Corner, at: Vector3, seat: Color, legs: Color, turn = 0): void {
  corner.add(
    turned(
      [
        [0.15, 0.405],
        [0.172, 0.416],
        [0.172, 0.438],
        [0.155, 0.45],
      ],
      at.toArray(),
      24,
    ),
    seat,
  );
  for (let k = 0; k < 3; k += 1) {
    const angle = turn + (k * Math.PI * 2) / 3;
    const out = v3(Math.cos(angle), 0, Math.sin(angle));
    corner.add(
      rod(
        at
          .clone()
          .addScaledVector(out, 0.1)
          .add(v3(0, 0.41, 0)),
        at.clone().addScaledVector(out, 0.18),
        0.015,
        8,
      ),
      legs,
    );
  }
}

/** A table top with round corners and a thickness one can see. */
export function tableTop(
  corner: Corner,
  middle: Vector3,
  width: number,
  depth: number,
  radius: number,
  color: Paint,
): void {
  const ring = (inset: number, y: number): Vector3[] =>
    roundedRectangle(width - inset * 2, depth - inset * 2, radius - inset, 8).map((p) =>
      middle.clone().add(v3(p.x, y, -p.y)),
    );
  corner.add(
    loftLoops([ring(0.02, -0.036), ring(0, -0.028), ring(0, -0.008), ring(0.008, 0)], {
      capStart: true,
      capEnd: true,
    }),
    color,
  );
}
