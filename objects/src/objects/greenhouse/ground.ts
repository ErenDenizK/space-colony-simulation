import { type BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { boxLoop, contactShade, type GroundAt } from '../../kit/soft-parts';
import { addBlocks } from './blocks';
import { type Hull, NECK_METERS } from './form';

const FRONT_METERS = 2.38;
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
 * Soil leans on the foot of the skin: as high as a hand at the curb, up to the shin at the back,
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
    for (let i = 1; i < 5; i += 1) {
      const angle = lerp(from, to, i / 5);
      const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      stations.push({ at: new Vector3(x, 0, z).addScaledVector(out, corner), out });
    }
  };
  const long = hull.bays * 2 + 3;
  const at = (x: number, z: number): Vector3 => new Vector3(x, 0, z);
  line(at(right, FRONT_METERS), at(left + corner, FRONT_METERS), at(0, 1), long);
  bend(left + corner, FRONT_METERS - corner, Math.PI / 2, Math.PI);
  line(at(left, FRONT_METERS - corner), at(left, BACK_METERS + corner), at(-1, 0), 6);
  bend(left + corner, BACK_METERS + corner, Math.PI, Math.PI * 1.5);
  line(at(left + corner, BACK_METERS), at(right, BACK_METERS), at(0, -1), long);
  const rings = 7;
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

export function addGround(
  parts: PartBin,
  hull: Hull,
  footing: Footing,
  random: () => number,
): void {
  const isDeck = footing === 'deck';
  const groundAt = isDeck ? undefined : addBank(parts, hull);
  // The dark line of contact follows the front of the curb.
  const front = 2.38;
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
}
