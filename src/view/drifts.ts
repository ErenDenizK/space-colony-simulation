/**
 * Sand, snow, and dust that lie against whatever stands on the ground.
 *
 * Wind drops what it carries behind a house and scours the ground in front of it. Without wind,
 * people throw soil against their walls. Either way a wall never meets the ground in a bare line,
 * and a doorstep stays free, because somebody sweeps it.
 */

import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';
import type { ObjectMesh, ObjectModel } from './objects/model.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';
import type { WorldData } from './world.ts';

/** Distance between two corners, and how far a drift can reach from a wall, in meters. */
const CELL = 0.42;
const REACH = 4.6;
/** Marks corners of a drift for the shader of the ground, which knows its own height above the sea. */
const DRIFT = 1000;
/** Kinds that hang in the air or lie flat gather nothing. */
const BARE = new Set([
  'lifting-envelope',
  'platform',
  'gangway',
  'person',
  'bench',
  'sitter',
  'pennant',
  'stone',
  'walker',
  'rover',
  'landing-pad',
  'landing-ship',
  'spoil-heap',
  'solar-field',
]);

interface Outline {
  nx: number;
  nz: number;
  /** Place of the first corner, in the space of the object. */
  x: number;
  z: number;
  /** Way from the nearest wall, in meters, and its length. Inside, the length is 0. */
  fromX: Float32Array;
  fromZ: Float32Array;
  away: Float32Array;
  /** Distance to the nearest step or deck. */
  swept: Float32Array;
}

const outlines = new WeakMap<ObjectMesh, Outline>();

/** Finds the foot of the walls: whatever is solid between the knees and the shoulders. */
function outlineOf(model: ObjectModel, mesh: ObjectMesh): Outline {
  const known = outlines.get(mesh);
  if (known) return known;
  const nx = Math.ceil((model.width + 2 * REACH) / CELL) + 1;
  const nz = Math.ceil((model.depth + 2 * REACH) / CELL) + 1;
  const x = (-(nx - 1) / 2) * CELL;
  const z = (-(nz - 1) / 2) * CELL;
  const wall = new Uint8Array(nx * nz);
  const low = new Uint8Array(nx * nz);
  const at = mesh.geometry.getAttribute('position').array;
  const index = mesh.geometry.getIndex()!.array;
  const solid = mesh.geometry.groups.find(({ materialIndex }) => materialIndex === 0);
  const end = solid ? solid.start + solid.count : index.length;
  for (let i = solid?.start ?? 0; i < end; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const lowest = Math.min(at[a + 1]!, at[b + 1]!, at[c + 1]!);
    if (lowest > 1.3) continue;
    const side = Math.max(
      Math.hypot(at[a]! - at[b]!, at[a + 1]! - at[b + 1]!, at[a + 2]! - at[b + 2]!),
      Math.hypot(at[a]! - at[c]!, at[a + 1]! - at[c + 1]!, at[a + 2]! - at[c + 2]!),
    );
    const steps = Math.min(48, Math.ceil(side / 0.2) + 1);
    for (let u = 0; u <= steps; u += 1)
      for (let v = 0; v <= steps - u; v += 1) {
        const p = u / steps;
        const q = v / steps;
        const r = 1 - p - q;
        const y = at[a + 1]! * r + at[b + 1]! * p + at[c + 1]! * q;
        if (y < -0.3 || y > 1.3) continue;
        const cx = Math.round((at[a]! * r + at[b]! * p + at[c]! * q - x) / CELL);
        const cz = Math.round((at[a + 2]! * r + at[b + 2]! * p + at[c + 2]! * q - z) / CELL);
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
        if (y > 0.55) wall[cz * nx + cx] = 1;
        else if (y > 0.12) low[cz * nx + cx] = 1;
      }
  }
  fillInside(wall, nx, nz);
  const count = nx * nz;
  const outline: Outline = {
    nx,
    nz,
    x,
    z,
    fromX: new Float32Array(count),
    fromZ: new Float32Array(count),
    away: new Float32Array(count).fill(99),
    swept: new Float32Array(count).fill(99),
  };
  const walls: number[] = [];
  const decks: number[] = [];
  for (let i = 0; i < count; i += 1) {
    if (wall[i]) walls.push(i);
    else if (low[i]) decks.push(i);
  }
  const most = Math.ceil(REACH / CELL) + 1;
  const nearest = (
    cells: readonly number[],
    each: (i: number, dx: number, dz: number, d: number) => void,
  ): void => {
    for (const cell of cells) {
      const cx = cell % nx;
      const cz = (cell - cx) / nx;
      for (let k = Math.max(0, cz - most); k <= Math.min(nz - 1, cz + most); k += 1)
        for (let i = Math.max(0, cx - most); i <= Math.min(nx - 1, cx + most); i += 1) {
          const dx = (i - cx) * CELL;
          const dz = (k - cz) * CELL;
          each(k * nx + i, dx, dz, Math.hypot(dx, dz));
        }
    }
  };
  nearest(walls, (i, dx, dz, d) => {
    if (d >= outline.away[i]!) return;
    outline.away[i] = d;
    outline.fromX[i] = dx;
    outline.fromZ[i] = dz;
  });
  // A bag at the foot of a wall is low as well, but only a deck sticks out far enough to walk on.
  nearest(
    decks.filter((i) => outline.away[i]! > 1),
    (i, _dx, _dz, d) => {
      outline.swept[i] = Math.min(outline.swept[i]!, d);
    },
  );
  outlines.set(mesh, outline);
  return outline;
}

