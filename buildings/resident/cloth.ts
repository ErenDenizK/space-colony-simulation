import { Color, Vector3 } from 'three';
import { clamp01, smoothstep } from '../../objects/src/kit/shapes';
import { curve, type Field, slopeAt } from '../../objects/src/objects/person/sculpt';

/** Soft forms of cloth: sleeves and trouser legs around bent limbs, and what is worn on the trunk. */

export type Keys = readonly (readonly [at: number, value: number])[];

/** A limb, seen from a point near it. */
export interface Place {
  /** Way along the limb, in meters from its first joint. */
  station: number;
  distance: number;
  /** 1 on the inner side of a bent joint, -1 on its outer side, 0 away from any bend. */
  inward: number;
}

export interface Tube {
  at: (x: number, y: number, z: number) => Place;
  /** Stations of the joints. */
  joints: readonly number[];
}

/** A line through joints that is rounded at each of them, as thick cloth rounds it. */
export function tube(joints: readonly Vector3[], round = 0.055): Tube {
  const lengths = joints.slice(1).map((joint, i) => joint.distanceTo(joints[i]!));
  const stations = joints.map((_, j) => lengths.slice(0, j).reduce((sum, l) => sum + l, 0));
  const line: { p: Vector3; station: number; toward: Vector3 }[] = [];
  joints.forEach((joint, j) => {
    const before = joints[j - 1];
    const after = joints[j + 1];
    const none = new Vector3();
    if (!before || !after) {
      line.push({ p: joint.clone(), station: stations[j]!, toward: none });
      return;
    }
    const half = Math.min(round, lengths[j - 1]! * 0.45, lengths[j]! * 0.45);
    const from = joint.clone().lerp(before, half / lengths[j - 1]!);
    const to = joint.clone().lerp(after, half / lengths[j]!);
    // Twice the sine of half the bend: nothing in a straight arm, much in a folded one.
    const inner = from.clone().add(to).addScaledVector(joint, -2).divideScalar(half);
    const strength = Math.min(1, inner.length() * 0.9);
    inner.normalize().multiplyScalar(strength);
    for (let i = 0; i <= 5; i += 1) {
      const t = i / 5;
      line.push({
        p: from.clone().lerp(joint, t).lerp(joint.clone().lerp(to, t), t),
        station: stations[j]! + half * (2 * t - 1),
        toward: inner,
      });
    }
  });
  const place: Place = { station: 0, distance: 0, inward: 0 };
  return {
    joints: stations,
    at: (x, y, z) => {
      let best = Infinity;
      for (let i = 0; i + 1 < line.length; i += 1) {
        const [a, b] = [line[i]!, line[i + 1]!];
        const [dx, dy, dz] = [b.p.x - a.p.x, b.p.y - a.p.y, b.p.z - a.p.z];
        const [px, py, pz] = [x - a.p.x, y - a.p.y, z - a.p.z];
        const share = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-12);
        const t = clamp01(share);
        const [ox, oy, oz] = [px - dx * t, py - dy * t, pz - dz * t];
        const square = ox * ox + oy * oy + oz * oz;
        if (square >= best) continue;
        best = square;
        place.station = a.station + (b.station - a.station) * t;
        const [u, v] = [a.toward, b.toward];
        const along =
          ox * (u.x + (v.x - u.x) * t) +
          oy * (u.y + (v.y - u.y) * t) +
          oz * (u.z + (v.z - u.z) * t);
        place.inward = along / (Math.sqrt(square) + 1e-6);
      }
      place.distance = Math.sqrt(best);
      return place;
    },
  };
}

/** Cloth that is caught in a bend stands up in two or three folds on the inner side. */
export function bunched({ station, inward }: Place, joint: number, depth: number): number {
  const off = station - joint;
  if (Math.abs(off) > 0.13 || inward <= 0) return 0;
  const wave = Math.cos((off / 0.05) * Math.PI * 2);
  return depth * inward * (1 - 0.6 * inward) * wave * Math.exp(-((off / 0.05) ** 2));
}

/** Cloth that is longer than the limb gathers in soft rings above the place that holds it. */
export function gathered(station: number, end: number, depth: number, pitch = 0.042): number {
  const above = end - station;
  if (above < 0 || above > pitch * 3.4) return 0;
  const fade = smoothstep(pitch * 3.4, pitch * 0.6, above) * smoothstep(0, pitch * 0.35, above);
  return depth * fade * (0.55 - 0.45 * Math.cos((above / pitch) * Math.PI * 2));
}

/** One height of a trunk: half its width, half its depth, and how far it stands forward. */
export type Section = readonly [y: number, half: number, deep: number, forward?: number];

/** A body of rounded boxes stacked along y. Beyond its ends it goes on unchanged. */
export function stack(sections: readonly Section[], power = 2.5): Field {
  const half = curve(sections.map(([y, a]) => [y, a]));
  const deep = curve(sections.map(([y, , b]) => [y, b]));
  const forward = curve(sections.map(([y, , , z = 0]) => [y, z]));
  return (x, y, z) => {
    const [a, b] = [half(y), deep(y)];
    const [u, v] = [Math.abs(x) / a, Math.abs(z - forward(y)) / b];
    const sum = u ** power + v ** power;
    if (sum < 0.02) return -Math.min(a, b) * 0.8;
    const k = sum ** (1 / power);
    // Divided by its slope, the measure comes close to a distance.
    const steep = (k / sum) * Math.hypot(u ** (power - 1) / a, v ** (power - 1) / b);
    return Math.max((k - 1) / steep, -Math.min(a, b) * 0.8);
  };
}

/** How deep a place lies in a fold: 0 on an open face, 1 where cloth touches cloth. */
export function depthOf(field: Field, p: Vector3, n: Vector3, height: number): number {
  const steep = Math.max(0.3, slopeAt(field, p, SLOPE).length());
  const free = field(p.x + n.x * height, p.y + n.y * height, p.z + n.z * height);
  return clamp01(1 - free / (height * steep));
}
const SLOPE = new Vector3();

/**
 * Colors of cloth, skin, and hair are left to the picture, which gives each person their own. Here
 * they are white, and only what is darker or warmer than the rest is painted.
 */
export const gray = (value: number): Color => new Color(value, value, value);

/** Folds are darker than open cloth, for light hardly finds its way into them. */
export const folded =
  (field: Field, strength = 0.5, height = 0.012) =>
  (p: Vector3, n: Vector3): Color =>
    gray(
      Math.max(
        0.42,
        1 -
          strength * depthOf(field, p, n, height) -
          0.5 * strength * depthOf(field, p, n, height * 3),
      ),
    );

/** Points around a trunk or a limb where a field ends, for hems, collars, and seams that lie on it. */
export function around(
  field: Field,
  center: Vector3,
  right: Vector3,
  front: Vector3,
  count: number,
  lift: number,
): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const ray = right
      .clone()
      .multiplyScalar(Math.sin(angle))
      .addScaledVector(front, Math.cos(angle));
    let [low, high] = [0, 0.5];
    // From outside inward, so that an arm beside the trunk does not count.
    for (let r = 0; r < 0.5; r += 0.004) {
      const p = center.clone().addScaledVector(ray, r);
      if (field(p.x, p.y, p.z) > 0) {
        high = r;
        low = Math.max(0, r - 0.004);
        break;
      }
    }
    for (let step = 0; step < 8; step += 1) {
      const middle = (low + high) / 2;
      const p = center.clone().addScaledVector(ray, middle);
      if (field(p.x, p.y, p.z) > 0) high = middle;
      else low = middle;
    }
    return center.clone().addScaledVector(ray, low + lift);
  });
}
