import type { BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { compact, toward, uneven, v3 } from './make';
import { houseTop, RAISED, type Site, spineTop } from './site';

export type HeightAt = (x: number, z: number) => number;

/** The larger of two heights, with a rounded valley between them. */
function smoothMax(a: number, b: number, softness: number): number {
  const share = Math.max(softness - Math.abs(a - b), 0) / softness;
  return Math.max(a, b) + share * share * softness * 0.25;
}

/** The heap that closes over the house within a generation. */
export interface HillPlan {
  /** Inner face of the wall that holds it at the tall end. */
  left: number;
  /** Line of the low wall along its back, and how high the heap stands there. */
  back: number;
  backMeters: number;
  /** Line of the edge over the front, and its height. */
  front: number;
  frontMeters: number;
  /** Air left between the cloth and the heap. */
  gap: number;
  /** Where the heap ends, beside the crate. The door and the radiator stay in the open. */
  court: number;
}

/** Lines of the steps that hold the heap over the front, from the edge up to the ridge. */
export const TERRACES = [2.3, 1.62, 0.94] as const;
/** Rise of one step, and of the soil between two of them for each meter. */
const [STEP_METERS, TREAD_SLOPE] = [0.42, 0.2];

/** Height of the foot of a step. Each runs level, so it ends where the heap has sunk to it. */
export const terraceFoot = (plan: HillPlan, step: number): number =>
  plan.frontMeters + TREAD_SLOPE * (plan.front - TERRACES[step]!) + step * STEP_METERS;

/** How high a step stands at a place: its full rise near the tall end, and 0 where it has ended. */
export const terraceRise = (site: Site, plan: HillPlan, step: number, x: number): number =>
  Math.min(
    STEP_METERS,
    domeOf(site, plan, x, TERRACES[step]! - 0.05) - terraceFoot(plan, step),
  );

function crestOf({ form, endX }: Site, { left, gap, court }: HillPlan, x: number): number {
  const over = spineTop(form, x) + 0.26 + gap;
  // The ridge of the house hangs through. The heap fills that hollow, where people sit all day.
  const along = clamp01((x - endX) / (court - endX));
  const high = spineTop(form, endX) + 0.26 + gap;
  const full = lerp(high, spineTop(form, court) + 0.4 + gap, along) - 0.3 * along * (1 - along);
  // Beyond the end frame it falls to the wall, and the head of the frame looks out like a mast.
  const beyond = smoothstep(endX - 0.5, left - 0.2, x);
  return Math.max(over, full) - 0.6 * beyond;
}

/** The heap over the front as loose soil would lie, without its steps. */
function domeOf(site: Site, plan: HillPlan, x: number, z: number): number {
  const q = clamp01(z / plan.front);
  return plan.frontMeters + (crestOf(site, plan, x) - plan.frontMeters) * (1 - q ** 1.6);
}

/** The heap over an eave that poles prop up at the back. It falls off steeply behind the poles. */
function polesTop({ form, household }: Site): HeightAt {
  const { raised } = household;
  if (raised === null) return () => 0;
  const [right, left] = raised.map((bay) => form.shiftAlong(form.straps[bay]!, 3)) as [
    number,
    number,
  ];
  return (x, z) =>
    (RAISED.y + 0.3) *
    smoothstep(left - 1.4, left - 0.1, x) *
    smoothstep(right + 1.4, right + 0.1, x) *
    smoothstep(RAISED.z - 1.5, RAISED.z - 0.1, z);
}

export function hillHeight(site: Site, plan: HillPlan): HeightAt {
  const { form, endX } = site;
  const cover = plan.gap + 0.22;
  const overPoles = polesTop(site);
  return (x, z) => {
    // Its last line goes straight down behind the wall, so that no light falls through the joints.
    if (z < plan.back - 0.01) return -0.1;
    const crest = crestOf(site, plan, x);
    const bumps = 0.045 * uneven(x, 0, z, 1.3, 3) + 0.02 * uneven(x, 0, z, 0.45, 8);
    let y: number;
    if (z >= 0) {
      const stairs = TERRACES.reduce(
        (sum, at) => sum + STEP_METERS * smoothstep(at + 0.05, at - 0.05, z),
        plan.frontMeters + TREAD_SLOPE * (plan.front - z),
      );
      y = -smoothMax(-stairs, -domeOf(site, plan, x, z), 0.1);
    } else {
      const q = clamp01(z / plan.back);
      const steep = smoothstep(4.2, 5.2, crest);
      y = lerp(crest, plan.backMeters, q ** lerp(2, 1.08, steep));
    }
    if (x > endX - 0.2) y = smoothMax(y, houseTop(form, x, z) + cover, 0.25);
    y = smoothMax(y, overPoles(x, z), 0.35);
    return y + bumps * smoothstep(0, 0.35, Math.min(plan.front - z, z - plan.back));
  };
}

const range = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count));