/** Marks everything that cannot be reached from the edge. */
function fillInside(wall: Uint8Array, nx: number, nz: number): void {
  const open = new Uint8Array(nx * nz);
  const queue = [0];
  open[0] = 1;
  while (queue.length > 0) {
    const cell = queue.pop()!;
    const x = cell % nx;
    for (const next of [x > 0 ? cell - 1 : -1, x < nx - 1 ? cell + 1 : -1, cell - nx, cell + nx]) {
      if (next < 0 || next >= nx * nz || open[next] || wall[next]) continue;
      open[next] = 1;
      queue.push(next);
    }
  }
  for (let i = 0; i < wall.length; i += 1) if (!open[i]) wall[i] = 1;
}

/** Height of the ground as the shaders see it. */
function layHeight({ lay }: WorldData, x: number, z: number): number {
  if (!lay) return 0;
  const { values, size, half } = lay;
  const at = (value: number): number =>
    clamp((value / half / 2 + 0.5) * size - 0.5, 0, size - 1.001);
  const [u, v] = [at(x), at(z)];
  const [i, k] = [Math.floor(u), Math.floor(v)];
  const read = (a: number, b: number): number => values[(b * size + a) * 2]!;
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  return mix(
    mix(read(i, k), read(i + 1, k), u - i),
    mix(read(i, k + 1), read(i + 1, k + 1), u - i),
    v - k,
  );
}

/** How high the ground lies against a wall, in meters, and how far wind draws it out behind. */
export function bankOf(footing: Footing): { height: number; tail: number } {
  const { snow, crusted, loose, wet, windReach, sinkMillimeters } = footing;
  const moved = smoothstep(0.5, 2, windReach) * loose * (1 - wet);
  const deep = smoothstep(30, 250, sinkMillimeters);
  return {
    height: clamp(0.1 + 0.2 * snow + 0.13 * deep + 0.24 * moved * (1 - snow), 0.08, 0.45),
    tail: 0.45 + 2.1 * Math.max(moved, 0.75 * snow * smoothstep(0.3, 1, windReach) + 0.3 * crusted),
  };
}

