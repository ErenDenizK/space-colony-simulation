import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import type { Field } from './sculpt';

export type Pinch = readonly [place: number, halfWidth: number];
export const sewn = (...places: number[]): Pinch[] => places.map((place) => [place, 0]);

/**
 * Cloth between two pinches swells; under a strap it is pressed flat over the width of the webbing,
 * so the webbing lies in a valley and the quilt stands up on both sides of it.
 */
export function swell(at: number, pinches: readonly Pinch[], height: number): number {
  for (let i = 0; i + 1 < pinches.length; i += 1) {
    const low = pinches[i]![0] + pinches[i]![1];
    const high = pinches[i + 1]![0] - pinches[i + 1]![1];
    if (at <= low || at >= high) continue;
    const u = (2 * (at - low)) / (high - low) - 1;
    // Short quilts hold less filling than long ones.
    return height * Math.min(1, (high - low) / 0.1) * (1 - Math.abs(u) ** 2.4);
  }
  return 0;
}

/** Rings lie exactly on the seams, and between them only where the swelling needs them. */
export function stations(
  pinches: readonly Pinch[],
  from: number,
  to: number,
  extra: readonly number[] = [],
): number[] {
  const list = [from, to, ...extra];
  pinches.forEach(([place, half], i) => {
    list.push(place - half, place + half);
    const next = pinches[i + 1];
    if (!next) return;
    const [low, high] = [place + half, next[0] - next[1]];
    const shares = high - low > 0.11 ? [0.09, 0.27, 0.5, 0.73, 0.91] : [0.13, 0.5, 0.87];
    list.push(...shares.map((share) => low + (high - low) * share));
  });
  return list
    .filter((s) => s >= from && s <= to)
    .sort((a, b) => a - b)
    .filter((s, i, all) => i === 0 || s - all[i - 1]! > 0.0015);
}

export interface TubeShape {
  /** The bones. Station 0 is `joints[origin]`; stations count bone lengths, also in a bend. */
  joints: readonly Vector3[];
  origin: number;
  radius: (station: number) => number;
  pinches: readonly Pinch[];
  height: number;
  /** Radius of the bend at each joint, compared with the radius of the tube. */
  tightness?: readonly number[];
}

export interface Tube {
  field: Field;
  stationOf: (point: Vector3) => number;
  /** Half the length of the bend at a joint, in stations. */
  bendAt: (joint: number) => number;
  net: (from: number, to: number, sides: number) => BufferGeometry;
}

/**
 * A sleeve or a trouser leg: quilted cloth around a line that rounds every joint. The line bends in
 * an arc that is wider than the tube, so the rings of the net fan out in an elbow and never cross.
 */
