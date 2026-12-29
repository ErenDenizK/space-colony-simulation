/** How copies say what they do, and how the picture finds it. */

import { DataTexture, type WebGLRenderer } from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { MotionEntry } from '../../src/view/objects/manifest.ts';
import type { ModelJoints } from '../../src/view/objects/model.ts';
import {
  BONE_VALUES,
  LIVE_PLACES,
  MOTION_WIDTH,
  MotionStore,
  POSE,
  writePose,
  type Movement,
} from '../../src/view/objects/motions.ts';
import { decodeTracks, encodeTracks, TRACK, type Tracks } from '../../src/view/objects/tracks.ts';
import { movedCorner, type Triple } from './shader-motion.ts';

const JOINTS = 3;

/** Three joints that turn around one axis each and drift, over ten moments. */
function tracksOf(moments = 10, joints = JOINTS): Tracks {
  const values = new Float32Array(moments * joints * TRACK);
  for (let i = 0; i < moments; i += 1)
    for (let j = 0; j < joints; j += 1) {
      const half = i * 0.13 * (j + 1);
      const turn = [0, 0, 0, Math.cos(half)];
      turn[j % 3] = Math.sin(half);
      values.set([...turn, i * 0.1, j - i * 0.02, 0.5, 1 + 0.001 * i], (i * joints + j) * TRACK);
    }
  return { joints, rests: Float32Array.from({ length: joints * 3 }, (_, i) => i / 7), values };
}

const MOTIONS_OF_TEST: Record<string, MotionEntry> = {
  spin: { seconds: 2, loops: true, moments: 4, first: 0 },
  open: { seconds: 1, loops: false, moments: 4, first: 5 },
};

function modelIn(store: MotionStore, tracks = tracksOf()): ModelJoints {
  return {
    count: tracks.joints,
    strays: 0,
    motions: MOTIONS_OF_TEST,
    bones: [2, 0, 1],
    binds: null,
    address: store.add(tracks),
    request: () => {},
  };
}

const dataOf = (store: MotionStore): Float32Array => store.uniform.value.image.data as Float32Array;

function poseOf(model: ModelJoints, movement?: Movement): Float32Array {
  const pose = new Float32Array(POSE);
  writePose(model, movement, pose, 0);
  return pose;
}

const CORNER: Triple = [0.4, 1.1, -0.3];

function where(store: MotionStore, model: ModelJoints, movement?: Movement, joint = [1, 0, 255]) {
  return movedCorner(dataOf(store), joint, poseOf(model, movement), CORNER);
}

const apart = (a: Triple, b: Triple): number => Math.hypot(...a.map((value, i) => value - b[i]!));

describe('the file of motions', () => {
  it('gives back what was put in', () => {
    const tracks = tracksOf();
    const back = decodeTracks(encodeTracks(tracks));
    expect(back.joints).toBe(JOINTS);
    tracks.values.forEach((value, i) => expect(back.values[i]).toBeCloseTo(value, 4));
    tracks.rests.forEach((value, i) => expect(back.rests[i]).toBeCloseTo(value, 4));
  });
});

