/**
 * Plain versions of parts of the kit, for things that stand in rows of hundreds. They keep the
 * outline and the joint, and leave out what only an outstretched hand could feel.
 */

import { type BufferGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  loftLoops,
  orientOutward,
  type PartBin,
  smoothstep,
} from '../../objects/src/kit/shapes';

export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Points on a circle around the vertical axis. */
export const ringAt = (at: Vector3, radius: number, y: number, sides: number): Vector3[] =>
  Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2;
    return v(at.x + Math.cos(angle) * radius, y, at.z + Math.sin(angle) * radius);
  });

/**
 * Soil that lies against whatever stands in it: over the edge, highest just outside, and out to
 * the plain. `loop` is the outline on the ground.
 */
export function plainLip(
  parts: PartBin,
  footing: Footing,
  loop: readonly Vector3[],
  options: {
    height?: number;
    reach?: number;
    seed?: number;
    /** Two rows instead of three, for the foot of a post. */
    isSmall?: boolean;
    group?: string;
  } = {},
): void {
  if (footing === 'deck') return;
  const { height = 0.05, reach = 0.35, seed = 1, group = 'ground' } = options;
  const count = loop.length;
  const middle = loop.reduce((sum, p) => sum.add(p), v(0, 0, 0)).divideScalar(count);
  // Away from the outline, also where it is long and straight.
  const ways = loop.map((p, i) => {
    const [before, after] = [loop[(i + count - 1) % count]!, loop[(i + 1) % count]!];
    const way = v(after.z - before.z, 0, before.x - after.x).normalize();
    return way.dot(p.clone().sub(middle)) < 0 ? way.negate() : way;
  });
  const profile = [
    [-0.12, 0.7],
    [0.08, 1],
    [0.42, 0.4],
    [1, -0.12],
  ].filter((_, i) => !(options.isSmall && i === 2));
  const rows = profile.map(([out, up]) =>
    loop.map((p, i) => {
      const uneven = 1 + 0.3 * Math.sin(i * 1.9 + seed * 3.1) * Math.sin(i * 0.7 + seed);
      return p
        .clone()
        .addScaledVector(ways[i]!, out! * reach * uneven)
        .setY(up! * height * (up! > 0 ? uneven : 1));
    }),
  );
  // Its upper side has to be the front of the sheet, whichever way round the outline runs.
  const area = loop.reduce((sum, p, i) => {
    const next = loop[(i + 1) % count]!;
    return sum + p.x * next.z - next.x * p.z;
  }, 0);
  const soil = gridSurface(rows, { closed: true, flip: area < 0 });
  const normal = soil.getAttribute('normal');
  // The rim takes the light of the plain, so that no edge shows.
  for (let i = count * (profile.length - 1); i < normal.count; i += 1) normal.setXYZ(i, 0, 1, 0);
  parts.add(group, soil, PALETTE.linen);
}

/** A round plate that spreads a load. On ice it rides on a pad, on a deck on rubber. */
export function plainPlate(
  parts: PartBin,
  footing: Footing,
  at: Vector3,
  radius = 0.2,
  sides = 10,
  hasLip = true,
): void {
  const top = footing === 'ice' ? 0.07 : 0.035;
  parts.add(
    'hard',
    loftLoops(
      [
        [radius, -0.03],
        [radius - 0.01, top],
      ].map(([r, y]) => ringAt(at, r!, y!, sides)),
      { capEnd: true },
    ),
    shade(PALETTE.fitting, 1.3),
  );
  if (!hasLip) return;
  plainLip(parts, footing, ringAt(at, radius, 0, sides), {
    height: 0.045,
    reach: 0.22,
    isSmall: true,
    seed: at.x + at.z,
  });
}

const FROST = PALETTE.canvas.clone().setRGB(0.79, 0.86, 0.89);

