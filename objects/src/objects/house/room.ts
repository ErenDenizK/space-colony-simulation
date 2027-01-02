import { type BufferGeometry, Color, type Mesh, SphereGeometry, Vector3 } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import {
  distanceTo,
  FLOOR_METERS,
  type HouseForm,
  type Opening,
  type Side,
  snapToEdge,
} from './form';
import {
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  turned,
  webbing,
  stage,
} from '../../kit/shapes';
import { blend, PALETTE, shade } from '../../kit/palette';
import { band, slab } from './plain';
import { endRim, LOFT_REVEAL_METERS, LOFT_WINDOW } from './frame';
import { createLitCloth } from './glow';
import type { House, Traits } from './traits';
import { REVEAL_DEPTH } from './window';

/**
 * The furniture stands in three groups, drawn at their places in a house of six bays. In a longer or
 * shorter house each group moves as one: with the window, with the kitchen, or with the bed.
 */
export interface RoomPlan {
  window: number;
  living: number;
  bed: number;
  /** The lamp over the table. It lights the room, and its light leaves through the window. */
  lantern: Vector3;
}

export function planRoom(form: HouseForm): RoomPlan {
  const window = form.livingX + 1.376;
  const bed = form.shiftAlong(1, 0) + 4.7;
  // In a short house the table gives way to the ladder.
  const living = Math.max(window, bed - 0.05);
  return { window, living, bed, lantern: new Vector3(-1.5 + living, 2.12, 0.2) };
}

/** A plain box. Its underside is left out, unless it is tilted. */
const block = (
  size: [number, number, number],
  center: [number, number, number],
  rotation: [number, number, number] = [0, 0, 0],
): BufferGeometry => slab(size, center, { rotation, hidden: rotation[2] === 0 ? ['bottom'] : [] });

/** Moves everything added to it along the house. */
class MovedBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly along: number,
  ) {
    super();
  }

  override add(...[group, geometry, paint]: Parameters<PartBin['add']>): this {
    this.target.add(group, geometry.translate(this.along, 0, 0), paint);
    return this;
  }
}

const WALL_DEPTH = 0.47;
const REVEAL_LIP = 0.11;

/** Wood in the room is pale birch: warm, but it does not tint everything around it. */
const BIRCH = blend(PALETTE.wood, PALETTE.linen, 0.28);
/** The kitchen came as three small crates in the green of the shell. It is the cool part of the room. */
const COOL = blend(PALETTE.shell, PALETTE.linen, 0.26);

const from = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The inner face of the wall: cushions again, held by the same straps as outside. */
function liningPoint(form: HouseForm, t: number, s: number, side: Side): Vector3 {
  const nearest = Math.min(...form.straps.map((strap) => Math.abs(strap - t))) * form.lengthMeters;
  const puff = 0.07 * (1 - (1 - clamp01(Math.max(0, nearest - 0.034) / 0.55)) ** 2) ** 0.55;
  const point = form
    .basePoint(t, s, side)
    .addScaledVector(form.baseNormal(t, s, side), -WALL_DEPTH - puff);
  for (const opening of form.openings) {
    if (opening.side !== side || point.y >= 2.6) continue;
    const reach = side === 1 ? 0.55 : 0.42;
    // It lets go before the eave, so that the ceiling stays smooth.
    const near =
      (1 - smoothstep(0.2, reach, distanceTo(opening, point.x, point.y))) *
      (side === 1 ? 1 : 1 - smoothstep(2.32, 2.62, point.y));
    point.z = lerp(point.z, opening.center.z - side * (REVEAL_DEPTH - 0.045), near);
  }
  return point;
}

/** Where the lining has its columns: a few along the wall, many around each opening. */
function liningColumns(form: HouseForm, side: Side): number[] {
  const [first, last] = [form.fromCrate(0.316), form.fromEnd(0.71)];
  const openings = form.openings.filter((opening) => opening.side === side);
  const columns = [first, last];
  form.straps.slice(1).forEach((to, i) => {
    for (const u of side === 1 ? [] : [0.25, 0.75]) columns.push(lerp(form.straps[i]!, to, u));
  });
  for (const { center, width } of openings) {
    const reach = width / 2 + 0.24;
    const count = Math.ceil((reach * 2) / (side === 1 ? 0.3 : 0.1));
    for (let i = 0; i <= count; i += 1)
      columns.push(form.tAt(center.x + lerp(-reach, reach, i / count), center.y));
  }
  // A column under each strap and along both its edges, so that the lining never cuts a strap.
  const beside = form.fromCrate(0.036);
  const straps = form.straps.slice(1, -1).flatMap((strap) => [strap]);
  const free = columns
    .filter((t) => t >= first && t <= last)
    .filter((t) => straps.every((strap) => Math.abs(strap - t) > beside * 0.6))
    .sort((a, b) => a - b)
    .filter((t, i, all) => i === 0 || i === all.length - 1 || t - all[i - 1]! > beside * 0.7);
  return [...free, ...straps].sort((a, b) => a - b);
}