describe('a copy that moves', () => {
  it('starts over at the end of a loop, and stays at the end of what does not loop', () => {
    const store = new MotionStore();
    const model = modelIn(store);
    const at = (movement: Movement): Triple => where(store, model, movement).at;
    expect(at({ name: 'spin', seconds: 0.7 })).toEqual(at({ name: 'spin', share: 0.35 }));
    expect(
      apart(at({ name: 'spin', seconds: 6.7 }), at({ name: 'spin', seconds: 0.7 })),
    ).toBeLessThan(1e-5);
    expect(at({ name: 'open', seconds: 9 })).toEqual(at({ name: 'open', share: 1 }));
    expect(at({ name: 'open', seconds: -1 })).toEqual(at({ name: 'open', share: 0 }));
    expect(apart(at({ name: 'open', share: 1 }), at({ name: 'open', share: 0 }))).toBeGreaterThan(
      0.1,
    );
  });

  it('goes from one motion to the other evenly', () => {
    const store = new MotionStore();
    const model = modelIn(store);
    const from = { name: 'open', share: 1 };
    const at = (kept: number): Triple =>
      where(store, model, { name: 'spin', share: 0.4, from: { ...from, kept } }).at;
    expect(apart(at(1), where(store, model, from).at)).toBeLessThan(1e-5);
    expect(apart(at(0), where(store, model, { name: 'spin', share: 0.4 }).at)).toBe(0);
    const [steps, whole] = [20, apart(at(0), at(1))];
    for (let i = 0; i < steps; i += 1)
      expect(apart(at(i / steps), at((i + 1) / steps))).toBeLessThan((whole / steps) * 2);
  });

  it('rests when nobody knows its motion, and says so once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const store = new MotionStore();
    const model = modelIn(store);
    for (let i = 0; i < 3; i += 1)
      expect(where(store, model, { name: 'swim', seconds: i })).toEqual({ at: CORNER, reads: 0 });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('reads as little as it needs', () => {
    const store = new MotionStore();
    const model = modelIn(store);
    const [place] = store.claim(1);
    const spin = { name: 'spin', share: 0.3 };
    const reads = (movement: Movement | undefined, joint: number[]): number =>
      where(store, model, movement, joint).reads;
    expect(reads(undefined, [1, 0, 255])).toBe(0);
    expect(reads(spin, [0, 0, 255])).toBe(0);
    expect(reads(spin, [1, 0, 255])).toBe(5);
    expect(reads(spin, [1, 2, 128])).toBe(10);
    expect(reads({ live: place! }, [1, 2, 128])).toBe(6);
    expect(reads({ ...spin, from: { name: 'open', share: 0.6, kept: 0.5 } }, [1, 2, 128])).toBe(18);
  });

  it('keeps what is there when the texture grows', () => {
    const store = new MotionStore();
    const model = modelIn(store);
    const before = where(store, model, { name: 'spin', share: 0.3 });
    const { height } = store.uniform.value.image;
    // Longer than all rows that there are at first.
    store.add(tracksOf(200, 64));
    expect(store.uniform.value.image.height).toBeGreaterThan(height);
    expect(where(store, model, { name: 'spin', share: 0.3 })).toEqual(before);
  });
});

/** The matrices that a moment of a track stands for, in the order of the bones. */
function matricesAt({ values, rests, joints }: Tracks, moment: number, bones: readonly number[]) {
  const out = new Float32Array(joints * BONE_VALUES);
  for (let j = 0; j < joints; j += 1) {
    const [x, y, z, w, px, py, pz, size] = values.subarray(
      (moment * joints + j) * TRACK,
    ) as never as number[] & { length: 8 };
    const [qx, qy, qz, qw] = [x!, y!, z!, w!];
    const rows = [
      [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
      [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
      [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
    ];
    const place = [px!, py!, pz!];
    rows.forEach((row, k) => {
      const turned = row.map((value) => value * size!);
      const rest = turned.reduce((sum, value, i) => sum + value * rests[j * 3 + i]!, 0);
      out.set([...turned, place[k]! - rest], bones[j]! * BONE_VALUES + k * 4);
    });
  }
  return out;
}

describe('a body that is posed live', () => {
  const uploaded = { initTexture: vi.fn() } as unknown as WebGLRenderer;

  it('looks the same as in the same moment of a motion', () => {
    const store = new MotionStore();
    // Turns of up to a whole circle, so that every way to work out a quaternion is tried.
    const tracks = tracksOf(24);
    const model = modelIn(store, tracks);
    const [place] = store.claim(1);
    for (let moment = 0; moment < 24; moment += 1) {
      store.pose(place!, model, matricesAt(tracks, moment, model.bones!));
      const motions = { now: { seconds: 1, loops: true, moments: 1, first: moment } };
      for (const joint of [
        [1, 0, 255],
        [2, 3, 100],
        [3, 0, 200],
      ]) {
        const live = where(store, model, { live: place! }, joint).at;
        const played = where(store, { ...model, motions }, { name: 'now', share: 0 }, joint).at;
        expect(apart(live, played)).toBeLessThan(1e-4);
      }
    }
  });

  it('hands over nothing but its own rows', () => {
    const store = new MotionStore();
    const model = modelIn(store);
    const ranges: { start: number; count: number }[][] = [];
    const renderer = {
      initTexture: (texture: DataTexture) => {
        ranges.push(texture.updateRanges.map(({ start, count }) => ({ start, count })));
      },
    } as unknown as WebGLRenderer;
    const places = store.claim(50);
    // The first time, everything goes.
    store.upload(renderer);
    for (const place of places)
      store.pose(place, model, new Float32Array(JOINTS * BONE_VALUES).fill(1));
    store.upload(renderer);
    store.upload(renderer);
    expect(ranges).toHaveLength(2);
    expect(ranges[0]).toEqual([]);
    expect(ranges[1]).toHaveLength(50);
    const row = MOTION_WIDTH * 4;
    for (const { start, count } of ranges[1]!) {
      // three.js can hand over only parts of single rows.
      expect(Math.floor(start / row)).toBe(Math.floor((start + count - 1) / row));
      expect(count).toBe(JOINTS * 2 * 4);
    }
  });

  it('never gets the place that stands for no motion, and places come back', () => {
    const store = new MotionStore();
    const places = store.claim(LIVE_PLACES + 10);
    expect(places).toHaveLength(LIVE_PLACES);
    expect(places).not.toContain(0);
    expect(store.claim(1)).toEqual([]);
    store.release(places);
    expect(store.claim(3)).toHaveLength(3);
    store.upload(uploaded);
  });
});
