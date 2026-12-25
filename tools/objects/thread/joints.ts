/**
 * Finds out what moves in a design, and writes its motions down as a few moments for each joint.
 *
 * A joint is a node of the design that some motion moves, or a bone. The picture never runs a
 * motion. It gets where every joint is at evenly spaced moments, and goes straight from one to the
 * next. How many moments that takes is measured here, on the corners themselves.
 */

import {
  BufferAttribute,
  Matrix4,
  Mesh,
  Quaternion,
  SkinnedMesh,
  Vector3,
  type Bone,
  type Object3D,
} from 'three';
import type { Motion } from '../../../buildings/motion';
import { REST, type MotionEntry } from '../../../src/view/objects/manifest.ts';
import { TRACK, type Tracks } from '../../../src/view/objects/tracks.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** Most joints of one object. */
export const MOST_JOINTS = 64;
/** Numbers of moments to try, the fewest first. */
const MOMENTS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128];
/** More than this many in a second only follow jerks that nobody sees. */
const MOMENTS_PER_SECOND = 56;
const FEW_MOMENTS = 24;
/** How far the end of a loop may be from its beginning, in meters. */
const LOOSE_METERS = 0.006;
/** Largest difference between the sizes of a joint along its axes. A breath needs 2 percent. */
const MOST_STRETCH = 0.05;
/** Moments of each motion in which joints are looked for. */
const LOOKS = 17;
/** Steps in which the feet of a gait are followed over the ground. */
const TREADS = 48;
/** What is no higher above the lowest point than this touches the ground, in meters. */
const TOUCH_METERS = 0.008;

/** Share of a body's way that its feet may slip. */
const MOST_SLIP = 0.06;

export interface Skin {
  /** From the corners of the mesh to the space of the object, around the bones at rest. */
  place: Matrix4;
  /** The two strongest joints of a corner, and the share of the first. */
  carriers: (corner: number) => [joint: number, second: number, share: number];
}

export interface Joints {
  count: number;
  jointOf: (mesh: Mesh) => number;
  skinOf: (mesh: SkinnedMesh) => Skin;
  /** Writes down all motions, once the corners are known. */
  tracksFor: (mesh: RawMesh, toleranceMeters: number) => Recorded;
}

export interface Recorded {
  tracks: Tracks;
  motions: Record<string, MotionEntry>;
  /** The number of each joint's bone, if all joints are bones of a single skeleton. */
  bones?: number[];
  /** With `bones`: see `JointsEntry`. */
  binds?: number[];
  /** Where every joint has gone in the moment of each motion that is farthest from rest. */
  farthest: Matrix4[][];
  /** The same for several moments of each motion. */
  seen: Matrix4[][];
  /** Every joint as the design was built, if a skin bends between them. */
  built: Matrix4[] | null;
  notes: string[];
}

interface Joint {
  /** Its place at rest. It turns around this point. */
  rest: Vector3;
  /** What moves its corners from rest to where they are now. */
  now: () => Matrix4;
  /** The skeleton that it belongs to and its number there, if it is a bone. */
  bone?: { skeleton: string; index: number; inverse: Matrix4 };
}

/** The first three rows of a matrix, to a hundredth of a millimeter. */
const rowsOf = ({ elements }: Matrix4): number[] =>
  [0, 1, 2].flatMap((row) =>
    [0, 4, 8, 12].map((column) => Math.round(elements[column + row]! * 1e5) / 1e5),
  );

/** Turn, place, and size of a joint. A point p goes to `turn * (p - rest) * size + place`. */
interface State {
  turn: Quaternion;
  place: Vector3;
  size: number;
}

/** What a design looks like before anything moves it. Returns how to go back there. */
function remember(root: Object3D): () => void {
  const back: (() => void)[] = [];
  root.traverse((node) => {
    const [place, turn, size] = [node.position.clone(), node.quaternion.clone(), node.scale.clone()];
    const [matrix, isAuto] = [node.matrix.clone(), node.matrixAutoUpdate];
    back.push(() => {
      node.position.copy(place);
      node.quaternion.copy(turn);
      node.scale.copy(size);
      node.matrix.copy(matrix);
      node.matrixAutoUpdate = isAuto;
      node.matrixWorldNeedsUpdate = true;
    });
  });
  return () => {
    for (const one of back) one();
    root.updateMatrixWorld(true);
  };
}