function addLining({ parts, form, traits }: House): void {
  for (const side of [1, -1] as const) {
    // Only the round light shows the front wall from outside, so it stays a plain sheet there.
    const rowsUp = side === 1 ? 5 : 9;
    const openings = form.openings.filter((opening) => opening.side === side);
    const places = liningColumns(form, side);
    const rows: Vector3[][] = [];
    for (let r = 0; r <= rowsUp; r += 1) {
      const u = r / rowsUp;
      // At the back, rows crowd around the round light, whose edge needs them most.
      const middle = 0.345;
      const turn = (at: number): number => Math.sin((at - middle) * Math.PI * 2);
      const crowded = u - (0.75 / (Math.PI * 2)) * (turn(u) - turn(0));
      const s = lerp(0.06, 0.985, side === 1 ? u : crowded);
      rows.push(
        places.map((t) => {
          const point = liningPoint(form, t, s, side);
          for (const opening of openings) {
            // At the round light only points inside the edge move, so that no cell stretches past
            // the narrow ring that covers the cut.
            const isOutside = distanceTo(opening, point.x, point.y) > REVEAL_LIP;
            if (side === 1 || !isOutside) snapToEdge(opening, point, REVEAL_LIP, 0.075);
          }
          return point;
        }),
      );
    }
    // The ring of the round light covers a cut that stays close to its tunnel.
    const cutAt = side === 1 ? REVEAL_LIP - 0.01 : 0.066;
    const isCut = (point: Vector3): boolean =>
      point.y < 2.6 && openings.some((opening) => distanceTo(opening, point.x, point.y) < cutAt);
    parts.add(
      'room',
      gridSurface(rows, {
        keep: (r, c) =>
          ![rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!].some(isCut),
        flip: side === -1,
      }),
      traits.wall,
    );
    if (side === -1) addFacing(parts, form, traits.wall);
    if (side === 1) continue;
    for (const strap of form.straps.slice(1, -1)) {
      const steps = Array.from({ length: 7 }, (_, i) => lerp(0.06, 0.985, i / 6));
      const inward = steps.map((s) => form.baseNormal(strap, s, side).negate());
      const path = steps.map((s, i) =>
        liningPoint(form, strap, s, side).addScaledVector(inward[i]!, 0.02),
      );
      parts.add('room', band(path, inward, 0.06), PALETTE.webbing);
    }
  }
}

/** A sewn-on facing around the round light follows the lining and covers the raw edge of its cut. */
function addFacing(parts: PartBin, form: HouseForm, color: Color): void {
  const opening: Opening = form.porthole;
  const { center } = opening;
  const onLining = (x: number, y: number): Vector3 => {
    const t = form.tAt(x, y);
    let [low, high] = [0.06, 0.6];
    for (let step = 0; step < 18; step += 1) {
      const middle = (low + high) / 2;
      if (liningPoint(form, t, middle, -1).y < y) low = middle;
      else high = middle;
    }
    return from(x, y, liningPoint(form, t, low, -1).z);
  };
  const facing = [0.1, 0.2, 0.3].map((reach, i) =>
    roundedRectangle(
      opening.width + reach * 2,
      opening.height + reach * 2,
      opening.radius + reach,
      6,
    ).map((p) => onLining(center.x + p.x, center.y + p.y).add(from(0, 0, i < 2 ? 0.012 : -0.012))),
  );
  parts.add('room', gridSurface(facing, { closed: true, flip: true }), color);
}

/** Closes the room at a given place along the house, in the shape of the lining there. */
function addEndWall(
  { parts, form, traits }: House,
  t: number,
  hole?: { y: number; radius: number },
): void {
  const rim = endRim(form, t, WALL_DEPTH - 0.02, 0.06, 26);
  const y = hole?.y ?? 1.6;
  const center = from(form.shiftAlong(t, y), y, 0);
  const rows = Array.from({ length: 4 }, (_, ring) =>
    rim.map((edge) => {
      const direction = edge.clone().sub(center);
      const start = direction
        .clone()
        .normalize()
        .multiplyScalar(hole?.radius ?? 0.01);
      const puff = hole ? 0.05 * Math.sin((ring / 3) * Math.PI) : 0;
      return center
        .clone()
        .add(start.lerp(direction, ring / 3))
        .add(from(puff, 0, 0));
    }),
  );
  parts.add('room', gridSurface(rows, { closed: true }), traits.wall);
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
  const outline = roundedRectangle(width, depth, corner, isClose ? 3 : 2, isClose ? 3 : 1);
  const rings = isClose ? 4 : 2;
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
    place(rope(row(rings, 1), 0.0065, isClose ? 4 : 3, true), center, rotation),
    shade(color, 0.86),
  );
}

/** Something stuffed: flat above, full at its sides. */
function pad(
  [width, height, depth]: [number, number, number],
  center: [number, number, number],
): BufferGeometry {
  const r = height * 0.5;
  const ring = (inset: number, y: number): Vector3[] =>
    roundedRectangle(width - inset * 2, depth - inset * 2, Math.max(0.02, r - inset), 1).map((p) =>
      from(center[0] + p.x, center[1] + y, center[2] - p.y),
    );
  return loftLoops([ring(r * 0.2, -height / 2), ring(0, 0), ring(r * 0.7, height / 2)], {
    capEnd: true,
  });
}

/** A mattress or a thick blanket: a slab with full, round ends. */
function addMattress(
  parts: PartBin,
  size: [number, number, number],
  center: [number, number, number],
  color: Color,
): void {
  parts.add('room', pad(size, center), color);
}