/** A sheet of ground over a plan of lines along x and z. */
function sheet(heightAt: HeightAt, xs: readonly number[], zs: readonly number[]): BufferGeometry {
  return toward(gridSurface(xs.map((x) => zs.map((z) => v3(x, heightAt(x, z), z)))), v3(0, 1, 0));
}

/** Adds the heap in the material of the ground. Its edges lie behind the walls that hold it. */
export function addHill({ parts }: Site, plan: HillPlan, heightAt: HeightAt): void {
  const nearSteps = (at: number): number[] => [at - 0.07, at - 0.03, at + 0.03, at + 0.07];
  const front = [
    ...range(0, plan.front, 8).filter((z) => TERRACES.every((at) => Math.abs(z - at) > 0.1)),
    ...TERRACES.flatMap(nearSteps),
  ].sort((a, b) => a - b);
  parts.add(
    'ground',
    sheet(heightAt, range(plan.left, plan.court + 0.13, 34), [
      plan.back - 0.03,
      ...range(plan.back, -1.86, 12),
      ...range(-1.86, 0, 9).slice(1),
      ...front.slice(1),
    ]),
    PALETTE.linen,
  );
}

/** A line around the house on which the first bank ends, and the direction away from the house. */
export interface Station {
  at: Vector3;
  out: Vector3;
}

/** Points around the back and the tall end at a distance from the house, from right to left. */
export function around(
  options: { right: number; end: number; back: number; front: number; corner: number },
  count: { back: number; corner: number; end: number },
): Station[] {
  const { right, end, back, front, corner } = options;
  const stations: Station[] = [];
  for (const x of range(right, end + corner, count.back))
    stations.push({ at: v3(x, 0, back), out: v3(0, 0, -1) });
  for (let i = 1; i < count.corner; i += 1) {
    const angle = (i / count.corner) * (Math.PI / 2);
    const out = v3(-Math.sin(angle), 0, -Math.cos(angle));
    stations.push({
      at: v3(end + corner, 0, back + corner).addScaledVector(out, corner),
      out,
    });
  }
  for (const z of range(back + corner, front, count.end))
    stations.push({ at: v3(end, 0, z), out: v3(-1, 0, 0) });
  return stations;
}

/** A bank along such a line. `heightAt` is asked with the distance from the line and its number. */
export function addBank(
  parts: PartBin,
  stations: readonly Station[],
  offsets: readonly number[],
  heightAt: (offset: number, station: Station, share: number) => number,
): void {
  const rows = offsets.map((offset) =>
    stations.map((station, i) => {
      const point = station.at.clone().addScaledVector(station.out, offset);
      return point.setY(heightAt(offset, station, i / (stations.length - 1)));
    }),
  );
  parts.add('ground', toward(compact(gridSurface(rows)), v3(0, 1, 0)), PALETTE.linen);
}

export { range, sheet };

/**
 * How a bank of loose soil leaves a wall: distance from the wall in meters, and height as a share of
 * its height at the wall. The page draws ground that lies lower than a hand a quarter of a meter
 * deeper, so that thin edges vanish. A bank lower than knee-high vanishes with them, and the wall
 * stands over a black gap.
 */
const BANK = [
  [-0.16, 1.06],
  [0.05, 1],
  [0.42, 0.66],
  [0.86, 0.3],
  [1.4, -0.12],
  [2.1, -1],
] as const;
export const BANK_METERS = 0.7;

/** Places along a line, with the direction away from what stands behind it. */
interface Stop {
  at: Vector3;
  out: Vector3;
}

/** Wind and shovels leave a bank uneven. */
const heapedAt = ({ x, z }: Vector3): number => 1 + 0.2 * uneven(x, 0, z, 0.8, 6);

