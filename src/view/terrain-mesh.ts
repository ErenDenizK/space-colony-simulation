/**
 * One mesh for the whole planet, finest at the settlement.
 *
 * Rings around a focus grow at a constant ratio, so every triangle covers
 * about the same angle seen from the focus. Since a descent always ends at the
 * settlement, this mesh never has to change during one: there are no levels
 * of detail to switch, and so nothing that could pop or crack. A settlement
 * that moves gets a new mesh around its new place.
 *
 * The triangles are sorted into patches that share all corners. A patch that is
 * out of view can be left out, and no seam can open between two of them.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { LIE_STEPS, lieOf } from './afar.ts';
import { climateAt } from './look.ts';
import { drawnGround } from './drawn-ground.ts';
import { riversOf } from './rivers.ts';
import { BLOCK_CORNERS, FARTHEST_BLOCK, layScree, type FallenBlock } from './scree.ts';
import { directionFromSite, type SiteFrame, type Terrain, type Vector } from './terrain.ts';

export interface TerrainMeshData {
  /** Corners in each ring around the town. */
  segments: number;
  /** Positions relative to the settlement, in meters. */
  positions: Float32Array<ArrayBuffer>;
  normals: Int16Array<ArrayBuffer>;
  /** Rock, dune crest, soft patch, and openness to the sky, from 0 to 255. */
  ground: Uint8Array<ArrayBuffer>;
  /**
   * What lies on the rock, from 0 to 255: how deep (see `DEEPEST`), how coarse, and the number that
   * stays the same down a slope. The fourth value is how low the place lies (see `lieOf`), from 0 to
   * `LIE_STEPS`. 255 marks a fallen block. Its second value is the height above its foot, up to half
   * its size, and its third one is its chance.
   */
  cover: Uint8Array<ArrayBuffer>;
  /** Height above the sea in meters, cut off at 100. */
  sea: Float32Array<ArrayBuffer>;
  /** The part of the height that craters add, in meters. */
  holes: Float32Array<ArrayBuffer>;
  /** Two numbers for each corner of the rings, where a sea gets rain back. See `rivers.ts`. */
  rivers?: Uint8Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  patches: TerrainPatch[];
  /** The triangles for an eye far from the surf, over the same corners. See `shore-mesh.ts`. */
  farIndices?: Uint32Array<ArrayBuffer>;
  /** Where the surf has been cut: x, y, and z of places all over it. */
  surfPlaces?: Float32Array<ArrayBuffer>;
  /** What the sea can do to each corner. See `open-sea.ts`. */
  kinds?: Uint8Array;
  /** The fallen blocks that are part of the mesh. */
  blocks: readonly FallenBlock[];
}

/** A run of indices, and how many of them belong to each kind. */
export interface PatchCut {
  start: number;
  count: number;
  kinds: readonly [land: number, shore: number, surf: number, deep: number];
}

/** Neighboring triangles that are drawn or left out together. */
export interface TerrainPatch {
  /** First index of the patch, and how many follow. */
  start: number;
  count: number;
  /** Middle and radius of a ball around the patch, in meters. */
  center: [number, number, number];
  radius: number;
  /** How many of the indices belong to each kind, in the order of `open-sea.ts`. */
  kinds?: readonly [land: number, shore: number, surf: number, deep: number];
  /** Whether ice can show on its shore. See `ice-border.ts`. */
  freezes?: boolean;
  /** The same ground in fewer triangles, as a part of `farIndices`. Only where the surf has been cut. */
  far?: PatchCut;
}

/** Loose ground is stored from as far below 0 as above it, in meters. Below 0, rock stands out. */
export const DEEPEST = 8;

/** Patches from the middle outward, and around it. */
const PATCH_BANDS = 10;
const PATCH_SECTORS = 10;
/** So many patches are ground. Those after them are fallen blocks. */
export const GROUND_PATCHES = PATCH_BANDS * PATCH_SECTORS;

/** Distance between corners from which a cliff at the sea would show teeth, in meters. */
const COARSE = 7;

/** Land whose foot lies so many meters deep in the sea is wholly an island. */
const ISLAND = 80;

/** With a smaller share of its sky under clouds, a world has no rain that fills a river. */
const LEAST_CLOUD = 0.05;

/** Distance of the first ring from the focus, in meters. */
const FIRST_RING = 1.2;

/**
 * Smallest distance between two rings, in meters. The ground under a town has no detail finer than
 * 75 meters, and its light comes from the smooth map of the land, so closer rings show nothing.
 */
export const LEAST_STEP = 2;

