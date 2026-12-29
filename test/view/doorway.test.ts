/** Nobody may stand where the leaf of a door swings, so this moves every leaf and measures. */

import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { Quaternion, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { passageOf } from '../../src/view/doors.ts';
import { decodeCorners } from '../../src/view/objects/corners.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import { decodeTracks, TRACK } from '../../src/view/objects/tracks.ts';
import { makeObjects } from '../../tools/objects/make.ts';

/** Half the depth of a body in a suit, in meters. */
const BODY = 0.25;
/** Height of a body above the floor that a leaf could hit, in meters. */
const [KNEES, HEAD] = [0.35, 1.65];
/** How far a motion goes on between two looks at it. */
const LOOKS = 24;
/** The leaf of these swings through their whole lock, so there is no place beside it. */
const TOO_NARROW = /strata-born/;

/** The least distance between a leaf and whoever waits in the lock behind it, in meters. */
async function leafAway(variant: number, made: Awaited<ReturnType<typeof makeObjects>>) {
  const { door, joints, levels } = made.manifest[HOUSES[variant]!]!;
  const motion = door?.motion && joints?.motions[door.motion];
  if (!motion) return Infinity;
  const partOf = async (part: { file: string; start: number; length: number }) => {
    const file = await readFile(made.files.get(part.file)!);
    return new Uint8Array(gunzipSync(file.subarray(part.start, part.start + part.length)));
  };
  const mesh = decodeCorners(await partOf(levels[0]!));
  const { rests, values, joints: count } = decodeTracks(await partOf(joints));
  const home = { kind: 'house', variant, structure: 0, heading: 0, scale: 1 } as const;
  const [x, y, z] = passageOf({ ...home, x: 0, y: 0, z: 0 }, 0, () => 0)!.points.at(-1)!;

  /** Corners of the leaf, and places on its sides, by joint. */
  const leaf = new Map<number, Vector3[]>();
  const cornerAt = (i: number): Vector3 => new Vector3().fromArray(mesh.position, 3 * i);
  for (let i = 0; i < mesh.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => mesh.index[i + k]!) as [number, number, number];
    const joint = mesh.joint?.[4 * a] ?? 0;
    if (joint === 0) continue;
    const places = leaf.get(joint) ?? [];
    leaf.set(joint, places);
    const [p, q, r] = [cornerAt(a), cornerAt(b), cornerAt(c)];
    const pieces = Math.ceil(Math.max(p.distanceTo(q), q.distanceTo(r), r.distanceTo(p)) / 0.1);
    for (let u = 0; u <= pieces; u += 1)
      for (let v = 0; u + v <= pieces; v += 1)
        places.push(
          new Vector3()
            .addScaledVector(p, u / pieces)
            .addScaledVector(q, v / pieces)
            .addScaledVector(r, (pieces - u - v) / pieces),
        );
  }
  let least = Infinity;
  for (let look = 0; look <= LOOKS; look += 1) {
    const moment = motion.first + Math.round((look / LOOKS) * (motion.moments - 1));
    for (const [joint, places] of leaf) {
      const at = (moment * count + joint - 1) * TRACK;
      const turn = new Quaternion().fromArray(values, at).normalize();
      const [to, size] = [new Vector3().fromArray(values, at + 4), values[at + 7]!];
      const rest = new Vector3().fromArray(rests, 3 * (joint - 1));
      for (const place of places) {
        const now = place.clone().sub(rest).applyQuaternion(turn).multiplyScalar(size).add(to);
        if (now.y < y + KNEES || now.y > y + HEAD) continue;
        least = Math.min(least, Math.hypot(now.x - x, now.z - z));
      }
    }
  }
  return least;
}

it('nobody stands where the leaf of a door swings', async () => {
  const made = await makeObjects();
  const hit: string[] = [];
  for (const [variant, name] of HOUSES.entries())
    if (!TOO_NARROW.test(name) && (await leafAway(variant, made)) < BODY) hit.push(name);
  expect(hit).toEqual([]);
}, 120_000);
