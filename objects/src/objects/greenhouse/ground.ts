import { type BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { ballastBag, boxLoop, contactShade, type GroundAt } from '../../kit/soft-parts';
import { addBlocks } from './blocks';
import { BAY_METERS, type Hull, NECK_METERS } from './form';
import { TrimmingBin } from './trim';

const FRONT_METERS = 2.42;
const BACK_METERS = -1.86;
const INSET_METERS = 0.3;

const CORNER_METERS = 0.5;
const leftOf = (hull: Hull): number => hull.end - 0.12;
const rightOf = (hull: Hull): number => hull.crateBack + 0.05;

/** The bank follows the sleeve, which narrows to the mouth of the crate. */
const narrows = (hull: Hull, x: number): number =>
  smoothstep(hull.start - 0.05, hull.crateBack + 0.05, x);
const frontAt = (hull: Hull, x: number): number => FRONT_METERS - 0.5 * narrows(hull, x);
const backAt = (hull: Hull, x: number): number => BACK_METERS + 0.82 * narrows(hull, x);

/**
 * Soil leans on the foot of the skin: as high as a hand at the bags, up to the shin at the back,
 * where the wind brings it. It keeps the draft out, and the warmth of the beds in.
 */
export function bankOf(hull: Hull): GroundAt {
  const [left, right] = [leftOf(hull), rightOf(hull)];
  const wallHeight = (x: number, z: number): number => {
    const back = smoothstep(1.2, -1.2, z) * smoothstep(right + 0.5, right - 0.6, x);
    return lerp(0.075, 0.24 + 0.035 * Math.sin(x * 1.9), back);
  };
  const distance = (x: number, z: number): number => {
    const qx = Math.max(left + CORNER_METERS - x, 0);
    const qz = Math.max(
      z - frontAt(hull, x) + CORNER_METERS,
      backAt(hull, x) + CORNER_METERS - z,
      0,
    );
    return Math.max(0, Math.hypot(qx, qz) - CORNER_METERS);
  };
  return (x, z) => {
    const away = distance(x, z);
    const wall = wallHeight(x, z);
    const run = 0.45 + wall * 4.6 * (1 + 0.16 * Math.sin(x * 1.3 + z * 0.8));
    // At the crate it runs out over a hand's breadth, so that no cut face shows.
    const end = smoothstep(right + 0.02, right - 0.3, x);
    return wall * end * Math.max(0, 1 - away / run) ** 2.1;
  };
}

function addBank(parts: PartBin, hull: Hull): GroundAt {
  const [left, right, corner] = [leftOf(hull), rightOf(hull), CORNER_METERS];
  const heightAt = bankOf(hull);
  const stations: { at: Vector3; out: Vector3 }[] = [];
  const line = (from: Vector3, to: Vector3, out: Vector3, count: number): void => {
    for (let i = 0; i <= count; i += 1) {
      const point = from.clone().lerp(to, i / count);
      if (out.x === 0) point.z = out.z > 0 ? frontAt(hull, point.x) : backAt(hull, point.x);
      stations.push({ at: point, out });
    }
  };
  const bend = (x: number, z: number, from: number, to: number): void => {
    for (let i = 1; i < 8; i += 1) {
      const angle = lerp(from, to, i / 8);
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      stations.push({ at: new Vector3(x, 0, z).addScaledVector(out, corner), out });
    }
  };
  const long = hull.bays * 5 + 6;
  const at = (x: number, z: number): Vector3 => new Vector3(x, 0, z);
  line(at(right, FRONT_METERS), at(left + corner, FRONT_METERS), at(0, 1), long);
  bend(left + corner, FRONT_METERS - corner, Math.PI / 2, Math.PI);
  line(at(left, FRONT_METERS - corner), at(left, BACK_METERS + corner), at(-1, 0), 14);
  bend(left + corner, BACK_METERS + corner, Math.PI, Math.PI * 1.5);
  line(at(left + corner, BACK_METERS), at(right, BACK_METERS), at(0, -1), long);
  const rings = 11;
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const u = (ring / rings) ** 1.3;
    return stations.map(({ at: from, out }) => {
      const point = from.clone();
      const reach =
        0.75 + 1.75 * smoothstep(0.8, -1.4, from.z) * smoothstep(right, right - 2, from.x);
      point.addScaledVector(out, u * (reach + INSET_METERS) - INSET_METERS);
      const height = heightAt(point.x, point.z) * (1 - smoothstep(0.82, 1, u));
      return point.setY(height - 0.008);
    });
  });
  parts.add('ground', smooth(gridSurface(rows, { flip: false }), heightAt), PALETTE.linen);
  return heightAt;
}