/** Cloth that hangs over an edge, with folds that open toward the hem. */
function drape(
  top: [Vector3, Vector3],
  over: Vector3,
  drop: number,
  folds: number,
  depth: number,
): ReturnType<typeof gridSurface> {
  const columns = 18;
  const rows: Vector3[][] = [];
  const along = top[1].clone().sub(top[0]);
  const out = over.clone().normalize();
  for (let r = 0; r <= 3; r += 1) {
    const v = r / 3;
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
  parts.add('room', block(size, at, [0, turn, 0]), color);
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
      8,
    ),
    color,
  );
  const handle = Array.from({ length: 5 }, (_, i) => {
    const angle = -Math.PI / 2 + (i / 4) * Math.PI;
    return from(x + 0.036 + Math.cos(angle) * 0.026, y + 0.045 + Math.sin(angle) * 0.026, z);
  });
  parts.add('room', rope(handle, 0.005, 4), color);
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
      7,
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
      7,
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
    const joints = width > 0.03 ? 5 : 3;
    for (let i = 0; i <= joints; i += 1) stem.push(curve((i / joints) * 0.5));
    const lengthwise = width > 0.03 ? 8 : 4;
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
      rope(stem, (u) => 0.0068 - 0.003 * u, width > 0.03 ? 4 : 3),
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
      10,
    ),
    color,
  );
}

interface LanternShape {
  height: number;
  folds: number;
  /** Radius for a share of its height. */
  radiusAt: (v: number) => number;
}

const LANTERNS: Record<Traits['lantern'], LanternShape> = {
  ball: { height: 0.36, folds: 8, radiusAt: (v) => 0.095 + 0.095 * Math.sin(Math.PI * v) ** 0.7 },
  drum: { height: 0.34, folds: 7, radiusAt: (v) => 0.142 + 0.018 * Math.sin(Math.PI * v) ** 0.5 },
  disc: { height: 0.22, folds: 5, radiusAt: (v) => 0.1 + 0.145 * Math.sin(Math.PI * v) ** 0.65 },
};

/** Folded paper on hoops: the smallest thing in the house that also arrived flat. */
export function createLantern({ traits }: House, plan: RoomPlan, surfaces: SurfaceKit): Mesh {
  const { height, folds, radiusAt } = LANTERNS[traits.lantern];
  const rows: Vector3[][] = [];
  for (let i = 0; i <= folds * 2; i += 1) {
    const v = i / (folds * 2);
    const radius = radiusAt(v) + (i % 2 ? 0.013 : 0);
    rows.push(
      Array.from({ length: 25 }, (_, c) => {
        const angle = (c / 24) * Math.PI * 2;
        return from(Math.cos(angle) * radius, height * (v - 0.5), Math.sin(angle) * radius).add(
          plan.lantern,
        );
      }),
    );
  }
  return createLitCloth(surfaces, rows, {
    name: 'lantern',
    // Unlit paper in a dark room is gray.
    color: traits.isHome ? PALETTE.linen : shade(PALETTE.linen, 0.07),
    strength: traits.isHome ? 1.7 : 0,
    flip: true,
    texels: [4, 136],
    glowAt: (_u, v) => {
      const fold = Math.abs(((v * folds) % 1) * 2 - 1);
      const heart = Math.exp(-(((v - 0.42) / 0.32) ** 2));
      const light = (0.4 + 0.6 * heart) * (0.62 + 0.38 * (1 - fold));
      return new Color(0.9, 0.36, 0.1).lerp(new Color(1, 0.8, 0.5), light).multiplyScalar(light);
    },
  });
}

function addLanternFittings({ parts, traits }: House, plan: RoomPlan): void {
  const { x, y, z } = plan.lantern;
  const { height, radiusAt } = LANTERNS[traits.lantern];
  const rim = radiusAt(0);
  for (const dy of [-height / 2 - 0.005, height / 2 + 0.005])
    parts.add(
      'room',
      turned(
        [
          [rim - 0.005, -0.008],
          [rim + 0.005, 0],
          [rim - 0.005, 0.008],
        ],
        [x, y + dy, z],
        10,
      ),
      PALETTE.woodDark,
    );
  parts.add('room', rod(from(x, y + height / 2, z), from(x, 3.2, z), 0.005, 5), PALETTE.ink);
}