/** A filled bag that has settled over the foot it holds down, flat below, gathered at its ends. */
export function plainBag(
  parts: PartBin,
  footing: Footing,
  options: {
    from: Vector3;
    to: Vector3;
    depth?: number;
    height?: number;
    /** Share along the bag where a strap or a tube presses it. */
    press?: number;
    seed?: number;
    /** Points along the bag and around it. */
    detail?: readonly [number, number];
    soil?: boolean;
  },
): void {
  if (footing === 'deck') return;
  const { from, to, depth = 0.56, height = 0.36, press, seed = 1, soil = true } = options;
  const [along, around] = options.detail ?? [9, 10];
  const aside = v(from.z - to.z, 0, to.x - from.x).normalize();
  const length = from.distanceTo(to);
  const plan = (u: number): number => Math.max(0, 1 - Math.abs(2 * u - 1) ** 3) ** 0.45;
  const at = (u: number, angle: number): Vector3 => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const wide = plan(u);
    const dent = press === undefined ? 0 : Math.exp(-((((u - press) * length) / 0.09) ** 2)) * 0.07;
    const swell = 1 + 0.07 * Math.sin(u * 7 + seed * 2.3);
    const up = Math.sign(sin) * Math.abs(sin) ** 0.8;
    const y = height * 0.4 + (up > 0 ? height * 0.6 * wide * swell - dent : height * 0.5) * up;
    const out = (depth / 2) * wide * Math.sign(cos) * Math.abs(cos) ** 0.8 * swell;
    return from.clone().lerp(to, u).addScaledVector(aside, out).setY(Math.max(-0.03, y));
  };
  const stations = Array.from({ length: along }, (_, i) => {
    const e = (2 * i) / (along - 1) - 1;
    return 0.5 + 0.5 * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.7);
  });
  const rows = stations.map((u) =>
    Array.from({ length: around }, (_, i) => at(u, ((i + 0.5) / around) * Math.PI * 2)),
  );
  const cloth = shade(PALETTE.ballast, 0.97 + 0.06 * Math.sin(seed * 5));
  parts.add('canvas', orientOutward(gridSurface(rows, { closed: true })), (p, n) => {
    const low = 1 - smoothstep(0, height * 0.75, p.y);
    const tone =
      footing === 'ice'
        ? blend(cloth, FROST, Math.min(0.85, 0.25 + 0.6 * Math.max(0, n.y)))
        : blend(cloth, PALETTE.canvasSoil, Math.min(1, low * 0.6 + Math.max(0, n.y) * 0.22));
    return tone.multiplyScalar(1 - 0.28 * (1 - smoothstep(0.02, 0.14, p.y)));
  });
  if (!soil) return;
  const outline = Array.from({ length: 11 }, (_, i) => {
    const angle = (i / 11) * Math.PI * 2;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return from
      .clone()
      .lerp(to, 0.5 + 0.47 * Math.sign(cos) * Math.abs(cos) ** 0.6)
      .addScaledVector(aside, (depth / 2 - 0.02) * Math.sign(sin) * Math.abs(sin) ** 0.6)
      .setY(0);
  });
  plainLip(parts, footing, outline, { height: 0.085, reach: 0.3, seed });
}

/** A tube along a path in space with few sides. Straight runs need only their two ends. */
export function thinTube(path: readonly Vector3[], radius: number, sides = 6): BufferGeometry {
  let normal = v(0, 1, 0);
  const rows = path.map((point, i) => {
    const along = path[Math.min(path.length - 1, i + 1)]!.clone()
      .sub(path[Math.max(0, i - 1)]!)
      .normalize();
    if (i === 0 && Math.abs(along.y) > 0.9) normal = v(1, 0, 0);
    normal = normal.clone().addScaledVector(along, -normal.dot(along)).normalize();
    const other = along.clone().cross(normal);
    return Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      return point
        .clone()
        .addScaledVector(normal, Math.cos(angle) * radius)
        .addScaledVector(other, Math.sin(angle) * radius);
    });
  });
  return orientOutward(gridSurface(rows, { closed: true }));
}
