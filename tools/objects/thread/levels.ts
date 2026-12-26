/** Simpler versions of a mesh, each with a known greatest distance from the first one. */

import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Matrix4 } from 'three';
import { posed } from './joints.ts';
import { FINISH, isOutdoors } from '../../../src/view/objects/model.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** How much a change of direction, color, light, or surface counts, next to a change of place. */
const WEIGHTS = { facing: 0.16, color: 0.3, open: 0.12, spill: 0.1 };

const LOOKS = 8;
/** How much a change of place in another pose counts, and in how many poses at most. */
const POSED_WEIGHT = 0.7;
const MOST_POSES = 4;

/** Joins corners that are the same in everything. The simplifier needs that to see surfaces. */
export function welded({ corners, indices }: RawMesh): RawMesh {
  const found = new Map<string, number>();
  const kept: number[] = [];
  const renamed = new Uint32Array(indices.length);
  const names = new Map<number, number>();
  indices.forEach((corner, i) => {
    let name = names.get(corner);
    if (name === undefined) {
      const at = corner * STRIDE;
      const key = Array.from(corners.subarray(at, at + STRIDE), (value, k) =>
        Math.round(value * (k < AT.facing ? 20000 : k < AT.color ? 60 : 400)),
      ).join();
      name = found.get(key);
      if (name === undefined) {
        name = kept.length;
        kept.push(corner);
        found.set(key, name);
      }
      names.set(corner, name);
    }
    renamed[i] = name;
  });
  return { corners: pick(corners, kept), indices: withoutSlivers(renamed) };
}

function pick(corners: Float32Array, kept: readonly number[]): Float32Array {
  const out = new Float32Array(kept.length * STRIDE);
  kept.forEach((corner, i) =>
    out.set(corners.subarray(corner * STRIDE, (corner + 1) * STRIDE), i * STRIDE),
  );
  return out;
}

