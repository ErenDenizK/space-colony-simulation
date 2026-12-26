/**
 * All motions of all objects, in one texture that the vertex shader of every object reads.
 *
 * A copy says in eight numbers which moments of its motions it is between, and
 * `src/view/shaders/motion.ts` does the rest. So a crowd costs the processor nothing for each
 * joint. The first rows of the texture are written anew in every frame. They hold bodies that are
 * posed live, one by one. The shader sees no difference between those and any other moment.
 */

import { DataTexture, FloatType, RGBAFormat, type IUniform, type WebGLRenderer } from 'three';
import { REST, type MotionEntry } from './manifest.ts';
import type { ModelJoints } from './model.ts';
import type { Tracks } from './tracks.ts';

/** Texels in a row. The shader counts on it. */
export const MOTION_WIDTH = 1024;
/** Texels of one joint at one moment. */
const TEXELS = 2;
/** Most joints of one object. */
const MOST_JOINTS = 64;
/** Texels that one live body gets. A row holds eight, so no body crosses into the next row. */
export const LIVE_TEXELS = MOST_JOINTS * TEXELS;
/** Rows for live bodies. The place of the first body stays empty: address 0 means no motion. */
export const LIVE_ROWS = 16;
/** Bodies that can be posed live at the same time, by all towns together. */
export const LIVE_PLACES = (LIVE_ROWS * MOTION_WIDTH) / LIVE_TEXELS - 1;
const FIRST_ROWS = 2 * LIVE_ROWS;
/** Numbers of one bone in a live pose: three rows of a matrix. */
export const BONE_VALUES = 12;

/**
 * What a copy shows: a moment of a motion, in seconds after its start or as a share of its length,
 * or the pose that was last written to a live place.
 */
export type Moment =
  | { name: string; seconds: number }
  | { name: string; share: number }
  | { live: number };

/** What a copy does now. */
export type Movement = Moment & {
  /** What it does besides, and how much of that is seen, from 0 to 1. */
  from?: Moment & { kept: number };
};

/** Numbers that say what a copy does now: the attributes `pose` and `other` of the shader. */
export const POSE = 8;

/** Keeps the motions of all objects. */
export class MotionStore {
  readonly uniform: IUniform<DataTexture> = { value: textureOf(FIRST_ROWS) };
  private used = LIVE_ROWS * MOTION_WIDTH;
  private stale = true;
  private free = Array.from({ length: LIVE_PLACES }, (_, i) => i + 1);
  /** Live places that changed since the last upload. */
  private readonly rewritten = new Set<number>();
  /** Texels of the largest of them. */
  private liveTexels = 0;
  /** Bytes that the last upload of live poses took, for tools. */
  sentBytes = 0;

  /** Takes the motions of one object, and returns where they begin. */
  add({ joints, rests, values }: Tracks): number {
    const address = this.used;
    this.used += joints + values.length / 4;
    let { value: texture } = this.uniform;
    const rows = Math.ceil(this.used / MOTION_WIDTH);
    if (rows > texture.image.height) {
      const larger = textureOf(2 ** Math.ceil(Math.log2(rows)));
      (larger.image.data as Float32Array).set(texture.image.data as Float32Array);
      texture.dispose();
      this.uniform.value = texture = larger;
    }
    const data = texture.image.data as Float32Array;
    for (let j = 0; j < joints; j += 1)
      data.set(rests.subarray(j * 3, j * 3 + 3), (address + j) * 4);
    data.set(values, (address + joints) * 4);
    this.stale = true;
    return address;
  }

  /** Takes places for live bodies out of the store. There may be fewer left than asked for. */
  claim(count: number): number[] {
    return this.free.splice(0, count);
  }

  release(places: readonly number[]): void {
    this.free.push(...places);
  }

  /**
   * Writes a live pose. `bones` holds the first three rows of a matrix for each bone of the
   * skeleton: its place in the space of the object times the inverse of its place when bound.
   * Turns and even scale arrive exactly, and uneven scale as its mean.
   */
  pose(place: number, { bones, address, count }: ModelJoints, matrices: Float32Array): void {
    if (!bones || address === null) return;
    const data = this.uniform.value.image.data as Float32Array;
    for (let j = 0; j < count; j += 1)
      writeJoint(
        matrices,
        bones[j]! * BONE_VALUES,
        data,
        (address + j) * 4,
        (place * LIVE_TEXELS + j * TEXELS) * 4,
      );
    this.rewritten.add(place);
    this.liveTexels = Math.max(this.liveTexels, count * TEXELS);
  }

  /**
   * Hands what is new to the graphics card, before anything is drawn. If three.js did that in the
   * middle of the first shadow pass, it would draw with the wrong map.
   */
  upload(renderer: WebGLRenderer): void {
    this.sentBytes = 0;
    if (!this.stale && this.rewritten.size === 0) return;
    const { value: texture } = this.uniform;
    texture.clearUpdateRanges();
    if (!this.stale)
      for (const place of this.rewritten) {
        texture.addUpdateRange(place * LIVE_TEXELS * 4, this.liveTexels * 4);
        this.sentBytes += this.liveTexels * 16;
      }
    texture.needsUpdate = true;
    renderer.initTexture(texture);
    this.stale = false;
    this.rewritten.clear();
  }

