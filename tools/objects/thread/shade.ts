/**
 * Works out how much of the light around reaches each corner of an object.
 *
 * Folds, eaves, and corners look right only when they are darker than open
 * faces. Rays decide it here once, so the picture gets it for nothing.
 */

import { Vector3 } from 'three';
import type { Lamp } from '../../../objects/src/contract';
import { FINISH, isIndoors } from '../../../src/view/objects/model.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';
import { RayTree } from './rays.ts';

const RAYS = 36;
/** Farther things hide too little to matter. */
const REACH_METERS = 9;
/** Corners this close together that face the same way share one answer. */
const SHARED_METERS = 0.05;
/** The same for small fittings, whose own shade nobody can make out. */
const SHARED_BY_SMALL_METERS = 0.11;
/** In a room, walls farther away than this throw most of the lamp's light back. */
const ROOM_METERS = 0.75;

/** Evenly spread directions around +z, more of them near the middle, as light counts there. */
const DIRECTIONS = Array.from({ length: RAYS }, (_, i) => {
  const away = Math.sqrt((i + 0.5) / RAYS);
  const turn = i * Math.PI * (3 - Math.sqrt(5));
  return new Vector3(Math.cos(turn) * away, Math.sin(turn) * away, Math.sqrt(1 - away * away));
});

/** All that hides light. */
export function treeOf(hiding: RawMesh): RayTree {
  const places: number[] = [];
  for (const corner of hiding.indices) {
    const at = corner * STRIDE;
    const finish = hiding.corners[at + AT.finish];
    // Films let the light through, and lamps are the light.
    if (finish === FINISH.film || finish === FINISH.lamp) continue;
    places.push(hiding.corners[at]!, hiding.corners[at + 1]!, hiding.corners[at + 2]!);
  }
  return new RayTree(Float32Array.from(places));
}

export interface Surroundings {
  /** Whether level ground lies at height 0. A platform hangs in the open. */
  grounded: boolean;
  /** Distance from a face at which a ray starts, in meters. */
  clear: number;
  /**
   * How far apart corners may be that share one answer: 1 for buildings, less for things that are
   * smaller than a room, where every finger counts, and 0 if every corner asks for itself.
   */
  share: number;
}

/**
 * Fills in `AT.open`, and for rooms also `AT.gloss`, which then holds how free the corner stands.
 * `tree` holds what hides the light, and `large` tells which corners belong to more than small fittings. Returns the number of places asked.
 */
export function shade(
  mesh: RawMesh,
  tree: RayTree,
  large: (corner: number) => boolean,
  { grounded, clear, share }: Surroundings,
): number {
  const answers = new Map<string, number>();
  const way = new Vector3();
  const n = new Vector3();
  const a = new Vector3();
  const b = new Vector3();
  const p = new Vector3();
  const count = mesh.corners.length / STRIDE;
  const order = Array.from({ length: count }, (_, i) => i);
  let asked = 0;
  // Large faces first, so that small fittings on them find an answer.
  for (const corner of [...order.filter(large), ...order.filter((i) => !large(i))]) {
    const i = corner * STRIDE;
    p.fromArray(mesh.corners, i + AT.place);
    n.fromArray(mesh.corners, i + AT.facing);
    const inside = isIndoors(mesh.corners[i + AT.finish]!);
    const keyFor = (meters: number, turns: number): string =>
      [
        ...[p.x, p.y, p.z].map((value) => Math.round(value / meters)),
        ...[n.x, n.y, n.z].map((value) => Math.round(value * turns)),
        inside,
        meters,
      ].join();
    const key = keyFor(SHARED_METERS * share, 1.6);
    const wide = keyFor(SHARED_BY_SMALL_METERS * share, 1);
    const same =
      share > 0 ? (answers.get(key) ?? (large(corner) ? undefined : answers.get(wide))) : undefined;
    if (same !== undefined) {
      mesh.corners[i + AT.open] = mesh.corners[same + AT.open]!;
      if (inside) mesh.corners[i + AT.gloss] = mesh.corners[same + AT.gloss]!;
      continue;
    }
    answers.set(key, i);
    answers.set(wide, i);
    asked += 1;
    // A frame that turns smoothly with the normal, so that neighbors ask the same questions.
    const sign = n.z >= 0 ? 1 : -1;
    const u = -1 / (sign + n.z);
    const v = n.x * n.y * u;
    a.set(1 + sign * n.x * n.x * u, sign * v, -sign * n.x);
    b.set(v, sign + n.y * n.y * u, -n.y);
    p.addScaledVector(n, clear);
    let open = 0;
    let free = 0;
    for (const d of DIRECTIONS) {
      way.copy(a).multiplyScalar(d.x).addScaledVector(b, d.y).addScaledVector(n, d.z).normalize();
      const down = grounded && way.y < -1e-3;
      const ground = down ? Math.max(p.y, 0) / -way.y : Infinity;
      const farthest = Math.min(REACH_METERS, ground);
      const met = tree.distance(p.x, p.y, p.z, way.x, way.y, way.z, farthest);
      const hit = met < farthest;
      const away = hit ? met : Infinity;
      free += 1 - Math.exp(-away / ROOM_METERS);
      if (hit) continue;
      // Soil right next to a thing lies in the shade of that thing.
      open += down ? 0.35 + 0.65 * Math.min(1, ground / 2.5) : 1;
    }
    mesh.corners[i + AT.open] = open / RAYS;
    if (inside) mesh.corners[i + AT.gloss] = free / RAYS;
  }
  return asked;
}