/** A round fruit with a dimple at its stem. */
function addFruit(parts: PartBin, at: Vector3, radius: number, index: number): void {
  const rows = Array.from({ length: 6 }, (_, ring) => {
    const tilt = -Math.PI / 2 + (ring / 5) * Math.PI;
    const wide = Math.max(0.0004, Math.cos(tilt) * radius);
    const dimple = 0.2 * radius * Math.exp(-(((Math.PI / 2 - tilt) / 0.35) ** 2));
    return Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2;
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
    place(rod(from(0, radius * 0.7, 0), from(0.004, radius * 1.02, 0), 0.0028, 3), at, turn),
    PALETTE.woodDark,
  );
}

/** An open book, face up, where somebody left it: a cover, a spine, and two arched blocks of pages. */
function addOpenBook(parts: PartBin, at: Vector3, turn: number): void {
  const [half, depth] = [0.128, 0.18];
  const rotation: [number, number, number] = [0, turn, 0];
  parts.add(
    'room',
    place(block([half * 2 + 0.014, 0.005, depth + 0.012], [0, 0.0028, 0]), at, rotation),
    PALETTE.wool,
  );
  // More pages lie on the left, because the reader is past the middle.
  for (const [side, thick] of [
    [-1, 0.021],
    [1, 0.014],
  ] as const) {
    const arch = Array.from({ length: 7 }, (_, i) => {
      const u = i / 6;
      // Pages dive into the spine, rise beside it, and settle toward the outer edge.
      const height = thick * (1.18 * (1 - (1 - Math.min(1, u * 3.2)) ** 2) - 0.32 * u) + 0.0035;
      return [side * half * u, 0.005 + height] as const;
    });
    const rowAt = (z: number, isFoot = false): Vector3[] =>
      arch.map(([x, y]) => from(x, isFoot ? 0.005 : y, z));
    const page = gridSurface([rowAt(-depth / 2), rowAt(0), rowAt(depth / 2)]);
    // The gutter between the pages lies in their own shade.
    parts.add('room', place(page, at, rotation), (_position, _normal, index) =>
      shade(PALETTE.linen, index % 7 === 0 ? 0.62 : index % 7 === 1 ? 0.86 : 1),
    );
    const edges = [
      gridSurface([rowAt(-depth / 2, true), rowAt(-depth / 2)]),
      gridSurface([rowAt(depth / 2, true), rowAt(depth / 2)]),
      gridSurface(
        [-depth / 2, depth / 2].map((z) => [
          from(side * half, 0.005, z),
          from(side * half, arch[6]![1], z),
        ]),
      ),
    ];
    for (const edge of edges)
      parts.add('room', place(edge, at, rotation), shade(PALETTE.linen, 0.8));
  }
}

/** Places and turns of the stools, in a house of six bays. */
export const STOOLS = [
  [-1.95, 0.78, 0.2],
  [-0.72, 0.42, -0.5],
] as const;

function addTable(parts: PartBin): void {
  const top = FLOOR_METERS + 0.74;
  const [x, z] = [-1.5, 0.15];
  parts.add('room', block([1.35, 0.04, 0.78], [x, top - 0.02, z], [0, 0, 0]), BIRCH);
  // Crossed legs with a strap between them: it folds.
  for (const dx of [-0.52, 0.52]) {
    parts.add(
      'room',
      rod(from(x + dx, FLOOR_METERS, z - 0.32), from(x + dx, top - 0.04, z + 0.3), 0.019, 5),
      PALETTE.woodDark,
    );
    parts.add(
      'room',
      rod(from(x + dx, FLOOR_METERS, z + 0.32), from(x + dx, top - 0.04, z - 0.3), 0.019, 5),
      PALETTE.woodDark,
    );
  }
  parts.add(
    'room',
    rod(from(x - 0.52, FLOOR_METERS + 0.37, z), from(x + 0.52, FLOOR_METERS + 0.37, z), 0.014, 5),
    PALETTE.woodDark,
  );
  // The left end stays free: who works there should be seen with what lies between the hands.
  mug(parts, x - 0.08, top, z - 0.2, PALETTE.linen);
  mug(parts, x + 0.47, top, z - 0.02, PALETTE.ink);
  // Seen from the street, it lies between the hands of whoever stands behind the table.
  const bowl = x + 0.24;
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
      [bowl, top, z - 0.1],
      12,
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
    addFruit(parts, from(bowl + dx, top + dy, z - 0.1 + dz), r, i);
  addOpenBook(parts, from(x + 0.1, top, z + 0.22), 0.25);
  // Two folding stools, one pushed back.
  for (const [sx, sz, turn] of STOOLS)
    addStool(parts, from(sx, FLOOR_METERS, sz), turn, 'room', 0.5);
}

/** Two crossed frames and a piece of canvas between them: it folds flat with one hand. */
export function addStool(
  parts: PartBin,
  at: Vector3,
  turn: number,
  group = 'room',
  detail = 1,
): void {
  const sides = (full: number): number => Math.max(5, Math.round(full * detail));
  const steps = Math.round(12 * detail);
  const [width, depth, height] = [0.36, 0.32, 0.45];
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
          sides(8),
        ),
        PALETTE.woodDark,
      );
  for (const side of [-1, 1]) {
    const x = (side * width) / 2;
    add(rod(from(x, height, -0.19), from(x, height, 0.19), 0.016, sides(10)), PALETTE.woodDark);
    add(rod(from(x, 0.03, -0.17), from(x, 0.03, 0.17), 0.011, sides(8)), PALETTE.woodDark);
  }
  // The seat wraps both bars and sags between them.
  const seat = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const sag = 0.075 * (1 - (2 * u - 1) ** 2);
    const x = (u - 0.5) * (width + 0.036);
    const y = height + 0.017 - sag - (i === 0 || i === steps ? 0.02 : 0);
    return [-0.15, -0.05, 0.05, 0.15].map((z) => from(x, y - 0.012 * (1 - (z / 0.15) ** 2), z));
  });
  add(gridSurface(seat, { flip: true }), PALETTE.shell);
}

/** Crates in the kitchen; the third one goes where there is room for it. */
export const kitchenCrates = (form: HouseForm): number => (form.straps.length > 5 ? 3 : 2);
export const KITCHEN = { left: -2.3, pitch: 0.833, z: -1.27 };