  /** The graphics card has lost everything, so the next `upload` has to send all of it. */
  forget(): void {
    this.stale = true;
  }

  /** Bytes on the graphics card. */
  get bytes(): number {
    return this.uniform.value.image.data!.byteLength;
  }
}

function textureOf(rows: number): DataTexture {
  const data = new Float32Array(MOTION_WIDTH * rows * 4);
  return new DataTexture(data, MOTION_WIDTH, rows, RGBAFormat, FloatType);
}

/** Turns three rows of a matrix into a turn, a place, and a size, without making any garbage. */
function writeJoint(
  m: Float32Array,
  at: number,
  data: Float32Array,
  rest: number,
  to: number,
): void {
  const size =
    (Math.hypot(m[at]!, m[at + 4]!, m[at + 8]!) +
      Math.hypot(m[at + 1]!, m[at + 5]!, m[at + 9]!) +
      Math.hypot(m[at + 2]!, m[at + 6]!, m[at + 10]!)) /
    3;
  const xx = m[at]! / size;
  const yy = m[at + 5]! / size;
  const zz = m[at + 10]! / size;
  const zy = (m[at + 9]! - m[at + 6]!) / size;
  const xz = (m[at + 2]! - m[at + 8]!) / size;
  const yx = (m[at + 4]! - m[at + 1]!) / size;
  // The largest of the four numbers is worked out first, because the others are divided by it.
  if (xx + yy + zz > 0) {
    const s = Math.sqrt(1 + xx + yy + zz) * 2;
    data[to] = zy / s;
    data[to + 1] = xz / s;
    data[to + 2] = yx / s;
    data[to + 3] = s / 4;
  } else {
    const xy = (m[at + 1]! + m[at + 4]!) / size;
    const zx = (m[at + 2]! + m[at + 8]!) / size;
    const yz = (m[at + 6]! + m[at + 9]!) / size;
    if (xx > yy && xx > zz) {
      const s = Math.sqrt(1 + xx - yy - zz) * 2;
      data[to] = s / 4;
      data[to + 1] = xy / s;
      data[to + 2] = zx / s;
      data[to + 3] = zy / s;
    } else if (yy > zz) {
      const s = Math.sqrt(1 + yy - xx - zz) * 2;
      data[to] = xy / s;
      data[to + 1] = s / 4;
      data[to + 2] = yz / s;
      data[to + 3] = xz / s;
    } else {
      const s = Math.sqrt(1 + zz - xx - yy) * 2;
      data[to] = zx / s;
      data[to + 1] = yz / s;
      data[to + 2] = s / 4;
      data[to + 3] = yx / s;
    }
  }
  const [x, y, z] = [data[rest]!, data[rest + 1]!, data[rest + 2]!];
  for (let k = 0; k < 3; k += 1) {
    const row = at + k * 4;
    data[to + 4 + k] = m[row]! * x + m[row + 1]! * y + m[row + 2]! * z + m[row + 3]!;
  }
  data[to + 7] = size;
}

export const MOTIONS = new MotionStore();

const reported = new Set<string>();

/** Finds a motion. One that is missing is reported once, and the object rests instead. */
function motionOf({ motions }: ModelJoints, name: string): MotionEntry | undefined {
  const motion = motions[name];
  if (!motion && name !== REST && !reported.has(name)) {
    reported.add(name);
    console.warn(`No motion is called "${name}". There are: ${Object.keys(motions).join(', ')}.`);
  }
  return motion ?? motions[REST];
}

/** Where the moment before is, and the share of the way to the next one. */
function placeOf(joints: ModelJoints, moment: Moment): [address: number, share: number] {
  if ('live' in moment) return [moment.live * LIVE_TEXELS, 0];
  const motion = motionOf(joints, moment.name);
  if (!motion) return [0, 0];
  const gone = 'share' in moment ? moment.share : moment.seconds / motion.seconds;
  // One that loops starts over, and others stay at their end.
  const at =
    (motion.loops ? gone - Math.floor(gone) : Math.min(1, Math.max(0, gone))) * motion.moments;
  // At the end, the moment before is still one that has a next one.
  const before = Math.min(motion.moments - 1, Math.floor(at));
  const first = joints.address! + joints.count;
  return [first + (motion.first + before) * joints.count * TEXELS, at - before];
}

/**
 * Writes what a copy does now for the shader. In `pose`: the moment before, the step to the next
 * one, the share of the way there, and how much is seen of what it does besides. In `other`: moment
 * and share of that, and where the joints are at rest.
 */
export function writePose(
  joints: ModelJoints,
  movement: Movement | undefined,
  out: Float32Array,
  at: number,
): void {
  out.fill(0, at, at + POSE);
  if (joints.address === null) return;
  const [address, share] = placeOf(joints, movement ?? { name: REST, share: 0 });
  if (address === 0) return;
  out[at] = address;
  out[at + 1] = joints.count * TEXELS;
  out[at + 2] = share;
  out[at + 6] = joints.address;
  const from = movement?.from;
  if (!from || from.kept <= 0) return;
  const [other, otherShare] = placeOf(joints, from);
  if (other === 0) return;
  out[at + 3] = Math.min(1, from.kept);
  out[at + 4] = other;
  out[at + 5] = otherShare;
}