/** Evens out the shade between neighbors, because a few rays give rough answers. */
export function soften({ corners, indices }: RawMesh, rounds: number): void {
  const count = corners.length / STRIDE;
  for (const at of [AT.open, AT.gloss])
    for (let round = 0; round < rounds; round += 1) {
      const sum = new Float32Array(count);
      const number = new Float32Array(count);
      for (let i = 0; i < indices.length; i += 1) {
        const from = indices[i]!;
        const to = indices[i % 3 === 2 ? i - 2 : i + 1]!;
        sum[from]! += corners[to * STRIDE + at]!;
        sum[to]! += corners[from * STRIDE + at]!;
        number[from]! += 1;
        number[to]! += 1;
      }
      for (let i = 0; i < count; i += 1) {
        const own = i * STRIDE + at;
        if (number[i]! > 0) corners[own] = (corners[own]! + sum[i]! / number[i]!) / 2;
      }
    }
}

/** Closer than this, a lamp gets no brighter, because it has a size. */
const LAMP_METERS = 0.35;

/** Fills in `AT.spill`: what lamps over doors and decks throw on everything around them. */
export function spill(mesh: RawMesh, tree: RayTree, lamps: readonly Lamp[]): void {
  const cones = lamps.map((lamp) => ({
    ...lamp,
    toward: lamp.target.clone().sub(lamp.position).normalize(),
  }));
  const p = new Vector3();
  const n = new Vector3();
  const way = new Vector3();
  for (let i = 0; i < mesh.corners.length; i += STRIDE) {
    const finish = mesh.corners[i + AT.finish];
    if (finish !== FINISH.solid && finish !== FINISH.soil && finish !== FINISH.membrane) continue;
    n.fromArray(mesh.corners, i + AT.facing);
    p.fromArray(mesh.corners, i + AT.place).addScaledVector(n, 0.04);
    let sum = 0;
    for (const { position, toward, halfAngle, intensity } of cones) {
      way.copy(position).sub(p);
      const away = way.length();
      way.divideScalar(away);
      const facing = way.dot(n);
      const aside = Math.acos(Math.min(1, Math.max(-1, -way.dot(toward))));
      const inside = Math.min(1, Math.max(0, (halfAngle * 1.15 - aside) / (halfAngle * 0.4)));
      const light = (intensity * inside * Math.max(0, facing)) / (away * away + LAMP_METERS ** 2);
      if (light < 0.004) continue;
      // The lamp itself hangs in a housing, so the last bit of the way does not count.
      const farthest = Math.max(0, away - 0.12);
      if (tree.distance(p.x, p.y, p.z, way.x, way.y, way.z, farthest) >= farthest) sum += light;
    }
    mesh.corners[i + AT.spill] = sum;
  }
}