/** One mesh with the drifts of a whole settlement, or null while no object has arrived. */
export function buildDrifts(
  world: WorldData,
  placements: readonly Placement[],
): BufferGeometry | null {
  if (!world.lay) return null;
  const { height: bank, tail } = bankOf(world.surface.footing);
  const [windX, windZ] = [Math.sin(world.surface.wind), Math.cos(world.surface.wind)];
  const windy = smoothstep(0.5, 1.2, tail);
  const positions: number[] = [];
  const normals: number[] = [];
  const ground: number[] = [];
  const indices: number[] = [];
  let reach = 0;
  placements.forEach((p, row) => {
    if (BARE.has(p.kind) || Math.max(Math.abs(p.x), Math.abs(p.z)) > world.lay!.half * 0.9) return;
    const model = objectModel(p.kind, p.variant);
    const mesh = model.levels.find((level) => level.mesh)?.mesh;
    if (!mesh) return;
    const { nx, nz, x, z, fromX, fromZ, away, swept } = outlineOf(model, mesh);
    const random = new RandomStream('drift', row);
    const phase = random.between(0, 50);
    const much = random.between(0.8, 1.2) * bank;
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const [wx, wz] = [c * windX - s * windZ, s * windX + c * windZ];
    const heights = new Float32Array(nx * nz);
    for (let i = 0; i < heights.length; i += 1) {
      const d = away[i]! * 1;
      if (d > REACH) continue;
      const out = Math.max(d, 1e-3);
      const lee = d > 0 ? (fromX[i]! * wx + fromZ[i]! * wz) / out : 0;
      const u = x + (i % nx) * CELL;
      const v = z + Math.floor(i / nx) * CELL;
      const lump =
        0.8 +
        0.28 * Math.sin(u * 0.9 + phase) * Math.cos(v * 1.1 - phase) +
        0.14 * Math.sin(u * 2.3 - v * 1.7 + phase);
      const behind = Math.max(lee, 0);
      const before = Math.max(-lee, 0) * windy;
      const length = 0.5 + tail * behind * behind;
      let h =
        much *
        lump *
        (0.62 + 0.5 * behind * windy - 0.38 * before) *
        Math.exp(-Math.pow(d / length, 1.3));
      h += much * 0.42 * before * lump * Math.exp(-Math.pow((d - 1.5) / 0.55, 2));
      h *= 0.12 + 0.88 * smoothstep(0.2, 1.7, swept[i]!);
      heights[i] = h;
    }
    const first = positions.length / 3;
    const corner = new Int32Array(nx * nz).fill(-1);
    const cornerAt = (i: number): number => {
      if (corner[i]! >= 0) return corner[i]!;
      const a = i % nx;
      const b = Math.floor(i / nx);
      const [u, v] = [x + a * CELL, z + b * CELL];
      const px = p.x + p.scale * (c * u + s * v);
      const pz = p.z + p.scale * (-s * u + c * v);
      const h = heights[i]!;
      const slopeX =
        (heights[Math.min(a + 1, nx - 1) + b * nx]! - heights[Math.max(a - 1, 0) + b * nx]!) /
        (2 * CELL);
      const slopeZ =
        (heights[a + Math.min(b + 1, nz - 1) * nx]! - heights[a + Math.max(b - 1, 0) * nx]!) /
        (2 * CELL);
      const fade = smoothstep(0.004, 0.03, h);
      const n = new Vector3(
        -(c * slopeX + s * slopeZ) * fade,
        1,
        -(-s * slopeX + c * slopeZ) * fade,
      ).normalize();
      positions.push(px, layHeight(world, px, pz) + h - 0.07 * (1 - smoothstep(0, 0.035, h)), pz);
      normals.push(n.x, n.y, n.z);
      // Close to a wall, half of the sky is hidden behind it.
      const open = 0.38 + 0.62 * smoothstep(-0.1, 1.5, away[i]!);
      ground.push(0, 0, clamp(world.soil[0] + world.soil[1] * px + world.soil[2] * pz, 0, 1), open);
      reach = Math.max(reach, Math.hypot(px, pz));
      corner[i] = positions.length / 3 - 1;
      return corner[i]!;
    };
    for (let b = 0; b + 1 < nz; b += 1)
      for (let a = 0; a + 1 < nx; a += 1) {
        const i = b * nx + a;
        const four = [i, i + 1, i + nx, i + nx + 1] as const;
        if (four.every((k) => heights[k]! < 0.006) || four.every((k) => away[k]! === 0)) continue;
        const [k0, k1, k2, k3] = four.map(cornerAt) as [number, number, number, number];
        indices.push(k0, k2, k1, k1, k2, k3);
      }
    if (positions.length / 3 === first) return;
  });
  if (indices.length === 0) return null;
  const geometry = new BufferGeometry();
  const count = positions.length / 3;
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  geometry.setAttribute(
    'normal',
    new BufferAttribute(
      Int16Array.from(normals, (n) => Math.round(n * 32767)),
      3,
      true,
    ),
  );
  geometry.setAttribute(
    'ground',
    new BufferAttribute(
      Uint8Array.from(ground, (g) => Math.round(g * 255)),
      4,
      true,
    ),
  );
  geometry.setAttribute('sea', new BufferAttribute(new Float32Array(count).fill(DRIFT), 1));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1));
  geometry.boundingSphere = new Sphere(new Vector3(), reach + 60);
  return geometry;
}
