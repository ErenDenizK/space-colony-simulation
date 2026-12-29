/**
 * What the corners of an object say that has no joints, or that does not go up piece by piece.
 *
 * The shaders read the same whether a mesh leaves these numbers out or says that nothing moves. The
 * graphics card does not: for each way in which corners lie in memory it builds every program anew, and
 * the page stands still for that. So all meshes lay out the same numbers, and those without any of their own
 * share these.
 */

import {
  BufferAttribute,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type BufferGeometry,
} from 'three';
import { POSE } from './motions.ts';

/** What a shader reads where a mesh leaves something out. */
const LEFT_OUT = [0, 0, 0, 1];
/** Room that is made first, for corners and for copies. It doubles until it suffices. */
const FIRST_ROOM = 256;

type Rows = Float32Array | Uint8Array;

function filled<T extends Rows>(rows: T): T {
  for (let i = 0; i < rows.length; i += LEFT_OUT.length) rows.set(LEFT_OUT, i);
  return rows;
}

let corners: Record<'joint' | 'origin', BufferAttribute> | null = null;
let poses: InstancedInterleavedBuffer | null = null;
/** All that has ever been shared. A mesh keeps what it got when there was less room. */
const shared = new WeakSet<object>();

const roomFor = (count: number): number =>
  Math.max(FIRST_ROOM, 2 ** Math.ceil(Math.log2(Math.max(count, 1))));

/** Two attributes in one buffer: the moments that each copy is between. */
export function layPoses(geometry: BufferGeometry, own: InstancedInterleavedBuffer): void {
  geometry.setAttribute('pose', new InterleavedBufferAttribute(own, 4, 0));
  geometry.setAttribute('other', new InterleavedBufferAttribute(own, 4, 4));
}

/** Gives a mesh what it has not got of all this, for so many copies. */
export function layRest(geometry: BufferGeometry, copies: number): void {
  const { count } = geometry.getAttribute('position');
  if (!corners || corners.joint.count < count) {
    const room = roomFor(count);
    corners = {
      joint: new BufferAttribute(filled(new Uint8Array(room * 4)), 4),
      origin: new BufferAttribute(filled(new Float32Array(room * 4)), 4),
    };
    shared.add(corners.joint).add(corners.origin);
  }
  for (const [name, rows] of Object.entries(corners))
    if (!geometry.hasAttribute(name)) geometry.setAttribute(name, rows);
  if (geometry.hasAttribute('pose')) return;
  if (!poses || poses.count < copies) {
    poses = new InstancedInterleavedBuffer(filled(new Float32Array(roomFor(copies) * POSE)), POSE);
    shared.add(poses);
  }
  layPoses(geometry, poses);
}

/** Lets go of a mesh for good, but not of what it shares with others. */
export function dropMesh(geometry: BufferGeometry): void {
  for (const [name, rows] of Object.entries(geometry.attributes))
    if (shared.has('data' in rows ? rows.data : rows)) geometry.deleteAttribute(name);
  geometry.dispose();
}