/** Normals of the soil itself, so that light does not show the grid. */
function smooth(
  geometry: BufferGeometry,
  heightAt: (x: number, z: number) => number,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const e = 0.04;
  for (let i = 0; i < position.count; i += 1) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    const share = clamp01(smoothstep(0.002, 0.07, position.getY(i)));
    const normal = new Vector3(
      (heightAt(x - e, z) - heightAt(x + e, z)) * share,
      2 * e,
      (heightAt(x, z - e) - heightAt(x, z + e)) * share,
    ).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geometry;
}

/**
 * Each strap runs down over the back of one bag and presses it into the ground, so the bags lie
 * under the straps and not between them. They were filled by hand: no two are equally long or full.
 */
function addBags(
  parts: PartBin,
  hull: Hull,
  footing: Footing,
  random: () => number,
  groundAt?: GroundAt,
): void {
  const straps = hull.straps.slice(0, -1);
  const jitter = (by: number): number => (random() - 0.5) * 2 * by;
  // Places where one bag ends and the next begins. The outer two reach to the crate and the hoop.
  const joints = [
    0.3,
    ...straps.slice(1).map((a) => a - BAY_METERS / 2 + jitter(0.13)),
    hull.length - 0.2,
  ];
  straps.forEach((a, i) => {
    const [from, to] = [joints[i]! + 0.012, joints[i + 1]! - 0.012];
    const place = (at: number, aside: number): Vector3 => {
      const along = smoothstep(0.1, NECK_METERS + 0.1, at);
      return new Vector3(hull.crateBack - at, -0.045, lerp(2.02, 2.34, along) + aside);
    };
    const long = to - from;
    // The back of a bag and its collar lie against the rail, and its belly lies in the soil.
    const outOfSight = new TrimmingBin(parts, ({ x, y, z }, group) => {
      const behind = z - place(hull.crateBack - x, 0).z;
      if (group !== 'canvas') return behind < -0.1;
      return (behind < -0.1 && y < 0.24) || y < (groundAt?.(x, z) ?? 0) - 0.01;
    });
    ballastBag(outOfSight, footing, {
      from: place(from, jitter(0.025)),
      to: place(to, jitter(0.025)),
      outward: new Vector3(0, 0, 1),
      depthMeters: 0.56 + random() * 0.07,
      // What a short bag lacks in length it has in height.
      heightMeters: 0.365 + (1.05 - long) * 0.1 + random() * 0.05,
      presses: [(a - from) / long],
      pressMeters: 0.05,
      detail: 0.5,
      collarReachMeters: 0.12,
      tone: 0.92 + random() * 0.13,
      seed: random() * 9,
      ...(groundAt && { groundAt }),
    });
  });
}

export function addGround(
  parts: PartBin,
  hull: Hull,
  footing: Footing,
  random: () => number,
): void {
  const isDeck = footing === 'deck';
  const groundAt = isDeck ? undefined : addBank(parts, hull);
  // The dark line of contact follows the front of the bags, or the rail where there are none.
  const front = isDeck ? 2.12 : 2.57;
  const back = isDeck ? 1.9 : 1.97;
  const loop = boxLoop(
    new Vector3((hull.start + hull.end) / 2, 0, (front - back) / 2),
    hull.start - hull.end + 0.12,
    front + back,
    0.2,
  );
  contactShade(parts, loop, {
    reachMeters: 0.24,
    strength: 0.75,
    liftMeters: isDeck ? 0.003 : 0.008,
    detail: 0.22,
    ...(groundAt && { groundAt }),
  });
  // The sleeve narrows to the crate, and so does its line of contact.
  const places = Array.from({ length: 7 }, (_, i) => lerp(0.02, NECK_METERS, i / 6));
  const foot = (a: number, side: 1 | -1): Vector3 => {
    const { point } = hull.base(a, 0, side);
    return point.setZ(point.z + side * 0.04).setY(0);
  };
  const sleeve = [
    ...places.map((a) => foot(a, 1)),
    ...[...places].reverse().map((a) => foot(a, -1)),
  ];
  contactShade(parts, sleeve, {
    reachMeters: 0.22,
    strength: 0.75,
    liftMeters: isDeck ? 0.003 : 0.01,
    detail: 0.4,
    ...(groundAt && { groundAt }),
  });
  if (footing === 'ice' && groundAt) addBlocks(parts, hull, random, groundAt);
  else addBags(parts, hull, footing, random, groundAt);
}