function withoutSlivers(indices: Uint32Array): Uint32Array {
  const out: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

/** Drops corners that no triangle uses, and puts the others in the order of their use. */
export function compacted({ corners, indices }: RawMesh): RawMesh {
  const names = new Map<number, number>();
  const kept: number[] = [];
  const renamed = indices.map((corner) => {
    let name = names.get(corner);
    if (name === undefined) {
      name = kept.length;
      names.set(corner, name);
      kept.push(corner);
    }
    return name;
  });
  return { corners: pick(corners, kept), indices: renamed };
}

export function joined(meshes: readonly RawMesh[]): RawMesh {
  const corners = new Float32Array(meshes.reduce((sum, mesh) => sum + mesh.corners.length, 0));
  const indices = new Uint32Array(meshes.reduce((sum, mesh) => sum + mesh.indices.length, 0));
  let corner = 0;
  let index = 0;
  for (const mesh of meshes) {
    corners.set(mesh.corners, corner);
    const first = corner / STRIDE;
    mesh.indices.forEach((value, i) => (indices[index + i] = value + first));
    corner += mesh.corners.length;
    index += mesh.indices.length;
  }
  return { corners, indices };
}

/**
 * What all of a triangle is, and what the picture reads from one of its corners only: the finish,
 * and the room or lamp where there is one.
 */
export function kindAt(corners: Float32Array, corner: number): number {
  const finish = corners[corner * STRIDE + AT.finish]!;
  return isOutdoors(finish) ? finish : finish + 16 * (1 + corners[corner * STRIDE + AT.slot]!);
}

/** Lamps, walls that light shines through, and glass. */
const isLight = (finish: number): boolean =>
  finish === FINISH.lamp || finish === FINISH.membrane || finish === FINISH.film;

/** Square meters of each kind of lights in a mesh. */
export function lightsIn({ corners, indices }: RawMesh): Map<number, number> {
  const areas = new Map<number, number>();
  for (let i = 0; i < indices.length; i += 3) {
    if (!isLight(corners[indices[i]! * STRIDE + AT.finish]!)) continue;
    const kind = kindAt(corners, indices[i]!);
    const area = areaOf({ corners, indices: indices.subarray(i, i + 3) });
    areas.set(kind, (areas.get(kind) ?? 0) + area);
  }
  return areas;
}

/** Below this error, hard edges stay as they are, in meters. */
const HARD_EDGES = 0.01;
/** Shares of its width that a light may lose. The first that leaves enough of its light is taken. */
const LIGHT_SHARES = [0.25, 0.1, 0.04];

/**
 * Leaves out all that would change the outline by less than `error` meters. A skin that bends keeps
 * its outline in `poses` too.
 *
 * A lamp or a pane is small, but it is what the eye finds first by night. So each of them is made
 * plainer on its own, and only as far as its light allows. All lights of a kind go once they are
 * smaller than a pixel together. `lights` has their size in the whole object, as `lightsIn` says.
 */
export function simplified(
  mesh: RawMesh,
  error: number,
  poses: readonly (readonly Matrix4[])[] = [],
  lights: ReadonlyMap<number, number> = lightsIn(mesh),
): RawMesh {
  if (error < HARD_EDGES) return reduced(mesh, error, poses);
  const { rest, pieces } = apart(mesh);
  if (pieces.length === 0) return reduced(mesh, error, poses);
  const blocks = new Map<number, RawMesh[]>();
  const kept: RawMesh[] = [];
  for (const one of pieces) {
    const kind = kindAt(one.corners, 0);
    if ((lights.get(kind) ?? 0) < error ** 2) continue;
    if (one.corners[AT.finish] === FINISH.membrane && widthOf(one) < error)
      blocks.set(kind, [...(blocks.get(kind) ?? []), one]);
    else kept.push(reducedLight(one, error, poses));
  }
  return joined([reduced(rest, error, poses), ...kept, ...[...blocks.values()].map((one) => merged(one, error))]);
}

/** A thin wall that glows on both sides may become one face, and lose some of its edges. */
const LEAST_LEFT = 0.45;

const widthOf = (mesh: RawMesh): number => sidesOf(mesh).sort((a, b) => b - a)[1]!;

/** One lamp or pane by itself. The simplifier would fold the small ones flat until nothing is left. */
function reducedLight(
  light: RawMesh,
  error: number,
  poses: readonly (readonly Matrix4[])[],
): RawMesh {
  const width = widthOf(light);
  const strips = width < error / 2 ? crossed(light) : null;
  if (strips && strips.indices.length < light.indices.length) return strips;
  for (const share of LIGHT_SHARES) {
    const left = reduced(light, Math.min(error, width * share), poses, false);
    if (areaOf(left) >= LEAST_LEFT * areaOf(light)) return left;
  }
  return light;
}

/** Whatever fills a box up to this share of its sides is one, and no ring or slanted tube. */
const BOX_SHARE = 0.7;

/** Two strips along the middle of a lamp that is a box or a tube, or null for other shapes. */
function crossed(light: RawMesh): RawMesh | null {
  const { corners } = light;
  const sides = sidesOf(light);
  const [a, b, c] = sides as [number, number, number];
  if (areaOf(light) < BOX_SHARE * 2 * (a * b + b * c + c * a)) return null;
  const long = sides.indexOf(Math.max(...sides));
  const low = [0, 1, 2].map((k) => {
    let least = Infinity;
    for (let i = k; i < corners.length; i += STRIDE) least = Math.min(least, corners[i]!);
    return least;
  });
  const out: number[] = [];
  for (const wide of [0, 1, 2].filter((k) => k !== long)) {
    const thin = 3 - long - wide;
    for (const [along, across] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ] as const) {
      const at = out.length;
      out.push(...corners.subarray(0, STRIDE));
      out[at + long] = low[long]! + along * sides[long]!;
      out[at + wide] = low[wide]! + across * sides[wide]!;
      out[at + thin] = low[thin]! + 0.5 * sides[thin]!;
      for (let k = 0; k < 3; k += 1) out[at + AT.facing + k] = k === thin ? 1 : 0;
    }
  }
  return {
    corners: Float32Array.from(out),
    indices: Uint32Array.from([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
  };
}

/** A wall out of many bright blocks, once nobody can tell one block from the next. */
function merged(blocks: readonly RawMesh[], error: number): RawMesh {
  const { corners, indices } = joined(blocks);
  const places = placesOf(corners);
  const scale = MeshoptSimplifier.getScale(places, 3);
  const least = LEAST_LEFT * areaOf({ corners, indices });
  for (const share of [1, 0.7, 0.5, 0.35, 0.25]) {
    const [left] = MeshoptSimplifier.simplifySloppy(indices, places, 3, null, 0, (error * share) / scale);
    if (areaOf({ corners, indices: left }) >= least) return compacted({ corners, indices: left });
  }
  return joined(blocks.map((one) => reducedLight(one, error, [])));
}

function placesOf(corners: Float32Array): Float32Array {
  const places = new Float32Array((corners.length / STRIDE) * 3);
  for (let i = 0; i * STRIDE < corners.length; i += 1)
    places.set(corners.subarray(i * STRIDE, i * STRIDE + 3), i * 3);
  return places;
}

/** Takes the lights out of a mesh, piece by piece. */
function apart(mesh: RawMesh): { rest: RawMesh; pieces: RawMesh[] } {
  const { corners, indices } = mesh;
  const rest: number[] = [];
  const lights: number[] = [];
  for (let i = 0; i < indices.length; i += 3)
    (isLight(corners[indices[i]! * STRIDE + AT.finish]!) ? lights : rest).push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
  // Pieces hang together at places, because corners differ along each edge.
  const places = new Map<string, number>();
  const leaders: number[] = [];
  const leaderOf = (place: number): number => {
    let at = place;
    while (leaders[at] !== at) at = leaders[at] = leaders[leaders[at]!]!;
    return at;
  };
  const placeOf = (corner: number): number => {
    const at = corner * STRIDE;
    const key = `${corners[at]} ${corners[at + 1]} ${corners[at + 2]} ${kindAt(corners, corner)}`;
    let place = places.get(key);
    if (place === undefined) {
      place = leaders.push(leaders.length) - 1;
      places.set(key, place);
    }
    return place;
  };
  const found = lights.map(placeOf);
  for (let i = 0; i < found.length; i += 3)
    for (const k of [1, 2]) leaders[leaderOf(found[i + k]!)] = leaderOf(found[i]!);
  const lists = new Map<number, number[]>();
  for (let i = 0; i < found.length; i += 3) {
    const leader = leaderOf(found[i]!);
    if (!lists.has(leader)) lists.set(leader, []);
    lists.get(leader)!.push(lights[i]!, lights[i + 1]!, lights[i + 2]!);
  }
  const partOf = (list: number[]): RawMesh => compacted({ corners, indices: Uint32Array.from(list) });
  return { rest: partOf(rest), pieces: [...lists.values()].map(partOf) };
}

/** `prunes` says whether small pieces may go. */
function reduced(
  mesh: RawMesh,
  error: number,
  poses: readonly (readonly Matrix4[])[],
  prunes = true,
): RawMesh {
  const count = mesh.corners.length / STRIDE;
  const places = placesOf(mesh.corners);
  const bent = poses.slice(0, MOST_POSES).map((matrices) => posed(mesh, matrices).corners);
  const width = LOOKS + bent.length * 3;
  const looks = new Float32Array(count * width);
  for (let i = 0; i < count; i += 1) {
    const at = i * STRIDE;
    looks.set(mesh.corners.subarray(at + AT.facing, at + AT.facing + 3), i * width);
    for (let c = 0; c < 3; c += 1)
      looks[i * width + 3 + c] = Math.sqrt(Math.max(0, mesh.corners[at + AT.color + c]!));
    looks[i * width + 6] = mesh.corners[at + AT.open]!;
    looks[i * width + 7] = Math.sqrt(mesh.corners[at + AT.spill]!);
    bent.forEach((corners, k) =>
      looks.set(corners.subarray(at, at + 3), i * width + LOOKS + k * 3),
    );
  }
  // The simplifier measures places against the size of the mesh, and all else as it is.
  const poseWeight = bent.length > 0 ? POSED_WEIGHT / Math.max(1e-6, sizeOf(mesh)) : 0;
  const { facing, color, open, spill } = WEIGHTS;
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.indices,
    places,
    3,
    looks,
    width,
    [
      ...[facing, facing, facing, color, color, color, open, spill],
      ...new Array<number>(bent.length * 3).fill(poseWeight),
    ],
    error < HARD_EDGES ? null : bordersOf(mesh),
    0,
    error,
    [
      'ErrorAbsolute',
      ...(prunes ? (['Prune'] as const) : []),
      // From afar, hard edges may be rounded off, or thousands of small boxes would stay as they are.
      ...(error < HARD_EDGES ? [] : (['Permissive'] as const)),
    ],
  );
  return compacted({ corners: mesh.corners, indices });
}

/** What the simplifier may join with nothing but its own kind. */
const PROTECTED = 2;

/** Marks all corners at places where triangles of several kinds meet. No kind may run into another. */
function bordersOf(mesh: RawMesh): Uint8Array {
  const { corners } = mesh;
  const count = corners.length / STRIDE;
  const kinds = new Map<string, number>();
  const keys = Array.from({ length: count }, (_, i) => {
    const key = corners.subarray(i * STRIDE, i * STRIDE + 3).join();
    const kind = kindAt(corners, i);
    kinds.set(key, (kinds.get(key) ?? kind) === kind ? kind : NaN);
    return key;
  });
  return Uint8Array.from(keys, (key) => (Number.isNaN(kinds.get(key)) ? PROTECTED : 0));
}

/** Square meters of all triangles together. */
export function areaOf({ corners, indices }: RawMesh): number {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => indices[i + k]! * STRIDE) as [number, number, number];
    const [x, y, z] = [0, 1, 2].map((k) => corners[b + k]! - corners[a + k]!) as [number, number, number];
    const [u, v, w] = [0, 1, 2].map((k) => corners[c + k]! - corners[a + k]!) as [number, number, number];
    sum += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2;
  }
  return sum;
}

/** Longest side of the box around a mesh, in meters. */
export function sizeOf(mesh: RawMesh): number {
  return Math.max(...sidesOf(mesh));
}

function sidesOf({ corners }: RawMesh): number[] {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners.length; i += STRIDE)
    for (let k = 0; k < 3; k += 1) {
      low[k] = Math.min(low[k]!, corners[i + k]!);
      high[k] = Math.max(high[k]!, corners[i + k]!);
    }
  return low.map((value, k) => high[k]! - value);
}

/** Tells which corners of `fine` are still there in `coarse`. */
export function survivors(fine: RawMesh, coarse: RawMesh): (corner: number) => boolean {
  const keyAt = ({ corners }: RawMesh, corner: number): string =>
    corners.subarray(corner * STRIDE, corner * STRIDE + AT.color).join();
  const left = new Set<string>();
  for (let i = 0; i < coarse.corners.length / STRIDE; i += 1) left.add(keyAt(coarse, i));
  const stays = Uint8Array.from({ length: fine.corners.length / STRIDE }, (_, i) =>
    left.has(keyAt(fine, i)) ? 1 : 0,
  );
  return (corner) => stays[corner] === 1;
}

export const ready = MeshoptSimplifier.ready;