function addKitchen(parts: PartBin, crates: number, shelfRight: number, seed: number): void {
  const { left: kitchenLeft, pitch, z } = KITCHEN;
  const top = FLOOR_METERS + 0.9;
  const width = pitch * crates;
  const middle = kitchenLeft + width / 2;
  // Small crates of the family: round corners, a pressed front, and a loop of webbing to pull.
  for (let i = 0; i < crates; i += 1) {
    const x = kitchenLeft + pitch * (i + 0.5);
    parts.add(
      'room',
      slab([pitch - 0.022, 0.76, 0.44], [x, FLOOR_METERS + 0.46, z], {
        hidden: ['back', 'top', 'bottom'],
      }),
      COOL,
    );
    parts.add(
      'room',
      slab([pitch - 0.16, 0.6, 0.02], [x, FLOOR_METERS + 0.46, z + 0.222], { hidden: ['back'] }),
      shade(COOL, 1.12),
    );
    const loop = Array.from({ length: 5 }, (_, step) => {
      const u = step / 4;
      return from(
        x + (u - 0.5) * 0.15,
        FLOOR_METERS + 0.7 - 0.028 * Math.sin(u * Math.PI),
        z + 0.232 + 0.024 * Math.sin(u * Math.PI),
      );
    });
    parts.add(
      'room',
      webbing(
        loop,
        loop.map(() => from(0, 0.3, 1).normalize()),
        0.026,
        0.005,
      ),
      PALETTE.webbing,
    );
  }
  // A dark recess keeps toes and dust away from them.
  parts.add(
    'room',
    block([width - 0.08, 0.09, 0.36], [middle, FLOOR_METERS + 0.045, z - 0.02]),
    PALETTE.fitting,
  );
  parts.add(
    'room',
    block([width + 0.08, 0.045, 0.5], [middle, top - 0.02, z + 0.01], [0, 0, 0]),
    PALETTE.linen,
  );
  // Kettle.
  parts.add(
    'room',
    turned(
      [
        [0.09, 0],
        [0.1, 0.07],
        [0.08, 0.14],
        [0.02, 0.17],
        [0.018, 0.19],
      ],
      [-1.75, top, z],
      10,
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
      4,
    ),
    PALETTE.ink,
  );
  parts.add(
    'room',
    rod(from(-1.66, top + 0.06, z + 0.02), from(-1.6, top + 0.14, z + 0.04), 0.012, 5),
    PALETTE.wool,
  );
  jar(parts, -1.42, top, z - 0.08, 0.17, PALETTE.clay);
  jar(parts, -1.3, top, z - 0.1, 0.13, PALETTE.linen);
  parts.add(
    'room',
    block([0.3, 0.02, 0.2], [-0.95, top + 0.012, z + 0.03], [0, 0.2, 0]),
    PALETTE.woodDark,
  );

  // Two boards hang in webbing loops from the straps of the wall. The lower one continues the lower
  // edge of the round light, the upper one its middle, and both end clear of its ring.
  const highTop = FLOOR_METERS + 1.5;
  const lowTop = highTop - 0.31;
  const left = -2.44;
  const right = shelfRight;
  const [lowZ, highZ] = [-1.35, -1.33];
  for (const [y, bz] of [
    [lowTop, lowZ],
    [highTop, highZ],
  ] as const)
    parts.add(
      'room',
      block([right - left, 0.028, 0.2], [(left + right) / 2, y - 0.014, bz]),
      BIRCH,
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
  const isShort = right - left < 1;
  let x = left + 0.17;
  // Everybody reads something else.
  const first = Math.floor(seed) % spines.length;
  const order = [...spines.slice(first), ...spines.slice(0, first)].slice(0, isShort ? 5 : 7);
  for (const [thickness, height, color] of order) {
    book(parts, [x, lowTop + height / 2, lowZ], [thickness, height, 0.15], color);
    x += thickness + 0.004;
  }
  parts.add(
    'room',
    block([0.03, 0.22, 0.15], [x + 0.035, lowTop + 0.11, lowZ], [0, 0, 0.22]),
    PALETTE.linen,
  );
  // Upper board: folded blankets and a trailing plant.
  for (const [i, color] of [PALETTE.ink, PALETTE.linen, PALETTE.wool].entries())
    parts.add(
      'room',
      block([0.32, 0.05, 0.17], [left + 0.29, highTop + 0.027 + i * 0.05, highZ]),
      color,
    );
  if (isShort) return;
  for (const [i, color] of [PALETTE.linen, PALETTE.clay].entries())
    jar(parts, -1.76 + i * 0.12, lowTop, lowZ - 0.01, 0.16 - i * 0.02, color);
  mug(parts, -1.42, lowTop, lowZ + 0.01, PALETTE.linen);
  mug(parts, -1.31, lowTop, lowZ, PALETTE.wool);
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

/** The tall end: a berth that hangs in straps, a ladder, and the sleeping loft above. */
function addBunk(parts: PartBin, traits: Traits): void {
  const [x, z] = [-3.15, -0.85];
  const board = FLOOR_METERS + 0.32;
  parts.add('room', block([1.32, 0.05, 0.97], [x, board, z]), BIRCH);
  // Its straps run up to the beam of the loft. By day the berth folds against the wall.
  for (const [dx, lean] of [
    [0.6, -0.33],
    [-0.5, 0],
  ] as const) {
    const low = from(x + dx, board - 0.03, z + 0.5);
    const path = [low, low.clone().setY(board + 0.05), from(x + dx + lean, 2.38, z + 0.5)];
    const outward = from(0, 0, 1);
    parts.add('room', webbing(path, [outward, outward, outward], 0.045, 0.007), PALETTE.webbing);
  }
  addMattress(parts, [1.3, 0.17, 0.96], [x, FLOOR_METERS + 0.425, z], PALETTE.linen);
  addCushion(
    parts,
    [0.36, 0.18, 0.6],
    [x - 0.42, FLOOR_METERS + 0.58, z],
    PALETTE.linen,
    [0, 0, 0.25],
  );
  const quilt = drape(
    [from(-3.42, FLOOR_METERS + 0.55, z + 0.512), from(-2.6, FLOOR_METERS + 0.55, z + 0.512)],
    from(0, 0, 1),
    0.3,
    3,
    0.012,
  );
  parts.add('room', quilt, traits.lowBlanket);
  addMattress(parts, [0.86, 0.12, 1.03], [-3.0, FLOOR_METERS + 0.485, z], traits.lowBlanket);

  const loft = 2.4;
  parts.add('room', block([1.36, 0.07, 2.3], [-3.58, loft, 0]), BIRCH);
  parts.add('room', block([0.05, 0.14, 2.3], [-2.93, loft + 0.05, 0]), PALETTE.woodDark);
  for (const rail of [-0.17, 0.17])
    parts.add(
      'room',
      rod(from(-2.45, FLOOR_METERS, 0.35 + rail), from(-2.92, loft + 0.5, 0.35 + rail), 0.021, 5),
      PALETTE.woodDark,
    );
  for (let rung = 1; rung < 8; rung += 1) {
    const u = rung / 8;
    const p = from(lerp(-2.45, -2.88, u), lerp(FLOOR_METERS, loft + 0.1, u), 0.35);
    parts.add('room', rod(p.clone().setZ(0.18), p.clone().setZ(0.52), 0.015, 4), BIRCH);
  }
  // Curtain, half drawn.
  parts.add(
    'room',
    drape([from(-2.62, 2.32, -1.42), from(-2.62, 2.32, -0.72)], from(1, 0, 0), 1.85, 5, 0.045),
    traits.curtain,
  );
  parts.add(
    'room',
    rod(from(-2.62, 2.33, -1.5), from(-2.62, 2.33, 0.1), 0.01, 4),
    PALETTE.woodDark,
  );
}

/**
 * The sleeping loft, seen from outside through the round window under the hood. From the ground one
 * looks up into it, so what tells of a bed is a pillow at the glass, a light, and what hangs above.
 */
function addLoft(house: House, bed: PartBin): void {
  const { parts, form, traits } = house;
  // The reveal of the window ends in this wall.
  addEndWall(house, form.fromEnd(LOFT_WINDOW.insideMeters + LOFT_REVEAL_METERS - 0.05), {
    y: LOFT_WINDOW.y,
    radius: LOFT_WINDOW.radius + 0.06,
  });
  addMattress(bed, [1.16, 0.17, 1.92], [-3.62, 2.52, 0], PALETTE.linen);
  // The blanket is tucked around the mattress and turned back near the pillow.
  addMattress(bed, [1.21, 0.12, 1.3], [-3.61, 2.57, -0.32], traits.blanket);
  addMattress(bed, [1.23, 0.05, 0.2], [-3.61, 2.625, 0.24], PALETTE.linen);
  addCushion(bed, [0.32, 0.16, 0.55], [-3.65, 2.67, 0.62], traits.lowBlanket);
  // One pillow leans at the window, where somebody watched the evening.
  addCushion(bed, [0.4, 0.17, 0.46], [-4.36, 2.98, -0.16], PALETTE.linen, [0, 0, 1.2]);
  const ledge = LOFT_WINDOW.y - LOFT_WINDOW.radius - 0.045;
  const inside = from(form.shiftAlong(form.fromEnd(LOFT_WINDOW.insideMeters + 0.17), ledge), 0, 0);
  pot(parts, inside.clone().add(from(0, ledge, 0.14)), 0.055, 0.09, PALETTE.clay);
  plant(parts, inside.clone().add(from(0, ledge + 0.08, 0.14)), {
    leaves: 8,
    height: 0.2,
    reach: 0.12,
    width: 0.022,
    droop: 0.03,
    seed: traits.seed,
  });
  addPaperPlanes(bed, from(-3.95, 3.45, 0), traits.seed);
  // The reading lamp hangs where one also sees it from the ground outside.
  if (traits.isHome) {
    const lamp = from(-3.6, 3.44, -0.06);
    bed.add('glow', new SphereGeometry(0.062, 10, 7).translate(...lamp.toArray()), PALETTE.linen);
    bed.add('room', rod(lamp.clone().setY(3.49), lamp.clone().setY(3.54), 0.024, 6), PALETTE.ink);
    bed.add('room', rod(lamp, lamp.clone().setY(4.6), 0.004, 5), PALETTE.ink);
  }
}

/** Three folded gliders on threads over the bed. They turn with every breath of air. */
function addPaperPlanes(parts: PartBin, at: Vector3, seed: number): void {
  for (const [i, [dx, dy, dz, color]] of (
    [
      [-0.05, 0.02, -0.26, PALETTE.linen],
      [0.1, 0.2, 0.02, PALETTE.wool],
      [-0.16, -0.1, 0.24, PALETTE.ink],
    ] as const
  ).entries()) {
    const nose = from(0, 0, 0.2);
    const wing = [
      [from(-0.13, 0.024, -0.14), nose],
      [from(-0.02, 0.008, -0.16), nose],
      [from(0, -0.06, -0.15), nose],
      [from(0.02, 0.008, -0.16), nose],
      [from(0.13, 0.024, -0.14), nose],
    ];
    const middle = at.clone().add(from(dx, dy, dz));
    parts.add(
      'room',
      place(gridSurface(wing.map((row) => row.map((p) => p.clone()))), middle, [
        0.12 * Math.sin(seed + i),
        seed + i * 2.1,
        0.18 * Math.cos(seed * 2 + i),
      ]),
      color,
    );
    parts.add('room', rod(middle, middle.clone().setY(4.4), 0.0025, 4), PALETTE.webbing);
  }
}

/** The deep reveal is a seat and a shelf. Things on it stand between the lamp and the ground. */
function addSill(parts: PartBin, traits: Traits): void {
  // Drawn for the window of the house, one meter and seventy-one above the ground.
  const y = 1.71 - 0.625 - 0.02;
  if (traits.sillPlant === 'broad') {
    pot(parts, from(-2.12, y, 1.86), 0.105, 0.17, PALETTE.clay);
    plant(parts, from(-2.12, y + 0.15, 1.86), {
      leaves: 15,
      height: 0.62,
      reach: 0.4,
      width: 0.05,
      droop: 0.2,
      seed: 0.4 + traits.seed,
    });
  } else if (traits.sillPlant === 'upright') {
    pot(parts, from(-2.08, y, 1.86), 0.115, 0.15, PALETTE.linen);
    uprightPlant(parts, from(-2.08, y + 0.12, 1.86), traits.seed);
  } else {
    // A box of herbs, cut and grown again.
    parts.add('room', block([0.62, 0.12, 0.17], [-1.98, y + 0.06, 1.87], [0, 0, 0]), BIRCH);
    parts.add('room', block([0.58, 0.01, 0.13], [-1.98, y + 0.121, 1.87]), PALETTE.woodDark);
    for (const [i, dx] of [-0.21, 0, 0.21].entries())
      plant(parts, from(-1.98 + dx, y + 0.115, 1.87), {
        leaves: 11 + i,
        height: 0.17 + 0.09 * ((traits.seed * (i + 1)) % 1),
        reach: 0.11,
        width: 0.017 + 0.004 * i,
        droop: 0.03,
        seed: traits.seed + i * 1.7,
      });
  }
  if (traits.sillPlant !== 'herbs') {
    const small = traits.sillPlant === 'broad' ? PALETTE.linen : PALETTE.clay;
    pot(parts, from(-1.78, y, 1.93), 0.055, 0.085, small);
    plant(parts, from(-1.78, y + 0.075, 1.93), {
      leaves: 9,
      height: 0.16,
      reach: 0.11,
      width: 0.02,
      droop: 0.03,
      seed: 2.2 + traits.seed,
    });
  }
  addCushion(parts, [0.62, 0.14, 0.46], [-0.76, y + 0.06, 1.84], traits.cushion, [0, 0, 0], true);
  addCushion(parts, [0.4, 0.13, 0.38], [-0.5, y + 0.25, 1.82], PALETTE.linen, [0, 0, 1.15], true);
  if (traits.sillThing === 'books') {
    book(parts, [-1.27, y + 0.018, 1.86], [0.2, 0.032, 0.15], PALETTE.ink, 0.3);
    book(parts, [-1.26, y + 0.046, 1.86], [0.17, 0.024, 0.13], PALETTE.linen, 0.1);
    mug(parts, -1.25, y + 0.058, 1.86, PALETTE.accent);
  } else if (traits.sillThing === 'radio') addRadio(parts, from(-1.3, y, 1.86));
  else {
    // Sprouts in cups, one more every week.
    for (const [i, dx] of [0, 0.13, 0.26].entries()) {
      const at = from(-1.42 + dx, y, 1.87 - 0.02 * i);
      pot(parts, at, 0.045, 0.07, i === 1 ? PALETTE.ink : PALETTE.linen);
      plant(parts, at.clone().setY(y + 0.06), {
        leaves: 5,
        height: 0.15 - 0.045 * i,
        reach: 0.045,
        width: 0.016,
        droop: 0,
        seed: traits.seed + i,
      });
    }
  }
}

/**
 * Cloth that glows with the light of the room behind it. Its faces look out of the window, but its
 * normals look into the room, so that the lamp shines through it.
 */
function litFromInside(geometry: BufferGeometry): BufferGeometry {
  const normals = geometry.getAttribute('normal');
  const isFacingOut = normals.getZ(0) > 0;
  if (!isFacingOut) {
    const index = geometry.index!;
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, second);
    }
  } else
    for (let i = 0; i < normals.count; i += 1)
      normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  return geometry;
}