export function createTube(shape: TubeShape): Tube {
  const { joints, origin, radius, pinches, height, tightness } = shape;
  const lengths = joints.slice(1).map((joint, i) => joint.distanceTo(joints[i]!));
  const placeOf = (joint: number): number =>
    lengths.slice(0, joint).reduce((sum, l) => sum + l, 0) -
    lengths.slice(0, origin).reduce((sum, l) => sum + l, 0);
  const along = joints.slice(1).map((joint, i) => joint.clone().sub(joints[i]!).normalize());
  const thick = (s: number): number => radius(s) + swell(s, pinches, height);
  const bends = joints.map((_, j) => {
    if (j === 0 || j === joints.length - 1) return { half: 0, angle: 0 };
    const angle = along[j - 1]!.angleTo(along[j]!);
    const wanted = (tightness?.[j] ?? 1.12) * (radius(placeOf(j)) + height) * Math.tan(angle / 2);
    return { half: Math.min(wanted, lengths[j - 1]! * 0.6, lengths[j]! * 0.6), angle };
  });

  const lineAt = (s: number): { center: Vector3; tangent: Vector3 } => {
    for (let j = 1; j + 1 < joints.length; j += 1) {
      const { half, angle } = bends[j]!;
      const u = s - placeOf(j);
      if (Math.abs(u) >= half || angle < 1e-3) continue;
      const turned = ((u / half + 1) / 2) * angle;
      const bow = half / Math.tan(angle / 2);
      const start = joints[j]!.clone().addScaledVector(along[j - 1]!, -half);
      const inward = along[j]!.clone()
        .addScaledVector(along[j - 1]!, -Math.cos(angle))
        .normalize();
      return {
        center: start
          .addScaledVector(along[j - 1]!, bow * Math.sin(turned))
          .addScaledVector(inward, bow * (1 - Math.cos(turned))),
        tangent: along[j - 1]!.clone()
          .multiplyScalar(Math.cos(turned))
          .addScaledVector(inward, Math.sin(turned)),
      };
    }
    let bone = 0;
    while (bone + 1 < along.length && s > placeOf(bone + 1)) bone += 1;
    return {
      center: joints[bone]!.clone().addScaledVector(along[bone]!, s - placeOf(bone)),
      tangent: along[bone]!.clone(),
    };
  };

  // For questions about distance, a bend of a few straight pieces is close enough.
  const marks = joints.flatMap((_, j) => {
    const { half } = bends[j]!;
    const place = placeOf(j);
    return half > 0.004
      ? [-1, -0.6, -0.2, 0.2, 0.6, 1].map((share) => place + share * half)
      : [place];
  });
  const line = marks.map((s) => lineAt(s).center);
  const nearest = (x: number, y: number, z: number): { station: number; distance: number } => {
    let best = Infinity;
    let station = 0;
    for (let i = 0; i + 1 < line.length; i += 1) {
      const [a, b] = [line[i]!, line[i + 1]!];
      const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      const [px, py, pz] = [x - a.x, y - a.y, z - a.z];
      const share = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz);
      const t = Math.min(1, Math.max(0, share));
      const square = (px - dx * t) ** 2 + (py - dy * t) ** 2 + (pz - dz * t) ** 2;
      if (square >= best) continue;
      best = square;
      station = marks[i]! + (marks[i + 1]! - marks[i]!) * t;
    }
    return { station, distance: Math.sqrt(best) };
  };

  return {
    field: (x, y, z) => {
      const { station, distance } = nearest(x, y, z);
      return distance > 0.2 ? distance - 0.1 : distance - thick(station);
    },
    stationOf: (p) => nearest(p.x, p.y, p.z).station,
    bendAt: (joint) => bends[joint]!.half,
    net: (from, to, sides) => {
      const x = new Vector3();
      // A bend needs a ring for every 17 degrees or its outline shows corners.
      const turns = bends.flatMap(({ half, angle }, j) => {
        const count = angle > 0.5 ? Math.ceil(angle / 0.3) : 0;
        return Array.from(
          { length: count },
          (_, i) => placeOf(j) + half * ((2 * i + 1) / count - 1),
        );
      });
      const loops = stations(pinches, from, to, turns).map((s, i) => {
        const { center, tangent } = lineAt(s);
        if (i === 0) x.set(tangent.y, tangent.z, tangent.x);
        // Carried along the line without twist.
        x.addScaledVector(tangent, -x.dot(tangent)).normalize();
        const z = x.clone().cross(tangent);
        const r = thick(s);
        return Array.from({ length: sides }, (_, k) => {
          const angle = (k / sides) * Math.PI * 2;
          return center
            .clone()
            .addScaledVector(x, Math.cos(angle) * r)
            .addScaledVector(z, Math.sin(angle) * r);
        });
      });
      return skinOf(loops);
    },
  };
}

/** One skin over closed rings, without a seam where a ring closes. */
export function skinOf(loops: readonly (readonly Vector3[])[]): BufferGeometry {
  const sides = loops[0]!.length;
  const position = new Float32Array(loops.length * sides * 3);
  loops.flat().forEach((p, i) => p.toArray(position, i * 3));
  const index: number[] = [];
  for (let row = 0; row + 1 < loops.length; row += 1)
    for (let k = 0; k < sides; k += 1) {
      const next = (k + 1) % sides;
      const [a, b] = [row * sides + k, row * sides + next];
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Which way the rings run is up to the caller, so the first face decides.
  const normal = new Vector3().fromBufferAttribute(geometry.getAttribute('normal'), sides);
  const middle = loops[1]!.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(sides);
  if (normal.dot(loops[1]![0]!.clone().sub(middle)) < 0) {
    for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1]!, index[i]!];
    geometry.setIndex(index);
    geometry.computeVertexNormals();
  }
  return geometry;
}

/** Leaves out the faces whose three corners all meet a condition, after the light is computed. */
export function without(
  geometry: BufferGeometry,
  hidden: (point: Vector3) => boolean,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const p = new Vector3();
  const gone = Array.from({ length: position.count }, (_, i) =>
    hidden(p.fromBufferAttribute(position, i)),
  );
  const old = [...geometry.index!.array];
  const kept: number[] = [];
  for (let i = 0; i < old.length; i += 3) {
    const face = old.slice(i, i + 3);
    if (!face.every((v) => gone[v])) kept.push(...face);
  }
  geometry.setIndex(kept);
  return geometry;
}