function heap(
  parts: PartBin,
  stops: readonly Stop[],
  metersHigh: number,
  isClosed: boolean,
): void {
  const last = stops.length - 1;
  const rows = BANK.map(([offset, share]) =>
    stops.map(({ at, out }, i) => {
      // Loose soil has no upright end, so it runs out there as well.
      const end = isClosed ? 2 : Math.min(i, last - i);
      const wave = 1 + 0.14 * Math.sin(at.x * 2.1 + at.z * 1.3 + offset);
      const point = at.clone().addScaledVector(out, offset * (offset > 0 ? wave : 1));
      const full = share > 0 ? heapedAt(at) * ([0.1, 0.72][end] ?? 1) : 1;
      return point.setY(at.y + metersHigh * share * full);
    }),
  );
  parts.add('ground', toward(compact(gridSurface(rows)), v3(0, 1, 0)), PALETTE.linen);
}

/**
 * Soil shoveled against the foot of whatever stands on the ground, along a line. The page sets a
 * house at the height of its doorstep, and elsewhere the ground may lie deeper. The bank goes on down
 * until it meets it, so nothing stands over a gap. The line runs with the house on its left. Soil
 * fills every corner that points inward, so there the bank takes a short cut.
 */
export function addSkirt(
  parts: PartBin,
  corners: readonly Vector3[],
  metersHigh: number = BANK_METERS,
): void {
  const stops: Stop[] = [];
  const line = corners.flatMap((at, i) => {
    const [before, after] = [corners[i - 1], corners[i + 1]];
    if (!before || !after) return [at];
    const [back, ahead] = [before.clone().sub(at), after.clone().sub(at)];
    if (back.clone().normalize().cross(ahead.clone().normalize()).y < 0.4) return [at];
    const cut = [back, ahead].map((way) =>
      at.clone().addScaledVector(way, Math.min(0.97, 0.9 / way.length())),
    );
    const [a, middle, b] = [cut[0]!, at, cut[1]!].map((p) =>
      p.clone().setY(p.y + metersHigh * heapedAt(p)),
    ) as [Vector3, Vector3, Vector3];
    parts.add(
      'ground',
      toward(
        gridSurface([
          [a, middle],
          [a.clone().lerp(b, 0.5), middle.clone().lerp(b, 0.5)],
          [b, b.clone()],
        ]),
        v3(0, 1, 0),
      ),
      PALETTE.linen,
    );
    return cut;
  });
  const outOf = (a: Vector3, b: Vector3): Vector3 => {
    const way = b.clone().sub(a);
    return v3(-way.z, 0, way.x).normalize();
  };
  line.forEach((at, i) => {
    const before = i > 0 ? outOf(line[i - 1]!, at) : null;
    const after = i + 1 < line.length ? outOf(at, line[i + 1]!) : null;
    const out = (before ?? after)!
      .clone()
      .add((after ?? before)!)
      .normalize();
    // Around a corner the soil fans out. A single line there would stand out like a thorn.
    const isOuterCorner = before && after && before.clone().cross(after).y > 0.4;
    for (const way of isOuterCorner ? [before, out, after] : [out]) stops.push({ at, out: way });
    if (!after) return;
    const next = line[i + 1]!;
    const count = Math.max(1, Math.round(at.distanceTo(next) / 0.55));
    for (let k = 1; k < count; k += 1)
      stops.push({ at: at.clone().lerp(next, k / count), out: after });
  });
  heap(parts, stops, metersHigh, corners[0]!.distanceTo(corners.at(-1)!) < 0.01);
}

/** The same all around a wall that stands alone. */
export function addFooting(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  thick: number,
  metersHigh = 0.5,
): void {
  const along = to.clone().sub(from).normalize();
  const side = v3(-along.z, 0, along.x).multiplyScalar(thick / 2);
  const corners = [
    from.clone().add(side),
    to.clone().add(side),
    to.clone().sub(side),
    from.clone().sub(side),
  ];
  // It closes in the middle of the first side, where no corner has to meet itself.
  const start = corners[0]!.clone().lerp(corners[1]!, 0.5);
  addSkirt(parts, [start, ...corners.slice(1), corners[0]!, start.clone()], metersHigh);
}
