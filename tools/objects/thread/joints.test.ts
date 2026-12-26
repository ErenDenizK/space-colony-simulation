/** What moves in a design has to move the same way in the picture. */

import {
  BoxGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { Motion } from '../../../buildings/motion';
import { MotionStore, writePose, type Movement } from '../../../src/view/objects/motions.ts';
import type { ModelJoints } from '../../../src/view/objects/model.ts';
import { movedCorner, type Triple } from '../../../test/view/shader-motion.ts';
import { bodiesOf, isSkin } from './bodies.ts';
import { findJoints, posed, type Recorded } from './joints.ts';
import { joined, ready, simplified, welded } from './levels.ts';
import { toCorners } from './pack.ts';
import { plainBody } from './plain-body.ts';
import { AT, readObject, STRIDE, type RawMesh } from './raw.ts';

const STILL = new Matrix4();

function read(
  root: Object3D,
  motions: Record<string, Motion>,
  tolerance = 0.002,
): { mesh: RawMesh; recorded: Recorded } {
  const joints = findJoints(root, motions, STILL);
  const ground = new MeshStandardMaterial();
  const mesh = readObject(root, { ground, rooms: {}, dyed: undefined, lamps: {}, skip: [] }, joints);
  return { mesh, recorded: joints.tracksFor(mesh, tolerance) };
}

/** Puts recorded motions where the shader reads them, and returns where a corner goes. */
function player({ tracks, motions, bones }: Recorded) {
  const store = new MotionStore();
  const model: ModelJoints = {
    count: tracks.joints,
    strays: 0,
    motions,
    bones: bones ?? null,
    binds: null,
    address: store.add(tracks),
    request: () => {},
  };
  const texture = store.uniform.value.image.data as Float32Array;
  return (corners: Float32Array, i: number, movement?: Movement): Vector3 => {
    const pose = new Float32Array(8);
    writePose(model, movement, pose, 0);
    const c = corners.subarray(i * STRIDE);
    const joint = [c[AT.joint]!, c[AT.second]!, Math.round(c[AT.share]! * 255)];
    const place: Triple = [c[0]!, c[1]!, c[2]!];
    return new Vector3(...movedCorner(texture, joint, pose, place).at);
  };
}

/** A box that a door hinge carries, in a frame that never moves. */
function gate(): { root: Group; hinge: Group; motions: Record<string, Motion> } {
  const root = new Group();
  const hinge = new Group();
  hinge.position.set(-0.5, 0, 0.1);
  const leaf = new Mesh(new BoxGeometry(1, 2, 0.05), new MeshStandardMaterial());
  leaf.position.set(0.5, 1, 0);
  hinge.add(leaf);
  const frame = new Mesh(new BoxGeometry(1.4, 0.1, 0.2), new MeshStandardMaterial());
  frame.position.y = 2.05;
  root.add(frame, hinge);
  const door: Motion = {
    seconds: 2,
    loops: false,
    pose: (seconds) => void (hinge.rotation.y = -0.9 * seconds),
  };
  return { root, hinge, motions: { door } };
}

describe('a part that turns', () => {
  it('is one joint, and everything else stands still', () => {
    const { root, motions } = gate();
    const { mesh, recorded } = read(root, motions);
    expect(recorded.tracks.joints).toBe(1);
    const carried = new Set<number>();
    for (let i = 0; i < mesh.corners.length; i += STRIDE) carried.add(mesh.corners[i + AT.joint]!);
    expect([...carried].sort()).toEqual([0, 1]);
    expect(recorded.bones).toBeUndefined();
  });

  it('is in the picture where it is in the design, at any time', () => {
    const { root, hinge, motions } = gate();
    const { mesh, recorded } = read(root, motions);
    const play = player(recorded);
    // Reading must have put everything back.
    expect(hinge.rotation.y).toBe(0);
    const corner = mesh.corners.findIndex((_, i) => i % STRIDE === AT.joint && mesh.corners[i] === 1);
    const i = Math.floor(corner / STRIDE);
    const rest = new Vector3().fromArray(mesh.corners, i * STRIDE);
    const local = hinge.worldToLocal(rest.clone());
    for (let seconds = 0; seconds <= 2.4; seconds += 0.13) {
      motions.door!.pose(Math.min(2, seconds));
      root.updateMatrixWorld(true);
      const truth = hinge.localToWorld(local.clone());
      expect(play(mesh.corners, i, { name: 'door', seconds }).distanceTo(truth)).toBeLessThan(0.0025);
    }
  });

  it('refuses what a picture cannot show', () => {
    const { root, hinge } = gate();
    const leaf = hinge.children[0] as Mesh;
    const motion = (pose: Motion['pose'], loops = false): Record<string, Motion> => ({
      odd: { seconds: 1, loops, pose },
    });
    expect(() => read(root, motion((s) => void hinge.scale.set(1, 1 + s, 1)))).toThrow('stretches');
    hinge.scale.set(1, 1, 1);
    expect(() => read(root, motion((s) => void (hinge.position.x = s), true))).toThrow('loops');
    hinge.position.x = 0;
    expect(() => read(root, motion((s) => void (root.position.x = s)))).toThrow('root');
    root.position.x = 0;
    const bend = (): void => {
      leaf.geometry.getAttribute('position').needsUpdate = true;
    };
    expect(() => read(root, motion(bend))).toThrow('corners');
  });
});

describe('a body on a skeleton', () => {
  const body = plainBody();
  const { mesh, recorded } = read(body.root, body.motions, 0.004);
  const play = player(recorded);
  const { meters, seconds } = body.motions.walk!;
  const count = mesh.corners.length / STRIDE;

  it('says which bone each joint is', () => {
    expect([...recorded.bones!].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('stands as it was designed while nobody tells it to move', () => {
    for (let i = 0; i < count; i += 7) {
      const rest = new Vector3().fromArray(mesh.corners, i * STRIDE);
      expect(play(mesh.corners, i).distanceTo(rest)).toBeLessThan(0.001);
      const unknown = play(mesh.corners, i, { name: 'fly', seconds: 3 });
      expect(unknown.distanceTo(rest)).toBeLessThan(0.001);
    }
  });

  it('covers ground without sliding feet', () => {
    // The corners of both soles, on a body that somebody moves along its way.
    const soles = Array.from({ length: count }, (_, i) => i).filter(
      (i) => mesh.corners[i * STRIDE + 1]! < 0.001,
    );
    expect(soles.length).toBeGreaterThan(20);
    const steps = 90;
    let slid = 0;
    let before: Vector3[] = [];
    for (let k = 0; k <= 2 * steps; k += 1) {
      const share = k / steps;
      const now = soles.map((i) => {
        const p = play(mesh.corners, i, { name: 'walk', share });
        p.z += share * meters!;
        return p;
      });
      const still = now.flatMap((p, i) =>
        k > 0 && Math.max(p.y, before[i]!.y) < 0.006 ? [p.distanceTo(before[i]!)] : [],
      );
      // Some part of a foot is always on the ground, and it stays where it is.
      if (k > 0) expect(still.length).toBeGreaterThan(0);
      if (still.length > 0) slid += Math.min(...still);
      before = now;
    }
    expect(slid / (2 * meters!)).toBeLessThan(0.02);
  });

  it('refuses a walk with sliding feet', () => {
    const { walk } = body.motions;
    expect(() => read(body.root, { walk: { ...walk!, meters: meters! * 1.3 } })).toThrow('slip');
  });

  it('goes over from one motion to another without a jump', () => {
    for (let i = 0; i < count; i += 11) {
      let before: Vector3 | null = null;
      for (let t = -0.2; t < 0.6; t += 0.01) {
        const kept = 1 - Math.min(1, Math.max(0, t / 0.35));
        const now = play(mesh.corners, i, {
          name: 'walk',
          seconds: Math.max(0, t) * (seconds / 1.2),
          from: { name: 'stand', share: 0, kept },
        });
        // Nothing on a leg is faster than four meters per second.
        if (before) expect(now.distanceTo(before)).toBeLessThan(0.04);
        before = now;
      }
    }
  });

  it('stays whole in its plainer versions, in every pose', async () => {
    await ready;
    const [skin] = bodiesOf(mesh).filter(isSkin);
    const whole = welded(skin!);
    const plain = simplified(whole, 0.014, recorded.farthest);
    expect(plain.indices.length).toBeLessThan(whole.indices.length * 0.6);
    // Each corner of the plain mesh is one that the exact mesh has, on the same joints.
    const known = new Set<string>();
    const keyOf = (corners: Float32Array, at: number): string =>
      [0, 1, 2, AT.joint, AT.second, AT.share].map((k) => corners[at + k]!.toFixed(4)).join();
    for (let at = 0; at < whole.corners.length; at += STRIDE) known.add(keyOf(whole.corners, at));
    for (let at = 0; at < plain.corners.length; at += STRIDE)
      expect(known).toContain(keyOf(plain.corners, at));
    // So its outline may differ only between corners, also with bent knees.
    const sizeIn = ({ corners }: RawMesh, k: number): number => {
      let [low, high] = [Infinity, -Infinity];
      for (let at = k; at < corners.length; at += STRIDE) {
        low = Math.min(low, corners[at]!);
        high = Math.max(high, corners[at]!);
      }
      return high - low;
    };
    for (const matrices of recorded.seen)
      for (const k of [0, 1, 2])
        expect(
          Math.abs(sizeIn(posed(plain, matrices), k) - sizeIn(posed(whole, matrices), k)),
        ).toBeLessThan(0.02);
  });
});

describe('the file of a moving mesh', () => {
  it('holds joints only for what moves', () => {
    const { root, motions } = gate();
    const { mesh } = read(root, motions);
    const bodies = bodiesOf(mesh);
    expect(bodies).toHaveLength(2);
    expect(toCorners(joined(bodies)).joint).toBeUndefined();
    const { joint } = toCorners(joined(bodies), true);
    expect(new Set(joint!.filter((_, i) => i % 4 === 0))).toEqual(new Set([0, 1]));
  });
});
