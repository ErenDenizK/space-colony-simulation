import { Color, type Mesh, Vector3 } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import {
  baseNormal,
  basePoint,
  BODY_LENGTH_METERS,
  distanceTo,
  FLOOR_METERS,
  PORTHOLE,
  shiftAlong,
  snapToEdge,
  STRAPS,
  tAt,
  WINDOW,
} from './form';
import {
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { blend, PALETTE, shade } from '../../kit/palette';
import { endRim, LOFT_WINDOW } from './frame';
import { createLitCloth } from './glow';
import { REVEAL_DEPTH } from './window';

/** The lamp over the table. It lights the room, and its light leaves through the window. */
export const LANTERN = new Vector3(-1.5, 2.12, 0.2);
const WALL_DEPTH = 0.47;
const REVEAL_LIP = 0.11;

const from = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The inner face of the wall: cushions again, held by the same straps as outside. */
function liningPoint(t: number, s: number, side: 1 | -1): Vector3 {
  const nearest = Math.min(...STRAPS.map((strap) => Math.abs(strap - t))) * BODY_LENGTH_METERS;
  const puff = 0.07 * (1 - (1 - clamp01(Math.max(0, nearest - 0.034) / 0.55)) ** 2) ** 0.55;
  const point = basePoint(t, s, side).addScaledVector(baseNormal(t, s, side), -WALL_DEPTH - puff);
  const opening = side === 1 ? WINDOW : PORTHOLE;
  if (point.y < 2.6) {
    const reach = side === 1 ? 0.55 : 0.42;
    // It lets go before the eave, so that the ceiling stays smooth.
    const near =
      (1 - smoothstep(0.2, reach, distanceTo(opening, point.x, point.y))) *
      (side === 1 ? 1 : 1 - smoothstep(2.32, 2.62, point.y));
    point.z = lerp(point.z, opening.center.z - side * (REVEAL_DEPTH - 0.045), near);
  }
  return point;
}

function addLining(parts: PartBin): void {
  for (const side of [1, -1] as const) {
    const rowsUp = side === 1 ? 15 : 26;
    const opening = side === 1 ? WINDOW : PORTHOLE;
    const rows: Vector3[][] = [];
    // Columns gather around the opening, where the lining must follow a round edge.
    const focus = tAt(opening.center.x, opening.center.y);
    const columns = side === 1 ? 24 : 34;
    const spread = side === 1 ? 0.25 : 0.68;
    const columnAt = (c: number): number => {
      const u = c / columns;
      const even = lerp(0.04, 0.91, u);
      const pivot = (focus - 0.04) / 0.87;
      const local = u < pivot ? (pivot - u) / pivot : (u - pivot) / (1 - pivot);
      const reach = u < pivot ? 0.04 - focus : 0.91 - focus;
      return lerp(even, focus + reach * local ** 2.2, spread);
    };
    // A column under each strap and along both its edges, so that the lining never cuts a strap.
    const beside = 0.036 / BODY_LENGTH_METERS;
    const strapColumns = STRAPS.slice(1, -1).flatMap((strap) => [
      strap - beside,
      strap,
      strap + beside,
    ]);
    const places = [
      ...Array.from({ length: columns + 1 }, (_, c) => columnAt(c)).filter((t) =>
        strapColumns.every((strap) => Math.abs(strap - t) > beside * 0.6),
      ),
      ...strapColumns,
    ].sort((a, b) => a - b);
    for (let r = 0; r <= rowsUp; r += 1) {
      const u = r / rowsUp;
      // At the back, rows crowd around the round light, whose edge needs them most.
      const middle = 0.345;
      const turn = (at: number): number => Math.sin((at - middle) * Math.PI * 2);
      const crowded = u - (0.75 / (Math.PI * 2)) * (turn(u) - turn(0));
      const s = lerp(0.06, 0.985, side === 1 ? u : crowded);
      rows.push(
        places.map((t) => {
          const point = liningPoint(t, s, side);
          // At the round light only points inside the edge move, so that no cell stretches past the
          // narrow ring that covers the cut.
          const isOutside = distanceTo(opening, point.x, point.y) > REVEAL_LIP;
          return side === -1 && isOutside ? point : snapToEdge(opening, point, REVEAL_LIP, 0.075);
        }),
      );
    }
    // The ring of the round light covers a cut that stays close to its tunnel.
    const cutAt = side === 1 ? REVEAL_LIP - 0.01 : 0.066;
    const isCut = (point: Vector3): boolean =>
      point.y < 2.6 && distanceTo(opening, point.x, point.y) < cutAt;
    parts.add(
      'room',
      gridSurface(rows, {
        keep: (r, c) =>
          ![rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(isCut),
        flip: side === -1,
      }),
      PALETTE.lining,
    );
    if (side === -1) {
      // A sewn-on facing follows the lining and covers the raw edge of its cut.
      const { center } = opening;
      const onLining = (x: number, y: number): Vector3 => {
        const t = tAt(x, y);
        let [low, high] = [0.06, 0.6];
        for (let step = 0; step < 18; step += 1) {
          const middle = (low + high) / 2;
          if (liningPoint(t, middle, side).y < y) low = middle;
          else high = middle;
        }
        return from(x, y, liningPoint(t, low, side).z);
      };
      const facing = [0.1, 0.15, 0.2, 0.25, 0.3].map((reach, i) =>
        roundedRectangle(
          opening.width + reach * 2,
          opening.height + reach * 2,
          opening.radius + reach,
          12,
        ).map((p) =>
          onLining(center.x + p.x, center.y + p.y).add(from(0, 0, i < 4 ? 0.012 : -0.012)),
        ),
      );
      parts.add('room', gridSurface(facing, { closed: true, flip: true }), PALETTE.lining);
    }
    for (const strap of STRAPS.slice(1, -1)) {
      if (side === 1 && strap === 0.555) continue;
      const steps = Array.from({ length: 21 }, (_, i) => lerp(0.06, 0.985, i / 20));
      const inward = steps.map((s) => baseNormal(strap, s, side).negate());
      const path = steps.map((s, i) =>
        liningPoint(strap, s, side).addScaledVector(inward[i]!, 0.02),
      );
      parts.add('room', webbing(path, inward, 0.06, 0.01), PALETTE.webbing);
    }
  }
}

/** Closes the room at a given place along the house, in the shape of the lining there. */
function addEndWall(parts: PartBin, t: number, hole?: { y: number; radius: number }): void {
  const rim = endRim(t, WALL_DEPTH - 0.02, 0.06, 48);
  const y = hole?.y ?? 1.6;
  const center = from(shiftAlong(t, y), y, 0);
  const rows = Array.from({ length: 7 }, (_, ring) =>
    rim.map((edge) => {
      const direction = edge.clone().sub(center);
      const start = direction
        .clone()
        .normalize()
        .multiplyScalar(hole?.radius ?? 0.01);
      const puff = hole ? 0.05 * Math.sin((ring / 6) * Math.PI) : 0;
      return center
        .clone()
        .add(start.lerp(direction, ring / 6))
        .add(from(puff, 0, 0));
    }),
  );
  parts.add('room', gridSurface(rows, { closed: true }), PALETTE.lining);
}

/** A stuffed cushion: round corners, a dent where somebody leaned, and a piped seam. */
function addCushion(
  parts: PartBin,
  size: [number, number, number],
  center: [number, number, number],
  color: Color,
  rotation: [number, number, number] = [0, 0, 0],
  isClose = false,
): void {
  const [width, height, depth] = size;
  const corner = Math.min(width, depth) * 0.24;
  const outline = roundedRectangle(width, depth, corner, isClose ? 7 : 4, isClose ? 3 : 2);
  const rings = isClose ? 6 : 4;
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
function addMattress(
  parts: PartBin,
  size: [number, number, number],
  center: [number, number, number],
  color: Color,
): void {
  parts.add('room', softBox(size, center, Math.min(...size) * 0.46, [0, 0, 0], 2), color);
}

/** Cloth that hangs over an edge, with folds that open toward the hem. */
function drape(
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

const book = (
  parts: PartBin,
  at: [number, number, number],
  size: [number, number, number],
  color: Color,
  turn = 0,
): void => {
  parts.add('room', softBox(size, at, 0.004, [0, turn, 0]), color);
};

function mug(parts: PartBin, x: number, y: number, z: number, color: Color): void {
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

function jar(parts: PartBin, x: number, y: number, z: number, height: number, color: Color): void {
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
function plant(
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

function pot(parts: PartBin, at: Vector3, radius: number, height: number, color: Color): void {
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

/** Folded paper on hoops: the smallest thing in the house that also arrived flat. */
export function createLantern(surfaces: SurfaceKit): Mesh {
  const folds = 8;
  const rows: Vector3[][] = [];
  for (let i = 0; i <= folds * 2; i += 1) {
    const v = i / (folds * 2);
    const radius = 0.095 + 0.095 * Math.sin(Math.PI * v) ** 0.7 + (i % 2 ? 0.013 : 0);
    rows.push(
      Array.from({ length: 25 }, (_, c) => {
        const angle = (c / 24) * Math.PI * 2;
        return from(Math.cos(angle) * radius, -0.18 + 0.36 * v, Math.sin(angle) * radius).add(
          LANTERN,
        );
      }),
    );
  }
  const mesh = createLitCloth(surfaces, rows, {
    name: 'lantern',
    color: PALETTE.linen,
    strength: 1.7,
    flip: true,
    texels: [4, 136],
    glowAt: (_u, v) => {
      const fold = Math.abs(((v * folds) % 1) * 2 - 1);
      const heart = Math.exp(-(((v - 0.42) / 0.32) ** 2));
      const light = (0.4 + 0.6 * heart) * (0.62 + 0.38 * (1 - fold));
      return new Color(0.9, 0.36, 0.1).lerp(new Color(1, 0.8, 0.5), light).multiplyScalar(light);
    },
  });
  return mesh;
}

function addLanternFittings(parts: PartBin): void {
  const { x, y, z } = LANTERN;
  for (const dy of [-0.185, 0.185])
    parts.add(
      'room',
      turned(
        [
          [0.09, -0.008],
          [0.1, 0],
          [0.09, 0.008],
        ],
        [x, y + dy, z],
        18,
      ),
      PALETTE.woodDark,
    );
  parts.add('room', rod(from(x, y + 0.18, z), from(x, 3.2, z), 0.005, 5), PALETTE.ink);
}

/** A round fruit with a dimple at its stem. */
function addFruit(parts: PartBin, at: Vector3, radius: number, index: number): void {
  const rows = Array.from({ length: 9 }, (_, ring) => {
    const tilt = -Math.PI / 2 + (ring / 8) * Math.PI;
    const wide = Math.max(0.0004, Math.cos(tilt) * radius);
    const dimple = 0.2 * radius * Math.exp(-(((Math.PI / 2 - tilt) / 0.35) ** 2));
    return Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      return from(
        Math.cos(angle) * wide,
        Math.sin(tilt) * radius * 0.94 - dimple,
        Math.sin(angle) * wide,
      );
    });
  });
  const turn: [number, number, number] = [
    0.35 * Math.sin(index * 2.2),
    0,
    0.4 * Math.cos(index * 1.7),
  ];
  parts.add(
    'room',
    place(orientOutward(gridSurface(rows, { closed: true })), at, turn),
    blend(PALETTE.accent, PALETTE.wool, 0.12 + 0.13 * index),
  );
  parts.add(
    'room',
    place(rod(from(0, radius * 0.7, 0), from(0.004, radius * 1.02, 0), 0.0028, 6), at, turn),
    PALETTE.woodDark,
  );
}

/** An open book, face up, where somebody left it: a cover, a spine, and two arched blocks of pages. */
function addOpenBook(parts: PartBin, at: Vector3, turn: number): void {
  const [half, depth] = [0.128, 0.18];
  const rotation: [number, number, number] = [0, turn, 0];
  parts.add(
    'room',
    place(softBox([half * 2 + 0.014, 0.005, depth + 0.012], [0, 0.0028, 0], 0.002), at, rotation),
    PALETTE.wool,
  );
  // More pages lie on the left, because the reader is past the middle.
  for (const [side, thick] of [
    [-1, 0.021],
    [1, 0.014],
  ] as const) {
    const arch = Array.from({ length: 13 }, (_, i) => {
      const u = i / 12;
      // Pages dive into the spine, rise beside it, and settle toward the outer edge.
      const height = thick * (1.18 * (1 - (1 - Math.min(1, u * 3.2)) ** 2) - 0.32 * u) + 0.0035;
      return [side * half * u, 0.005 + height] as const;
    });
    const rowAt = (z: number, isFoot = false): Vector3[] =>
      arch.map(([x, y]) => from(x, isFoot ? 0.005 : y, z));
    const page = gridSurface([rowAt(-depth / 2), rowAt(0), rowAt(depth / 2)]);
    // The gutter between the pages lies in their own shade.
    parts.add('room', place(page, at, rotation), (_position, _normal, index) =>
      shade(PALETTE.linen, index % 13 === 0 ? 0.62 : index % 13 === 1 ? 0.86 : 1),
    );
    const edges = [
      gridSurface([rowAt(-depth / 2, true), rowAt(-depth / 2)]),
      gridSurface([rowAt(depth / 2, true), rowAt(depth / 2)]),
      gridSurface(
        [-depth / 2, depth / 2].map((z) => [
          from(side * half, 0.005, z),
          from(side * half, arch[12]![1], z),
        ]),
      ),
    ];
    for (const edge of edges)
      parts.add('room', place(edge, at, rotation), shade(PALETTE.linen, 0.8));
  }
}

function addTable(parts: PartBin): void {
  const top = FLOOR_METERS + 0.74;
  const [x, z] = [-1.5, 0.15];
  parts.add(
    'room',
    softBox([1.35, 0.04, 0.78], [x, top - 0.02, z], 0.014, [0, 0, 0], 2),
    PALETTE.wood,
  );
  // Crossed legs with a strap between them: it folds.
  for (const dx of [-0.52, 0.52]) {
    parts.add(
      'room',
      rod(from(x + dx, FLOOR_METERS, z - 0.32), from(x + dx, top - 0.04, z + 0.3), 0.019, 8),
      PALETTE.woodDark,
    );
    parts.add(
      'room',
      rod(from(x + dx, FLOOR_METERS, z + 0.32), from(x + dx, top - 0.04, z - 0.3), 0.019, 8),
      PALETTE.woodDark,
    );
  }
  parts.add(
    'room',
    rod(from(x - 0.52, FLOOR_METERS + 0.37, z), from(x + 0.52, FLOOR_METERS + 0.37, z), 0.014, 8),
    PALETTE.woodDark,
  );
  mug(parts, x - 0.36, top, z + 0.12, PALETTE.linen);
  mug(parts, x + 0.4, top, z - 0.08, PALETTE.ink);
  parts.add(
    'room',
    turned(
      [
        [0.05, 0],
        [0.09, 0.02],
        [0.135, 0.075],
        [0.128, 0.075],
        [0.08, 0.026],
      ],
      [x + 0.05, top, z - 0.1],
      20,
    ),
    PALETTE.linen,
  );
  for (const [i, [dx, dy, dz, r]] of (
    [
      [-0.045, 0.062, -0.02, 0.043],
      [0.045, 0.06, -0.012, 0.041],
      [0.002, 0.06, 0.048, 0.039],
      [0.004, 0.112, 0.002, 0.04],
    ] as const
  ).entries())
    addFruit(parts, from(x + 0.05 + dx, top + dy, z - 0.1 + dz), r, i);
  addOpenBook(parts, from(x - 0.13, top, z + 0.2), 0.25);
  // Two stools, one pushed back.
  for (const [sx, sz, turn] of [
    [-1.95, 0.78, 0.2],
    [-0.72, 0.42, -0.5],
  ] as const) {
    const seat = FLOOR_METERS + 0.45;
    parts.add(
      'room',
      turned(
        [
          [0.15, -0.035],
          [0.17, -0.028],
          [0.17, -0.006],
          [0.155, 0],
        ],
        [sx, seat, sz],
        20,
      ),
      PALETTE.wood,
    );
    for (let leg = 0; leg < 3; leg += 1) {
      const angle = turn + (leg / 3) * Math.PI * 2;
      parts.add(
        'room',
        rod(
          from(sx + Math.cos(angle) * 0.1, seat - 0.03, sz + Math.sin(angle) * 0.1),
          from(sx + Math.cos(angle) * 0.18, FLOOR_METERS, sz + Math.sin(angle) * 0.18),
          0.015,
          7,
        ),
        PALETTE.woodDark,
      );
    }
  }
}

function addKitchen(parts: PartBin): void {
  const z = -1.27;
  const top = FLOOR_METERS + 0.9;
  // A low cabinet with three doors, and a worktop.
  parts.add(
    'room',
    softBox([2.5, 0.8, 0.44], [-1.05, FLOOR_METERS + 0.44, z], 0.015),
    shade(PALETTE.wood, 0.9),
  );
  parts.add(
    'room',
    softBox([2.58, 0.045, 0.5], [-1.05, top - 0.02, z + 0.01], 0.012),
    PALETTE.linen,
  );
  for (const x of [-1.88, -1.05, -0.22]) {
    parts.add(
      'room',
      softBox([0.78, 0.68, 0.025], [x, FLOOR_METERS + 0.47, z + 0.23], 0.008),
      PALETTE.wood,
    );
    parts.add(
      'room',
      softBox([0.14, 0.018, 0.02], [x, FLOOR_METERS + 0.76, z + 0.25], 0.006),
      PALETTE.ink,
    );
  }
  // Kettle.
  parts.add(
    'room',
    turned(
      [
        [0.075, 0],
        [0.095, 0.02],
        [0.1, 0.07],
        [0.08, 0.14],
        [0.045, 0.165],
        [0.018, 0.17],
        [0.018, 0.19],
      ],
      [-1.75, top, z],
      18,
    ),
    PALETTE.wool,
  );
  parts.add(
    'room',
    rope(
      [
        from(-1.835, top + 0.12, z),
        from(-1.81, top + 0.22, z),
        from(-1.69, top + 0.22, z),
        from(-1.665, top + 0.12, z),
      ],
      0.007,
      6,
    ),
    PALETTE.ink,
  );
  parts.add(
    'room',
    rod(from(-1.66, top + 0.06, z + 0.02), from(-1.6, top + 0.14, z + 0.04), 0.012, 7),
    PALETTE.wool,
  );
  jar(parts, -1.42, top, z - 0.08, 0.17, PALETTE.clay);
  jar(parts, -1.3, top, z - 0.1, 0.13, PALETTE.linen);
  parts.add(
    'room',
    softBox([0.3, 0.02, 0.2], [-0.95, top + 0.012, z + 0.03], 0.006, [0, 0.2, 0]),
    PALETTE.woodDark,
  );

  // Two boards hang in webbing loops from the straps of the wall. The lower one continues the lower
  // edge of the round light, the upper one its middle, and both end clear of its ring.
  const lowTop = PORTHOLE.center.y - PORTHOLE.height / 2;
  const highTop = PORTHOLE.center.y;
  const left = -2.44;
  const right = -1.06;
  const [lowZ, highZ] = [-1.35, -1.33];
  for (const [y, bz] of [
    [lowTop, lowZ],
    [highTop, highZ],
  ] as const)
    parts.add(
      'room',
      softBox([right - left, 0.028, 0.2], [(left + right) / 2, y - 0.014, bz], 0.008),
      PALETTE.wood,
    );
  for (const x of [left + 0.1, right - 0.1])
    for (const dz of [-0.09, 0.1]) {
      const outward = from(0, 0, dz > 0 ? 1 : -1);
      parts.add(
        'room',
        webbing(
          [from(x, lowTop - 0.03, lowZ + dz), from(x, highTop, highZ + dz), from(x, 2.5, -1.3)],
          [outward, outward, outward],
          0.035,
          0.006,
        ),
        PALETTE.webbing,
      );
    }
  const spines: [number, number, Color][] = [
    [0.032, 0.23, PALETTE.ink],
    [0.024, 0.2, PALETTE.wool],
    [0.04, 0.25, PALETTE.linen],
    [0.028, 0.22, PALETTE.leafDark],
    [0.022, 0.19, PALETTE.accent],
    [0.036, 0.24, PALETTE.clay],
    [0.026, 0.21, PALETTE.ink],
  ];
  let x = left + 0.17;
  for (const [thickness, height, color] of spines) {
    book(parts, [x, lowTop + height / 2, lowZ], [thickness, height, 0.15], color);
    x += thickness + 0.004;
  }
  parts.add(
    'room',
    softBox([0.03, 0.22, 0.15], [x + 0.035, lowTop + 0.11, lowZ], 0.004, [0, 0, 0.22]),
    PALETTE.linen,
  );
  for (const [i, color] of [PALETTE.linen, PALETTE.clay].entries())
    jar(parts, -1.76 + i * 0.12, lowTop, lowZ - 0.01, 0.16 - i * 0.02, color);
  mug(parts, -1.42, lowTop, lowZ + 0.01, PALETTE.linen);
  mug(parts, -1.31, lowTop, lowZ, PALETTE.wool);
  // Upper board: folded blankets and a trailing plant.
  for (const [i, color] of [PALETTE.ink, PALETTE.linen, PALETTE.wool].entries())
    parts.add(
      'room',
      softBox([0.32, 0.05, 0.17], [-2.12, highTop + 0.027 + i * 0.05, highZ], 0.022, [0, 0, 0], 2),
      color,
    );
  const potAt = from(-1.42, highTop, highZ);
  pot(parts, potAt, 0.065, 0.1, PALETTE.clay);
  plant(parts, potAt.clone().add(from(0, 0.085, 0)), {
    leaves: 11,
    height: 0.1,
    reach: 0.2,
    width: 0.026,
    droop: 0.26,
    seed: 1.3,
  });
}

function addBunk(parts: PartBin): void {
  // The tall end: a bed below, a ladder, and the sleeping loft under the round window.
  const [x, z] = [-3.15, -0.85];
  parts.add(
    'room',
    softBox([1.3, 0.34, 0.95], [x, FLOOR_METERS + 0.17, z], 0.02),
    shade(PALETTE.wood, 0.92),
  );
  for (const dx of [-0.32, 0.32])
    parts.add(
      'room',
      softBox([0.58, 0.24, 0.02], [x + dx, FLOOR_METERS + 0.17, z + 0.48], 0.008),
      PALETTE.wood,
    );
  addMattress(parts, [1.3, 0.17, 0.96], [x, FLOOR_METERS + 0.425, z], PALETTE.linen);
  addCushion(
    parts,
    [0.36, 0.18, 0.6],
    [x - 0.42, FLOOR_METERS + 0.58, z],
    PALETTE.linen,
    [0, 0, 0.25],
  );
  const quilt = drape(
    [from(-3.42, FLOOR_METERS + 0.55, z + 0.545), from(-2.6, FLOOR_METERS + 0.55, z + 0.545)],
    from(0, 0, 1),
    0.36,
    3,
    0.018,
  );
  parts.add('room', quilt, PALETTE.wool);
  addMattress(parts, [0.86, 0.12, 1.06], [-3.0, FLOOR_METERS + 0.485, z], PALETTE.wool);

  const loft = 2.4;
  parts.add('room', softBox([0.98, 0.07, 2.3], [-3.38, loft, 0], 0.015), PALETTE.wood);
  parts.add('room', softBox([0.05, 0.14, 2.3], [-2.93, loft + 0.05, 0], 0.015), PALETTE.woodDark);
  for (const rail of [-0.17, 0.17])
    parts.add(
      'room',
      rod(from(-2.45, FLOOR_METERS, 0.35 + rail), from(-2.92, loft + 0.5, 0.35 + rail), 0.021, 8),
      PALETTE.woodDark,
    );
  for (let rung = 1; rung < 8; rung += 1) {
    const u = rung / 8;
    const p = from(lerp(-2.45, -2.88, u), lerp(FLOOR_METERS, loft + 0.1, u), 0.35);
    parts.add('room', rod(p.clone().setZ(0.18), p.clone().setZ(0.52), 0.015, 6), PALETTE.wood);
  }
  // Curtain, half drawn.
  parts.add(
    'room',
    drape([from(-2.62, 2.32, -1.42), from(-2.62, 2.32, -0.95)], from(1, 0, 0), 1.85, 4, 0.045),
    PALETTE.ink,
  );
  parts.add(
    'room',
    rod(from(-2.62, 2.33, -1.5), from(-2.62, 2.33, 0.1), 0.01, 6),
    PALETTE.woodDark,
  );
}

/** The sleeping loft, seen from outside through the round window under the hood. */
function addLoft(parts: PartBin): void {
  const inner = 0.91;
  addEndWall(parts, inner, { y: LOFT_WINDOW.y, radius: LOFT_WINDOW.radius });
  const ring = (t: number, radius: number): Vector3[] =>
    Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2;
      const y = LOFT_WINDOW.y + Math.sin(angle) * radius;
      return from(shiftAlong(t, y), y, Math.cos(angle) * radius);
    });
  parts.add(
    'room',
    loftLoops(
      [
        ring(LOFT_WINDOW.t, LOFT_WINDOW.radius - 0.004),
        ring(inner - 0.012, LOFT_WINDOW.radius + 0.01),
        ring(inner - 0.012, LOFT_WINDOW.radius + 0.09),
      ],
      { orient: false },
    ),
    PALETTE.wood,
  );
  addMattress(parts, [0.9, 0.17, 1.92], [-3.42, 2.52, 0], PALETTE.linen);
  // The blanket is tucked around the mattress and turned back near the pillow.
  addMattress(parts, [0.95, 0.12, 1.3], [-3.41, 2.57, -0.32], PALETTE.ink);
  addMattress(parts, [0.97, 0.05, 0.2], [-3.41, 2.625, 0.24], PALETTE.linen);
  addCushion(parts, [0.32, 0.16, 0.55], [-3.45, 2.67, 0.62], PALETTE.wool);
}

/** The deep reveal is a seat and a shelf. Things on it stand between the lamp and the ground. */
function addSill(parts: PartBin): void {
  const y = WINDOW.center.y - WINDOW.height / 2 - 0.02;
  pot(parts, from(-2.12, y, 1.86), 0.105, 0.17, PALETTE.clay);
  plant(parts, from(-2.12, y + 0.15, 1.86), {
    leaves: 15,
    height: 0.62,
    reach: 0.4,
    width: 0.05,
    droop: 0.2,
    seed: 0.4,
  });
  pot(parts, from(-1.8, y, 1.93), 0.055, 0.085, PALETTE.linen);
  plant(parts, from(-1.8, y + 0.075, 1.93), {
    leaves: 9,
    height: 0.16,
    reach: 0.11,
    width: 0.02,
    droop: 0.03,
    seed: 2.2,
  });
  addCushion(parts, [0.62, 0.14, 0.46], [-0.76, y + 0.06, 1.84], PALETTE.wool, [0, 0, 0], true);
  addCushion(parts, [0.4, 0.13, 0.38], [-0.5, y + 0.25, 1.82], PALETTE.linen, [0, 0, 1.15], true);
  book(parts, [-1.27, y + 0.018, 1.86], [0.2, 0.032, 0.15], PALETTE.ink, 0.3);
  book(parts, [-1.26, y + 0.046, 1.86], [0.17, 0.024, 0.13], PALETTE.linen, 0.1);
  mug(parts, -1.25, y + 0.058, 1.86, PALETTE.accent);
}

export function addRoom(parts: PartBin): void {
  addLining(parts);
  const start = shiftAlong(0.05, 0);
  const length = start - shiftAlong(0.91, 0);
  for (let plank = 0; plank < 11; plank += 1)
    parts.add(
      'room',
      softBox(
        [length, 0.05, 0.283],
        [start - length / 2, FLOOR_METERS - 0.025, -1.45 + plank * 0.289],
        0.008,
      ),
      shade(PALETTE.wood, 0.72 + 0.09 * Math.sin(plank * 2.7)),
    );
  addEndWall(parts, 0.05);
  parts.add(
    'room',
    softBox([1.9, 0.014, 1.25], [-1.45, FLOOR_METERS + 0.006, 0.3], 0.006),
    PALETTE.clay,
  );
  parts.add(
    'room',
    softBox([1.66, 0.016, 1.0], [-1.45, FLOOR_METERS + 0.007, 0.3], 0.006),
    PALETTE.linen,
  );
  addLanternFittings(parts);
  addTable(parts);
  addKitchen(parts);
  addBunk(parts);
  addLoft(parts);
  addSill(parts);
}