export function buildTerrainMesh(
  terrain: Terrain,
  frame: SiteFrame,
  segments: number,
): TerrainMeshData {
  const R = terrain.look.radius;
  const ratio = 1 + (Math.PI * 2) / segments;
  const radii: number[] = [];
  for (let r = FIRST_RING; r < R * Math.PI * 0.985;) {
    radii.push(r);
    // Beyond a quarter of the way around, rings shrink again, so keep the step.
    r += Math.max(Math.min(r, R * 1.3) * (ratio - 1), LEAST_STEP);
  }
  const rings = radii.length;
  const scree = terrain.look.cloudWorld ? null : layScree(terrain, frame);
  const own = rings * segments + 2;
  const count = own + (scree ? scree.positions.length / 3 : 0);
  const positions = new Float32Array(count * 3);
  const heights = new Float32Array(count);
  // The same corners without craters. The shader knows the slopes of those better than triangles do.
  const smooth = new Float32Array(count * 3);
  const ground = new Uint8Array(count * 4);
  const cover = new Uint8Array(count * 4);
  const sea = new Float32Array(count);
  const holes = new Float32Array(count);
  // The same without mesas and volcanoes too. What lies on those lies around them as well. Otherwise each
  // top would be a sheet of dust with the cliff for a border, as on a map.
  const lands = new Float32Array(count);

  const place = (
    index: number,
    x: number,
    y: number,
    z: number,
    spacing: number,
    atWaterline = false,
  ): void => {
    // The site's frame has its origin at the settlement, so the center is far below.
    const direction = directionFromSite(frame, x, y - frame.distance, z);
    const s = terrain.sample(direction, spacing);
    if (atWaterline)
      Object.assign(s, {
        height: terrain.seaLevel - (terrain.bed?.map.ebb ?? 0),
        aboveSea: 0,
        crater: 0,
      });
    const distance = R + s.height;
    const length = Math.sqrt(x * x + y * y + z * z);
    positions[index * 3] = (x / length) * distance;
    positions[index * 3 + 1] = (y / length) * distance - frame.distance;
    positions[index * 3 + 2] = (z / length) * distance;
    smooth[index * 3] = (x / length) * (distance - s.crater);
    smooth[index * 3 + 1] = (y / length) * (distance - s.crater);
    smooth[index * 3 + 2] = (z / length) * (distance - s.crater);
    heights[index] = s.height - s.crater;
    holes[index] = s.crater;
    // An island that is nothing but a volcano has no land around it. Without this, it would count as the
    // floor of the sea up to its summit, the lowest of all. So the more of it stands in the sea, the more
    // its own height counts.
    const around = s.height - s.crater - s.raised;
    const above = terrain.seaLevel - around;
    lands[index] =
      s.aboveSea > 0 && above > 0
        ? terrain.seaLevel + 0.5 * s.aboveSea * smoothstep(0, ISLAND, above)
        : around;
    ground[index * 4] = Math.round(s.rock * 255);
    ground[index * 4 + 1] = Math.round(s.dune * 255);
    ground[index * 4 + 2] = Math.round(s.patch * 255);
    ground[index * 4 + 3] = 255;
    const deep = Math.max(-1, Math.min(1, s.deep / DEEPEST));
    cover[index * 4] = Math.round((deep * 0.5 + 0.5) * 255);
    cover[index * 4 + 1] = Math.round(s.coarse * 255);
    cover[index * 4 + 2] = Math.round(s.fall * 255);
    sea[index] = Math.min(s.aboveSea, 100);
  };

  /** Direction of a corner from the planet's center, in the frame of the site. */
  const corner = (i: number, j: number): Vector => {
    const angle = radii[i]! / R;
    // Every other ring turns by half a step, which keeps triangles even.
    const turn = ((j + (i % 2) * 0.5) / segments) * Math.PI * 2;
    return [Math.sin(angle) * Math.cos(turn), Math.cos(angle), Math.sin(angle) * Math.sin(turn)];
  };
  const spacingOf = (i: number): number => Math.max(radii[i]! * (ratio - 1), 0.5);
  place(0, 0, 1, 0, 1);
  for (let i = 0; i < rings; i += 1)
    for (let j = 0; j < segments; j += 1)
      place(1 + i * segments + j, ...corner(i, j), spacingOf(i));
  const last = own - 1;
  place(last, 0, -1, 0, 400);

  // A coarse triangle that reaches from the water up to the edge of a cliff looks like a tooth. So the
  // corner that is nearer to the waterline moves onto it, and the cliff stands in the sea in one line.
  if (terrain.look.sea.kind !== 'none') {
    const before = sea.slice();
    for (let i = 1; i < rings - 1; i += 1) {
      const spacing = spacingOf(i);
      if (spacing < COARSE) continue;
      const side = i % 2 === 0 ? -1 : 1;
      for (let j = 0; j < segments; j += 1) {
        const wet = before[1 + i * segments + j]! < 0;
        const here = corner(i, j);
        /** Share of the way to a neighbor at which the ground crosses the waterline. */
        let nearest = 0.5;
        let onLine: Vector | null = null;
        for (const [ring, turn] of [
          [i, j - 1],
          [i, j + 1],
          [i - 1, j],
          [i - 1, j + side],
          [i + 1, j],
          [i + 1, j + side],
        ] as const) {
          const other = (turn + segments) % segments;
          if (before[1 + ring * segments + other]! < 0 === wet) continue;
          const there = corner(ring, other);
          const at = (share: number): Vector => [
            lerp(here[0], there[0], share),
            lerp(here[1], there[1], share),
            lerp(here[2], there[2], share),
          ];
          const wetAt = (share: number): boolean => {
            const [x, y, z] = at(share);
            return (
              terrain.sample(directionFromSite(frame, x, y - frame.distance, z), spacing).aboveSea <
              0
            );
          };
          if (wetAt(nearest) === wet) continue;
          let from = 0;
          for (let step = 0; step < 4; step += 1) {
            const middle = (from + nearest) / 2;
            if (wetAt(middle) === wet) from = middle;
            else nearest = middle;
          }
          onLine = at(nearest);
        }
        if (!onLine) continue;
        const index = 1 + i * segments + j;
        place(index, ...onLine, spacing, true);
      }
    }
  }

  // Openness: how much of the sky the surrounding ground leaves free.
  for (let i = 0; i < rings; i += 1) {
    const spacing = Math.max(radii[i]! * (ratio - 1), LEAST_STEP);
    for (let j = 0; j < segments; j += 1) {
      const index = 1 + i * segments + j;
      const own = heights[index]!;
      let blocked = 0;
      for (const reach of [2, 5, 12]) {
        const across = reach * spacing;
        const inner = Math.max(0, i - reach);
        const outer = Math.min(rings - 1, i + reach);
        const left = (j + segments - reach) % segments;
        const right = (j + reach) % segments;
        blocked +=
          Math.max(0, (heights[1 + inner * segments + j]! - own) / across) +
          Math.max(0, (heights[1 + outer * segments + j]! - own) / across) +
          Math.max(0, (heights[1 + i * segments + left]! - own) / across) +
          Math.max(0, (heights[1 + i * segments + right]! - own) / across);
      }
      ground[index * 4 + 3] = Math.round(255 / (1 + blocked * 0.16));
    }
  }

  if (!terrain.look.cloudWorld) {
    const isLand = (index: number): boolean => sea[index]! > 0;
    const lie = lieOf({ radii, segments, planet: R, heights: lands, isLand });
    for (const [index, low] of lie.entries()) cover[index * 4 + 3] = Math.round(low * LIE_STEPS);
    // The far end of the planet is a corner of its own, which lies as low as the ring around it.
    let around = 0;
    for (let j = 1; j <= segments; j += 1) around += lie[last - j]! / segments;
    cover[last * 4 + 3] = Math.round(around * LIE_STEPS);
  }

  const indices = new Uint32Array(
    (rings - 1) * segments * 6 + segments * 6 + (scree?.indices.length ?? 0),
  );
  let cursor = 0;
  const triangle = (a: number, b: number, c: number): void => {
    indices[cursor] = a;
    indices[cursor + 1] = b;
    indices[cursor + 2] = c;
    cursor += 3;
  };
  const outerRing = 1 + (rings - 1) * segments;
  const patches: TerrainPatch[] = [];
  for (let band = 0; band < PATCH_BANDS; band += 1) {
    const firstRing = Math.round(((rings - 1) * band) / PATCH_BANDS);
    const endRing = Math.round(((rings - 1) * (band + 1)) / PATCH_BANDS);
    for (let sector = 0; sector < PATCH_SECTORS; sector += 1) {
      const from = Math.round((segments * sector) / PATCH_SECTORS);
      const to = Math.round((segments * (sector + 1)) / PATCH_SECTORS);
      const start = cursor;
      if (band === 0)
        for (let j = from; j < to; j += 1) triangle(0, 1 + ((j + 1) % segments), 1 + j);
      for (let i = firstRing; i < endRing; i += 1) {
        for (let j = from; j < to; j += 1) {
          const next = (j + 1) % segments;
          const a = 1 + i * segments + j;
          const b = 1 + i * segments + next;
          const c = 1 + (i + 1) * segments + j;
          const d = 1 + (i + 1) * segments + next;
          if (i % 2 === 0) {
            triangle(a, b, c);
            triangle(b, d, c);
          } else {
            triangle(a, b, d);
            triangle(a, d, c);
          }
        }
      }
      if (band === PATCH_BANDS - 1)
        for (let j = from; j < to; j += 1)
          triangle(last, outerRing + j, outerRing + ((j + 1) % segments));
      patches.push({
        start,
        count: cursor - start,
        ...ballAround(positions, indices, start, cursor),
      });
    }
  }

  const { look } = terrain;
  const rivers =
    look.sea.kind !== 'none' && !look.landless && look.cloud.coverage > LEAST_CLOUD
      ? riversOf({
          ...{ radii, segments, planet: R, heights: lands, sea },
          rain: (i, j) => {
            const [x, y, z] = corner(i, j);
            const along = x * frame.east[1] + y * frame.up[1] + z * frame.south[1];
            return 1 - climateAt(look.climate.ice, along);
          },
        })
      : null;

  const normals = smoothNormals(smooth, indices);
  if (scree) {
    // Far from the town, the triangles cut off the rims of craters and the edges of walls. A block
    // that stood on the exact ground would hang in the sky there.
    const drawn = drawnGround({ positions, segments }, FARTHEST_BLOCK);
    positions.set(scree.positions, own * 3);
    for (const [i, { x, z }] of scree.blocks.entries()) {
      const ground = drawn(x, z);
      for (let k = 0; k < BLOCK_CORNERS; k += 1)
        positions[(own + i * BLOCK_CORNERS + k) * 3 + 1]! += ground;
    }
    normals.set(
      scree.normals.map((value) => Math.round(value * 32767)),
      own * 3,
    );
    for (const [i, shade] of scree.shades.entries()) {
      ground.set([0, 0, 0, 255], (own + i) * 4);
      // How high it is above the foot of its block, up to half its size.
      const above = Math.round(clamp(scree.above[i]! * 2, 0, 1) * 255);
      cover.set([255, above, Math.round(shade * 255), 255], (own + i) * 4);
      sea[own + i] = 100;
      holes[own + i] = scree.holes[i]!;
    }
    indices.set(
      scree.indices.map((index) => own + index),
      cursor,
    );
    for (const [i, from] of scree.starts.entries()) {
      const to = scree.starts[i + 1] ?? scree.indices.length;
      if (to === from) continue;
      const start = cursor + from;
      patches.push({
        start,
        count: to - from,
        ...ballAround(positions, indices, start, cursor + to),
      });
    }
  }
  return {
    segments,
    positions,
    normals,
    ground,
    cover,
    sea,
    holes,
    ...(rivers && { rivers }),
    indices,
    patches,
    blocks: scree?.blocks ?? [],
  };
}