/** A pleated blind, let down in part, or one curtain drawn to its side. */
function addWindowShade(parts: PartBin, window: Opening, traits: Traits): void {
  const { shadeKind: kind, shadeShare: share } = traits;
  if (kind === 'none') return;
  const { center, width, height } = window;
  const z = center.z - 0.1;
  const top = center.y + height / 2;
  if (kind === 'blind') {
    const drop = share * height;
    const pleats = Math.round(drop / 0.045);
    const rows = Array.from({ length: pleats + 1 }, (_, i) =>
      [-1, 1].map((side) =>
        from(
          center.x + side * (width / 2 + 0.05),
          top - (drop * i) / pleats,
          z + (i % 2 ? 0.012 : -0.012),
        ),
      ),
    );
    parts.add('room', litFromInside(gridSurface(rows)), (_position, _normal, index) =>
      shade(blend(traits.curtain, PALETTE.linen, 0.55), Math.floor(index / 2) % 2 ? 1 : 0.8),
    );
    parts.add('room', block([width - 0.05, 0.03, 0.035], [center.x, top - drop - 0.01, z]), BIRCH);
    return;
  }
  const side = kind === 'left' ? -1 : 1;
  const reach = width * share * 0.8;
  const edge = center.x + (side * width) / 2;
  const cloth = drape(
    [
      from(Math.min(edge, edge - side * reach), top, z),
      from(Math.max(edge, edge - side * reach), top, z),
    ],
    from(0, 0, 1),
    height,
    Math.max(2, Math.round(reach / 0.13)),
    0.028,
  );
  parts.add('room', litFromInside(cloth), traits.curtain);
}

