import { type Color, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  clamp01,
  gridSurface,
  orientOutward,
  type PartBin,
  rope,
  smoothstep,
  softBox,
} from '../../objects/src/kit/shapes';

/** One place on the outline of a building, with the direction that leads away from it. */
export interface Station {
  at: Vector3;
  out: Vector3;
}

/** Places at one pitch along an outline, given as a function of a share from 0 to 1. */
export function stationsAlong(
  outline: (share: number) => Vector3,
  count: number,
  center: Vector3,
): Station[] {
  return Array.from({ length: count }, (_, i) => {
    const share = i / (count - 1);
    const at = outline(share).setY(0);
    const ahead = outline(Math.min(1, share + 0.002));
    const behind = outline(Math.max(0, share - 0.002));
    const out = new Vector3(ahead.z - behind.z, 0, behind.x - ahead.x).normalize();
    if (out.dot(at.clone().sub(center)) < 0) out.negate();
    return { at, out };
  });
}

/**
 * Soil that people heaped against a wall and wind has smoothed. `heightAt` is its height at the
 * wall for a share of the way along; where it is 0, the bank runs out.
 */
export function bank(
  parts: PartBin,
  footing: Footing,
  stations: readonly Station[],
  heightAt: (share: number) => number,
  options: { reachPerMeter?: number; insetMeters?: number; mostReachMeters?: number } = {},
): void {
  if (footing === 'deck') return;
  const { reachPerMeter = 2.6, insetMeters = 0.35, mostReachMeters = Infinity } = options;
  const steps = [-1, 0, 0.08, 0.18, 0.3, 0.44, 0.6, 0.78, 1];
  const rows = steps.map((u) =>
    stations.map(({ at, out }, i) => {
      const share = i / (stations.length - 1);
      const height = heightAt(share);
      // Nobody shovels a straight line.
      const uneven =
        1 + 0.16 * Math.sin(at.x * 1.7 + at.z * 1.3) + 0.09 * Math.sin(at.x * 3.9 - at.z * 2.9);
      const reach = Math.min(mostReachMeters, 0.25 + height * reachPerMeter * uneven);
      const along = u < 0 ? u * insetMeters : u * reach;
      const fall = 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, u) ** 0.86));
      const y = height * uneven * (0.45 * fall + 0.55 * fall ** 2.2);
      return at
        .clone()
        .addScaledVector(out, along)
        .setY(y - 0.012 - 0.05 * smoothstep(0.86, 1, u));
    }),
  );
  const geometry = gridSurface(rows);
  const normal = geometry.getAttribute('normal');
  let down = 0;
  for (let i = 0; i < normal.count; i += 1) down += normal.getY(i);
  parts.add('ground', down < 0 ? gridSurface(rows, { flip: true }) : geometry, PALETTE.linen);
}

/** A bag that arrived empty and was filled here. It lies in the soil and sags under its strap. */
export function sandbag(
  parts: PartBin,
  footing: Footing,
  options: {
    at: Vector3;
    out: Vector3;
    length: number;
    depth?: number;
    height?: number;
    /** Height of its lower side above the ground, for a second row. */
    rest?: number;
    seed: number;
    /** A painted band, as children leave one. */
    band?: Color;
    color?: Color;
  },
): void {
  if (footing === 'deck') return;
  const { at, out, length, depth = 0.6, height = 0.42, rest = 0, seed, band } = options;
  const icy = footing === 'ice';
  const base =
    options.color ?? (icy ? blend(PALETTE.ballast, PALETTE.linen, 0.55) : PALETTE.ballast);
  const aside = new Vector3(-out.z, 0, out.x);
  const rings = 12;
  const around = 12;
  const place = (u: number, angle: number): Vector3 => {
    const e = Math.abs(u * 2 - 1);
    const plan = Math.max(0, 1 - e ** 3.4) ** 0.42;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const across = Math.sign(cos) * Math.abs(cos) ** 0.8 * (depth / 2) * plan;
    const up = Math.sign(sin) * Math.abs(sin) ** 0.85;
    const crown = height * 0.6 * plan ** 0.75 * (1 + 0.06 * Math.sin(u * 7 + seed * 5));
    const dent = 0.1 * height * Math.exp(-((((u - 0.5) * length) / 0.09) ** 2)) * Math.max(0, sin);
    const y = height * 0.4 + (up > 0 ? crown * up - dent : height * 0.44 * plan ** 0.7 * up);
    return at
      .clone()
      .addScaledVector(aside, (u - 0.5) * length)
      .addScaledVector(out, across + 0.012 * Math.sin(u * 23 + seed * 3) * plan)
      .setY(rest + Math.max(rest > 0 ? 0 : -0.04, y));
  };
  const us = Array.from({ length: rings + 1 }, (_, i) => {
    const e = (2 * i) / rings - 1;
    return 0.5 + 0.5 * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.7);
  });
  // Paint ends at a line, so two rings lie close together there.
  if (band) us.push(0.326, 0.334, 0.666, 0.674);
  us.sort((a, b) => a - b);
  const rows = us.map((u) =>
    Array.from({ length: around }, (_, i) => place(u, (i / around) * Math.PI * 2)),
  );
  const tone = 0.92 + 0.16 * ((seed * 7.31) % 1);
  parts.add(
    'canvas',
    orientOutward(gridSurface(rows, { closed: true })),
    (position, normal, index) => {
      const u = us[Math.floor(index / around)]!;
      const isBand = band && Math.abs(u - 0.5) < 0.17;
      const low = 1 - smoothstep(rest, rest + height * 0.7, position.y);
      const cloth = isBand ? band : shade(base, tone);
      return blend(cloth, PALETTE.canvasSoil, clamp01(low * 0.55 + Math.max(0, normal.y) * 0.18));
    },
  );
  parts.add(
    'canvas',
    rope(
      us.map((u) => place(u, 0.55)),
      0.011,
      4,
    ),
    shade(PALETTE.webbing, 1.1),
  );
}

/** Blocks sawn from the ice, for a wall that keeps the wind out below a floor. */
export function iceBlock(
  parts: PartBin,
  at: Vector3,
  out: Vector3,
  length: number,
  height: number,
  seed: number,
): void {
  const turn = Math.atan2(out.x, out.z) + 0.05 * Math.sin(seed * 9);
  parts.add(
    'ground',
    softBox([length, height, 0.5], [at.x, height / 2 - 0.05, at.z], 0.05, [0, turn, 0], 2),
    shade(PALETTE.linen, 0.94 + 0.1 * Math.sin(seed * 4) ** 2),
  );
}