function ballAround(
  positions: Float32Array,
  indices: Uint32Array,
  start: number,
  end: number,
): Pick<TerrainPatch, 'center' | 'radius'> {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = start; i < end; i += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = positions[indices[i]! * 3 + axis]!;
      if (value < low[axis]!) low[axis] = value;
      if (value > high[axis]!) high[axis] = value;
    }
  }
  const center = low.map((value, axis) => (value + high[axis]!) / 2) as [number, number, number];
  let radius = 0;
  for (let i = start; i < end; i += 1) {
    const at = indices[i]! * 3;
    radius = Math.max(
      radius,
      Math.hypot(
        positions[at]! - center[0],
        positions[at + 1]! - center[1],
        positions[at + 2]! - center[2],
      ),
    );
  }
  return { center, radius };
}

function smoothNormals(positions: Float32Array, indices: Uint32Array): Int16Array<ArrayBuffer> {
  const sums = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3;
    const b = indices[i + 1]! * 3;
    const c = indices[i + 2]! * 3;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      sums[v] = sums[v]! + nx;
      sums[v + 1] = sums[v + 1]! + ny;
      sums[v + 2] = sums[v + 2]! + nz;
    }
  }
  const normals = new Int16Array(positions.length);
  for (let i = 0; i < sums.length; i += 3) {
    const x = sums[i]!;
    const y = sums[i + 1]!;
    const z = sums[i + 2]!;
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    normals[i] = Math.round((x / length) * 32767);
    normals[i + 1] = Math.round((y / length) * 32767);
    normals[i + 2] = Math.round((z / length) * 32767);
  }
  return normals;
}