/** Stiff leaves like blades, with pale edges, that stand up from one root. */
function uprightPlant(parts: PartBin, at: Vector3, seed: number): void {
  for (let leaf = 0; leaf < 9; leaf += 1) {
    const angle = leaf * 2.4 + seed;
    const height = 0.34 + 0.27 * ((leaf * 0.37 + seed) % 1);
    const [lean, half] = [0.05 + 0.07 * (leaf / 9), 0.024 + 0.006 * (leaf % 2)];
    const out = from(Math.cos(angle), 0, Math.sin(angle));
    const across = from(-Math.sin(angle + 0.5), 0, Math.cos(angle + 0.5));
    const rows = Array.from({ length: 6 }, (_, i) => {
      const v = i / 5;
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

/** A small receiver with a cloth front, a dial, and an antenna bent by many hands. */
function addRadio(parts: PartBin, at: Vector3): void {
  const { x, y, z } = at;
  const face = z + 0.048;
  parts.add('room', block([0.27, 0.15, 0.09], [x, y + 0.077, z], [0, 0, 0]), COOL);
  parts.add('room', block([0.13, 0.1, 0.012], [x - 0.045, y + 0.078, face - 0.002]), PALETTE.linen);
  for (const dy of [0.05, 0.106])
    parts.add(
      'room',
      rod(from(x + 0.078, y + dy, face - 0.006), from(x + 0.078, y + dy, face + 0.014), 0.017, 8),
      dy > 0.1 ? PALETTE.accent : PALETTE.fitting,
    );
  parts.add(
    'room',
    rod(from(x + 0.11, y + 0.14, z - 0.02), from(x + 0.19, y + 0.39, z - 0.05), 0.003, 4),
    PALETTE.steel,
  );
}

/** On the long wall between the kitchen and the crate everything hangs from one rail. */
function addWallRail(house: House, right: number, left: number): void {
  const { parts, form, traits } = house;
  const y = 1.98;
  const zAt = (x: number): number =>
    liningPoint(form, form.tAt(x, y), form.shareAt(form.tAt(x, y), y), -1).z + 0.1;
  const z = Math.max(zAt(left), zAt(right), zAt((left + right) / 2));
  parts.add('room', rod(from(left, y, z), from(right, y, z), 0.014, 6), BIRCH);
  for (const x of [left + 0.08, right - 0.08]) {
    const outward = from(0, 0, 1);
    parts.add(
      'room',
      webbing(
        [from(x, y - 0.02, z + 0.012), from(x, 2.6, z - 0.05)],
        [outward, outward],
        0.035,
        0.006,
      ),
      PALETTE.webbing,
    );
  }
  const towels: [number, number, number, Color][] = [
    [0.2, 0.34, 0.95, traits.curtain],
    [0.6, 0.24, 0.6, PALETTE.linen],
  ];
  for (const [dx, width, drop, color] of towels) {
    const start = left + dx;
    if (start + width > right - 0.1) continue;
    parts.add(
      'room',
      drape(
        [from(start, y + 0.016, z + 0.02), from(start + width, y + 0.016, z + 0.02)],
        from(0, 0, 1),
        drop,
        2,
        0.02,
      ),
      color,
    );
  }
}

export function addRoom(house: House, plan: RoomPlan): void {
  const { parts, form, traits } = house;
  stage('lining', () => addLining(house));
  const start = form.shiftAlong(form.fromCrate(0.395), 0);
  const length = start - form.shiftAlong(form.fromEnd(0.71), 0);
  stage('floor', () => {
    for (let plank = 0; plank < 7; plank += 1)
      parts.add(
        'room',
        slab(
          [length, 0.05, 0.45],
          [start - length / 2, FLOOR_METERS - 0.025, -1.37 + plank * 0.456],
          {
            hidden: ['bottom', 'front', 'back', 'left', 'right'],
          },
        ),
        shade(BIRCH, 0.6 + 0.08 * Math.sin(plank * 2.7)),
      );
  });
  addEndWall(house, form.fromCrate(0.395));
  addLanternFittings(house, plan);
  const living = new MovedBin(parts, plan.living);
  living.add('room', block([1.9, 0.014, 1.25], [-1.45, FLOOR_METERS + 0.006, 0.3]), PALETTE.ink);
  living.add(
    'room',
    block([1.72, 0.016, 1.07], [-1.45, FLOOR_METERS + 0.007, 0.3]),
    blend(PALETTE.linen, PALETTE.shell, 0.22),
  );
  addTable(living);
  // The shelves end clear of the round light.
  const shelfRight = Math.min(-1.06, form.porthole.center.x - 0.64 - plan.living);
  addKitchen(living, kitchenCrates(form), shelfRight, traits.seed);
  const bed = new MovedBin(parts, plan.bed);
  addBunk(bed, traits);
  addLoft(house, bed);
  if (form.window) addSill(new MovedBin(parts, plan.window), traits);
  for (const window of [form.window, form.smallWindow])
    if (window) addWindowShade(parts, window, traits);
  const kitchenRight = plan.living + KITCHEN.left + KITCHEN.pitch * kitchenCrates(form);
  // It only shows through the small window.
  if (form.smallWindow && start - kitchenRight > 1.2)
    addWallRail(house, Math.min(start - 0.35, kitchenRight + 1.7), kitchenRight + 0.35);
}