/** Counts how often the corners of a node have been changed. */
function versionOf(node: Object3D): number {
  if (!(node instanceof Mesh)) return 0;
  const position = (node as Mesh).geometry.getAttribute('position');
  return position instanceof BufferAttribute ? position.version : position.data.version;
}

const differs = (a: Matrix4, b: Matrix4): boolean =>
  a.elements.some((value, i) => Math.abs(value - b.elements[i]!) > 1e-6);

function stateOf(matrix: Matrix4, rest: Vector3, name: string): State {
  const size = new Vector3();
  const turn = new Quaternion();
  matrix.decompose(new Vector3(), turn, size);
  const middle = (size.x + size.y + size.z) / 3;
  if (size.x < 0 || Math.max(size.x, size.y, size.z) - Math.min(size.x, size.y, size.z) > MOST_STRETCH)
    throw new Error(`"${name}" stretches a part. Motions can turn, move, and evenly scale.`);
  return { turn, place: rest.clone().applyMatrix4(matrix), size: middle };
}

/** The state between two others, worked out in the way of the graphics card. */
function between(a: State, b: State, share: number): State {
  const mix = (p: number, q: number): number => p + (q - p) * share;
  return {
    turn: new Quaternion(
      mix(a.turn.x, b.turn.x),
      mix(a.turn.y, b.turn.y),
      mix(a.turn.z, b.turn.z),
      mix(a.turn.w, b.turn.w),
    ).normalize(),
    place: a.place.clone().lerp(b.place, share),
    size: mix(a.size, b.size),
  };
}

const moved = (point: Vector3, rest: Vector3, { turn, place, size }: State): Vector3 =>
  point.clone().sub(rest).applyQuaternion(turn).multiplyScalar(size).add(place);

/** For each joint, the corners that lie farthest out in several directions. */
function probesOf(mesh: RawMesh, count: number): Vector3[][] {
  const ways = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 1, 1],
    [1, -1, 1],
    [1, 1, -1],
    [1, -1, -1],
  ].flatMap(([x, y, z]) => [new Vector3(x, y, z), new Vector3(-x!, -y!, -z!)]);
  const found = Array.from({ length: count }, () =>
    ways.map(() => ({ far: -Infinity, at: new Vector3() })),
  );
  const p = new Vector3();
  for (let i = 0; i < mesh.corners.length; i += STRIDE) {
    p.fromArray(mesh.corners, i);
    for (const [joint, share] of [
      [mesh.corners[i + AT.joint]!, mesh.corners[i + AT.share]!],
      [mesh.corners[i + AT.second]!, 1 - mesh.corners[i + AT.share]!],
    ] as const) {
      // What a joint hardly carries tells nothing about how exact it has to be.
      if (joint === 0 || share < 0.25) continue;
      ways.forEach((way, k) => {
        const one = found[joint - 1]![k]!;
        const far = way.dot(p);
        if (far > one.far) {
          one.far = far;
          one.at.copy(p);
        }
      });
    }
  }
  return found.map((list) => list.filter(({ far }) => far > -Infinity).map(({ at }) => at));
}

/** Moves all corners of a mesh the way the graphics card does. Returns their places. */
export function posed(mesh: RawMesh, matrices: readonly Matrix4[]): RawMesh {
  const corners = mesh.corners.slice();
  const [p, n, q, m] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < corners.length; i += STRIDE) {
    const [first, second, share] = [
      corners[i + AT.joint]!,
      corners[i + AT.second]!,
      corners[i + AT.share]!,
    ];
    p.fromArray(mesh.corners, i);
    n.fromArray(mesh.corners, i + AT.facing);
    const [p0, n0] = [p.clone(), n.clone()];
    if (first > 0) {
      p.applyMatrix4(matrices[first - 1]!);
      n.transformDirection(matrices[first - 1]!);
    }
    if (share < 1) {
      q.copy(p0);
      m.copy(n0);
      if (second > 0) {
        q.applyMatrix4(matrices[second - 1]!);
        m.transformDirection(matrices[second - 1]!);
      }
      p.lerp(q, 1 - share);
      n.lerp(m, 1 - share).normalize();
    }
    p.toArray(corners, i);
    n.toArray(corners, i + AT.facing);
  }
  return { corners, indices: mesh.indices };
}

