import { type BufferGeometry, Vector3 } from 'three';
import { clamp01, lerp, loftLoops, place, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';

/**
 * The shape in numbers. x runs along the deck: the bow stands at the left (-x), the nose of the
 * envelope hangs over the right end. y = 0 is the top of the deck.
 */
export const DECK_DEPTH = 15;
export const DECK_CORNER = 0.9;
/** From the edge of the deck to the row in which masts and lines stand. */
export const EDGE_INSET = 0.9;
/** Lines and masts stand in this row, so all verticals of the platform share one plane. */
export const LINE_Z = 7.1;
/** Height of the plates in which three straps become one line. */
export const PLATE_Y = 8.9;
/** Distance between the holes of such a plate. */
const PLATE_PITCH = 0.21;
export const BELLY_Y = 11;

const HALF_WIDTH = 6.82;
const MIDDLE_Y = 14;
const RIDGE_LOW_Y = 17;
const RIDGE_RISE = 7.2;
const NOSE = { y: 15.1, radius: 0.75 };
/** Half of the flat strip on top, above which the spine runs. */
const CREST = 0.2;
/** Share of a section below its widest place. */
export const FLANK = 0.42;

export type Side = 1 | -1;

/** Where everything stands for one length of the deck. */
export interface Plan {
  half: number;
  bowX: number;
  noseX: number;
  /** Lines and cross beams, from left to right. The first one is the bow. */
  lineXs: readonly number[];
  /** Distance between two straps, and between two posts of the railing. */
  strapPitch: number;
  /** Straps over the envelope, from left to right. */
  strapXs: readonly number[];
  /** Where each strap hands its load to a line, in the same order. */
  loads: readonly Load[];
}

/** The place on the skin where a hoop ends in a ring, and the ring of the plate that pulls at it. */
export interface Load {
  x: number;
  share: number;
  /** On the front; the back is its mirror image. */
  hole: Vector3;
}

export function planFor(lengthMeters: number): Plan {
  const half = lengthMeters / 2;
  const reach = half - EDGE_INSET;
  const bays = Math.max(2, Math.round((reach * 2) / 7.4));
  const pitch = (reach * 2) / bays;
  const strapPitch = pitch / 3;
  const lineXs = Array.from({ length: bays + 1 }, (_, i) => -reach + i * pitch);
  const strapXs = Array.from({ length: bays * 3 + 1 }, (_, i) => -reach + (i + 1) * strapPitch);
  const plan: Plan = {
    half,
    bowX: -reach,
    noseX: reach + strapPitch * 1.75,
    lineXs,
    strapPitch,
    strapXs,
    loads: [],
  };
  // The strap next to the bow runs to the mast itself. The others gather in threes.
  const loads = strapXs.map((x, i): Load => {
    const line = lineXs[Math.floor((i + 2) / 3)]!;
    const hole =
      i === 0
        ? new Vector3(-reach + 0.34, PLATE_Y + 0.3, LINE_Z)
        : new Vector3(line + (((i + 2) % 3) - 1) * PLATE_PITCH, PLATE_Y + 0.12, LINE_Z);
    return { x, share: leavingShare(plan, x, hole), hole };
  });
  return { ...plan, loads };
}

/** The gate takes the bay next to the last line, where nothing hangs in the way of a ship. */
export const gateX = (plan: Plan): number => plan.lineXs.at(-1)! - plan.strapPitch * 1.5;

/** Where a tight strap leaves the skin: the first place from which it sees its plate. */
function leavingShare(plan: Plan, x: number, to: Vector3): number {
  for (let s = 0.95; s > 0.1; s -= 0.004) {
    const way = to.clone().sub(basePoint(plan, x, s, 1));
    if (way.dot(baseNormal(plan, x, s, 1)) >= 0) return s;
  }
  return FLANK;
}

/** How a blunt end closes: a quarter of a round, a little fuller than a circle. */
const closing = (share: number): number => Math.sqrt(1 - (1 - clamp01(share)) ** 2.3);

/** 0 at the nose, 1 at the bow. */
export const shareAt = (plan: Plan, x: number): number =>
  clamp01((plan.noseX - x) / (plan.noseX - plan.bowX));

export function ridgeY(plan: Plan, x: number): number {
  const u = shareAt(plan, x);
  return lerp(NOSE.y + NOSE.radius, RIDGE_LOW_Y + RIDGE_RISE * u ** 2.6, closing(u / 0.2));
}

/** The smooth skin, without swelling. s runs from the middle of the belly (0) to the ridge (1). */
export function basePoint(plan: Plan, x: number, s: number, side: Side): Vector3 {
  const u = shareAt(plan, x);
  const open = closing(u / 0.42);
  const width = lerp(NOSE.radius, HALF_WIDTH, open);
  const belly = lerp(NOSE.y - NOSE.radius, BELLY_Y, open);
  const middle = lerp(NOSE.y, MIDDLE_Y, open);
  const ridge = ridgeY(plan, x);
  if (s <= FLANK) {
    const angle = (s / FLANK) * (Math.PI / 2);
    return new Vector3(
      x,
      middle - (middle - belly) * Math.cos(angle),
      side * width * Math.sin(angle),
    );
  }
  const t = (s - FLANK) / (1 - FLANK);
  const rise = ridge - middle;
  // Toward the bow the skin is drawn up to the spine like a tent; at the nose it is simply round.
  const pull = u * u;
  const z = [width, width, CREST + (width - CREST) * lerp(0.5, 0.3, pull), CREST];
  const y = [middle, middle + rise * 0.52, ridge - rise * lerp(0.04, 0.27, pull), ridge];
  const weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
  const mix = (values: number[]): number =>
    values.reduce((sum, value, i) => sum + value * weights[i]!, 0);
  return new Vector3(x, mix(y), side * mix(z));
}

export function baseNormal(plan: Plan, x: number, s: number, side: Side): Vector3 {
  const e = 0.01;
  const [x0, x1] = [Math.max(plan.bowX, x - e), Math.min(plan.noseX - 0.002, x + e)];
  const [s0, s1] = [Math.max(0, s - e / 4), Math.min(1, s + e / 4)];
  const along = basePoint(plan, x1, s, side).sub(basePoint(plan, x0, s, side));
  const up = basePoint(plan, x, s1, side).sub(basePoint(plan, x, s0, side));
  return along.cross(up).multiplyScalar(side).normalize();
}

/** The nearest strap on each side of a place, and how far across the bay it is (0 to 1). */
export function bayAt(plan: Plan, x: number): { from: number; to: number; share: number } {
  const lines = [plan.bowX, ...plan.strapXs, plan.noseX];
  let bay = 0;
  while (bay < lines.length - 2 && x >= lines[bay + 1]!) bay += 1;
  const [from, to] = [lines[bay]!, lines[bay + 1]!];
  return { from, to, share: clamp01((x - from) / (to - from)) };
}

/** Half of a strap and a little more: up to here it presses the cloth flat. */
export const PRESSED = 0.1;
/** Beside the bow the cloth is flat below the hem and the ring that clamps it. */
export const CLAMPED = 0.4;

/** How far across the free part of a bay a place is, from 0 to 1. */
function freeAt(plan: Plan, x: number): number {
  const { from, to } = bayAt(plan, x);
  const start = from + (from <= plan.bowX + 0.001 ? CLAMPED : PRESSED);
  return clamp01((x - start) / (to - PRESSED - start));
}

/** Meters per unit of s at the ridge, to give the scallops one size everywhere. */
export const metersPerShare = (plan: Plan, x: number): number =>
  basePoint(plan, x, 1, 1).distanceTo(basePoint(plan, x, 0.96, 1)) / 0.04;

/** The skin ends below the spine in one shallow arch per bay; the lit lining shows through it. */
export function skinEdge(plan: Plan, x: number): number {
  const { from, to } = bayAt(plan, x);
  // Where the top is flat, the arch has to reach further down to be seen from the deck of a ship.
  const reach = 1.15 - 0.4 * shareAt(plan, x) ** 2;
  const depth =
    0.12 + reach * Math.min(1, (to - from) / 2.2) * Math.sin(freeAt(plan, x) * Math.PI) ** 0.75;
  // The last bay before the nose closes; there is no room for an arch.
  const isNose = to >= plan.noseX - 0.001;
  return 1 - (isNose ? 0.12 : depth) / metersPerShare(plan, x);
}

/** Meters of skin for one unit of s below the widest line, close enough for seams and patches. */
export const METERS_PER_SHARE = 17;
/** A sewn seam along the belly, so that the side people look up at is quilted too. */
export const BELLY_SEAM = 0.21;

/**
 * A band is sewn along the widest line and gives the load of the skin to the rings. Like every
 * cable between two supports it hangs in arches, here upward, because the gas pulls up.
 */
export function bandShare(plan: Plan, x: number): number {
  const { from, to, share } = bayAt(plan, x);
  const loadAt = (at: number): number => {
    const load = plan.loads.find((one) => Math.abs(one.x - at) < 0.01);
    return load?.share ?? (at < 0 ? plan.loads[0]!.share : FLANK);
  };
  const arch = 0.034 * Math.min(1, (to - from) / 2.4) * 4 * share * (1 - share);
  return lerp(loadAt(from), loadAt(to), share) + (to >= plan.noseX - 0.001 ? 0 : arch);
}

/** Skin between two straps swells in one full arc, and is held back by straps, seams, and loads. */
export function swellAt(plan: Plan, x: number, s: number): number {
  const { from, to, share } = bayAt(plan, x);
  const size = to - from;
  const pillow = (1 - (2 * freeAt(plan, x) - 1) ** 2) ** 0.72;
  const dip = (at: number): number => Math.exp(-(((s - at) * METERS_PER_SHARE) ** 2) / 0.05);
  const taper = smoothstep(0, 0.05, skinEdge(plan, x) - s);
  const band = bandShare(plan, x);
  const held = 1 - 0.3 * dip(band) - 0.26 * dip(BELLY_SEAM);
  // The patch around a ring is stiff, so the skin runs to it in a dimple.
  const nearest = share < 0.5 ? from : to;
  const isLoad = nearest > plan.bowX + 0.1 && nearest < plan.noseX - 0.1;
  const away = Math.hypot(x - nearest, (s - band) * METERS_PER_SHARE);
  const dimple = isLoad ? 1 - 0.75 * Math.exp(-((away / 0.55) ** 2)) : 1;
  const full = 0.3 * Math.min(1, size / 2.2);
  return full * pillow * (0.3 + 0.7 * taper) * held * dimple;
}

/** Webbing for places that nobody comes closer to than a few meters. It has no back. */
export function tape(path: readonly Spot[], width: number, thickness: number): BufferGeometry {
  const loops: Vector3[][] = [[], [], [], []];
  path.forEach(({ point, normal }, index) => {
    const before = path[Math.max(0, index - 1)]!.point;
    const after = path[Math.min(path.length - 1, index + 1)]!.point;
    const side = after
      .clone()
      .sub(before)
      .cross(normal)
      .normalize()
      .multiplyScalar(width / 2);
    const up = normal.clone().multiplyScalar(thickness);
    loops[0]!.push(point.clone().add(side));
    loops[1]!.push(point.clone().add(side).add(up));
    loops[2]!.push(point.clone().sub(side).add(up));
    loops[3]!.push(point.clone().sub(side));
  });
  return loftLoops(loops, { closed: false });
}

export function skinSpot(plan: Plan, x: number, s: number, side: Side, lift = 0): Spot {
  const normal = baseNormal(plan, x, s, side);
  return {
    point: basePoint(plan, x, s, side).addScaledVector(normal, swellAt(plan, x, s) + lift),
    normal,
  };
}

/**
 * A box with cut edges, for the many small plates and blocks: less than half the triangles of a
 * rounded one, and at this size nobody can tell the difference.
 */
export function cutBox(
  size: readonly [number, number, number],
  center: readonly [number, number, number],
  cut: number,
  rotation: [number, number, number] = [0, 0, 0],
): BufferGeometry {
  const half = size.map((length) => length / 2);
  const c = Math.min(cut, Math.min(...half) * 0.8);
  const [w, h] = [half[0]!, half[1]!];
  const ring = (inset: number, z: number): Vector3[] => {
    const [a, b] = [w - inset, h - inset];
    return [
      [a, b - c],
      [a - c, b],
      [c - a, b],
      [-a, b - c],
      [-a, c - b],
      [c - a, -b],
      [a - c, -b],
      [a, c - b],
    ].map(([x, y]) => new Vector3(x, y, z));
  };
  const d = half[2]!;
  const solid = loftLoops([ring(c * 0.6, -d), ring(0, c - d), ring(0, d - c), ring(c * 0.6, d)], {
    capStart: true,
    capEnd: true,
  }).toNonIndexed();
  solid.computeVertexNormals();
  return place(solid, [...center], rotation);
}