/**
 * How far the feet of a gait slip in one loop, in meters. In every step, whatever touches the
 * ground longest should stay where it is while the body moves over it.
 */
function slipOf(mesh: RawMesh, poses: readonly Matrix4[][], meters: number): number {
  const step = meters / (poses.length - 1);
  const places = poses.map((matrices) => posed(mesh, matrices).corners);
  let lowest = Infinity;
  for (const corners of places)
    for (let i = 1; i < corners.length; i += STRIDE) lowest = Math.min(lowest, corners[i]!);
  let slip = 0;
  for (let k = 1; k < places.length; k += 1) {
    const [before, after] = [places[k - 1]!, places[k]!];
    let least = Infinity;
    for (let i = 0; i < after.length; i += STRIDE) {
      if (Math.max(before[i + 1]!, after[i + 1]!) > lowest + TOUCH_METERS) continue;
      least = Math.min(
        least,
        Math.hypot(after[i]! - before[i]!, after[i + 2]! - before[i + 2]! + step),
      );
    }
    // A jump touches nothing for a while.
    if (least < Infinity) slip += least;
  }
  return slip;
}

/** Finds all joints. `turn` is how the root was turned after the design had been built. */
export function findJoints(
  root: Object3D,
  motions: Readonly<Record<string, Motion>>,
  turn: Matrix4,
): Joints {
  root.updateMatrixWorld(true);
  const goBack = remember(root);
  const backwards = turn.clone().invert();
  const atRest = new Map<Object3D, { local: Matrix4; world: Matrix4; version: number }>();
  root.traverse((node) => {
    const version = versionOf(node);
    atRest.set(node, { local: node.matrix.clone(), world: node.matrixWorld.clone(), version });
  });
  const poseAt = (motion: Motion, seconds: number): void => {
    motion.pose(seconds);
    root.updateMatrixWorld(true);
  };

  // What changes its place among its neighbors is moved by the design itself.
  const movers = new Set<Object3D>();
  for (const [name, motion] of Object.entries(motions)) {
    if (name === REST) throw new Error(`"${REST}" is the pose of an object without a motion.`);
    if (!(motion.seconds > 0)) throw new Error(`"${name}" takes no time.`);
    for (let i = 0; i < LOOKS; i += 1) {
      poseAt(motion, (i / (LOOKS - 1)) * motion.seconds);
      for (const [node, { local, version }] of atRest) {
        if (differs(node.matrix, local)) movers.add(node);
        if (versionOf(node) !== version)
          throw new Error(`"${name}" changes the corners of "${node.name}". Use bones instead.`);
      }
    }
  }
  if (movers.has(root))
    throw new Error('A motion moves the root. Whoever places an object moves it as a whole.');
  goBack();

  const joints: Joint[] = [];
  const add = (joint: Joint): number => {
    if (joints.length === MOST_JOINTS)
      throw new Error(`The object has more than ${MOST_JOINTS} joints.`);
    return joints.push(joint);
  };

  const nodes = new Map<Object3D, number>();
  const jointOf = (mesh: Object3D): number => {
    if (mesh instanceof SkinnedMesh) return 0;
    let mover: Object3D | null = mesh;
    while (mover && !movers.has(mover)) mover = mover.parent;
    if (!mover) return 0;
    const known = nodes.get(mover);
    if (known !== undefined) return known;
    const node = mover;
    const { world } = atRest.get(node)!;
    const inverse = world.clone().invert();
    const joint = add({
      rest: new Vector3().setFromMatrixPosition(world),
      now: () => node.matrixWorld.clone().multiply(inverse),
    });
    nodes.set(node, joint);
    return joint;
  };

  const bones = new Map<string, number>();
  let hasSkin = false;
  const skinOf = (mesh: SkinnedMesh): Skin => {
    hasSkin = true;
    const { skeleton, bindMatrix } = mesh;
    if (mesh.bindMode !== 'attached') throw new Error(`"${mesh.name}" is not attached to its bones.`);
    const boneJoint = (index: number): number => {
      const key = `${skeleton.uuid} ${index}`;
      const known = bones.get(key);
      if (known !== undefined) return known;
      const bone: Bone = skeleton.bones[index]!;
      if (!atRest.has(bone)) throw new Error(`The bone "${bone.name}" is not a part of the object.`);
      const inverse = skeleton.boneInverses[index]!.clone().multiply(backwards);
      const joint = add({
        rest: new Vector3().setFromMatrixPosition(inverse.clone().invert()),
        now: () => bone.matrixWorld.clone().multiply(inverse),
        bone: { skeleton: skeleton.uuid, index, inverse },
      });
      bones.set(key, joint);
      return joint;
    };
    const indices = mesh.geometry.getAttribute('skinIndex');
    const weights = mesh.geometry.getAttribute('skinWeight');
    return {
      place: turn.clone().multiply(bindMatrix),
      carriers: (corner) => {
        const shares = [0, 1, 2, 3]
          .map((k) => [boneOf(k), weights.getComponent(corner, k)] as const)
          .filter(([, share]) => share > 0)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 2);
        function boneOf(k: number): number {
          return weights.getComponent(corner, k) > 0
            ? boneJoint(indices.getComponent(corner, k))
            : 0;
        }
        const [first, second] = shares;
        if (!first) throw new Error(`No bone carries a corner of "${mesh.name}".`);
        if (!second) return [first[0], 0, 1];
        // Kept as the graphics card reads it, so that neighbors stay together to the last bit.
        const share = Math.round((first[1] / (first[1] + second[1])) * 255) / 255;
        return share === 1 ? [first[0], 0, 1] : [first[0], second[0], share];
      },
    };
  };

  const tracksFor = (mesh: RawMesh, tolerance: number): Recorded => {
    const probes = probesOf(mesh, joints.length);
    const notes: string[] = [];
    const entries: Record<string, MotionEntry> = {};
    const farthest: Matrix4[][] = [];
    const seen: Matrix4[][] = [];
    const states: State[][] = [];
    const matricesNow = (): Matrix4[] => joints.map(({ now }) => now());
    const record = (name: string, motion: Motion): void => {
      const known = new Map<number, Matrix4[]>();
      const at = (share: number): Matrix4[] => {
        let matrices = known.get(share);
        if (!matrices) {
          poseAt(motion, share * motion.seconds);
          matrices = matricesNow();
          known.set(share, matrices);
        }
        return matrices;
      };
      const statesAt = (share: number): State[] =>
        at(share).map((matrix, j) => stateOf(matrix, joints[j]!.rest, name));
      const offBetween = (a: readonly Vector3[], b: readonly Vector3[]): number =>
        a.reduce((most, p, i) => Math.max(most, p.distanceTo(b[i]!)), 0);
      if (motion.loops) {
        const [start, end] = [at(0), at(1)];
        const gap = Math.max(
          ...probes.map((list, j) =>
            offBetween(
              list.map((p) => p.clone().applyMatrix4(start[j]!)),
              list.map((p) => p.clone().applyMatrix4(end[j]!)),
            ),
          ),
          0,
        );
        if (gap > LOOSE_METERS)
          throw new Error(`"${name}" loops, but its end is ${(gap * 1000).toFixed(0)} mm from its beginning.`);
      }
      const trackOf = (moments: number): State[][] => {
        const list = Array.from({ length: moments + 1 }, (_, i) =>
          statesAt(motion.loops && i === moments ? 0 : i / moments),
        );
        // Two numbers stand for each turn. The closer one keeps the short way.
        for (let i = 1; i <= moments; i += 1)
          list[i]!.forEach(({ turn: next }, j) => {
            const { x, y, z, w } = next;
            if (next.dot(list[i - 1]![j]!.turn) < 0) next.set(-x, -y, -z, -w);
          });
        return list;
      };
      const errorOf = (track: State[][]): number => {
        const moments = track.length - 1;
        let worst = 0;
        for (let i = 0; i < moments; i += 1)
          for (const share of [0, 0.25, 0.5, 0.75]) {
            const truth = at((i + share) / moments);
            joints.forEach(({ rest }, j) => {
              const state = between(track[i]![j]!, track[i + 1]![j]!, share);
              for (const p of probes[j]!)
                worst = Math.max(
                  worst,
                  moved(p, rest, state).distanceTo(p.clone().applyMatrix4(truth[j]!)),
                );
            });
          }
        return worst;
      };
      let track: State[][] = [];
      let error = Infinity;
      const enough = Math.max(FEW_MOMENTS, motion.seconds * MOMENTS_PER_SECOND);
      for (const moments of MOMENTS.filter((count) => count <= enough)) {
        track = trackOf(moments);
        error = errorOf(track);
        if (error <= tolerance) break;
      }
      const moments = track.length - 1;
      notes.push(
        `${name}: ${joints.length} joints, ${moments} moments in ${motion.seconds} s, off by ${(error * 1000).toFixed(1)} mm`,
      );
      if (motion.meters !== undefined) {
        const slip = slipOf(
          mesh,
          Array.from({ length: TREADS + 1 }, (_, i) => at(i / TREADS)),
          motion.meters,
        );
        notes.push(`${name}: the feet slip ${(slip * 1000).toFixed(0)} mm in ${motion.meters} m`);
        if (slip > motion.meters * MOST_SLIP)
          throw new Error(
            `The feet of "${name}" slip ${(slip * 100).toFixed(0)} cm in ${motion.meters} m. Do they stand still on the ground while the body moves on?`,
          );
      }
      let most = -1;
      let far: Matrix4[] = [];
      for (let i = 0; i <= 8; i += 1) {
        const matrices = at(i / 8);
        const off = Math.max(
          0,
          ...probes.map((list, j) =>
            offBetween(list, list.map((p) => p.clone().applyMatrix4(matrices[j]!))),
          ),
        );
        if (off > most) [most, far] = [off, matrices];
        seen.push(matrices);
      }
      farthest.push(far);
      entries[name] = {
        seconds: motion.seconds,
        loops: motion.loops,
        ...(motion.meters === undefined ? {} : { meters: motion.meters }),
        moments,
        first: states.length,
      };
      states.push(...track);
    };
    goBack();
    const built = hasSkin ? matricesNow() : null;
    if (built) {
      // Bones rest in the pose that they were bound in. Nobody should be seen standing like that.
      record(REST, { seconds: 1, loops: true, pose: goBack });
      farthest.pop();
      notes.pop();
    }
    for (const [name, motion] of Object.entries(motions)) record(name, motion);
    goBack();
    const values = new Float32Array(states.length * joints.length * TRACK);
    states.forEach((list, i) =>
      list.forEach(({ turn: t, place, size }, j) =>
        values.set(
          [t.x, t.y, t.z, t.w, place.x, place.y, place.z, size],
          (i * joints.length + j) * TRACK,
        ),
      ),
    );
    const [one] = joints;
    const isBody =
      one?.bone &&
      joints.every(({ bone }) => bone?.skeleton === one.bone!.skeleton) &&
      !differs(turn, new Matrix4());
    return {
      ...(isBody && {
        bones: joints.map(({ bone }) => bone!.index),
        binds: joints.flatMap(({ bone }) => rowsOf(bone!.inverse)),
      }),
      tracks: {
        joints: joints.length,
        rests: Float32Array.from(joints.flatMap(({ rest }) => rest.toArray())),
        values,
      },
      motions: entries,
      farthest,
      seen,
      built,
      notes,
    };
  };

  return {
    get count() {
      return joints.length;
    },
    jointOf,
    skinOf,
    tracksFor,
  };
}
