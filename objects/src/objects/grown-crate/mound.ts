import type { BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../kit/shapes';
import { compact, uneven, v3 } from './make';
import { houseTop, ROOF_EDGE, type Site, spineTop } from './site';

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
  /** Where the heap ends behind the crate, so that the radiator stays in the open. */
  court: number;
}

/** Rise of one of the two steps that hold the heap on the steep end of the roof. */
export const terraceRise = (site: Site, plan: HillPlan, x: number): number =>
  Math.max(0, (crestOf(site, plan, x) - plan.frontMeters - 0.7 * plan.front) / 2);
/** Lines of the two steps. */
export const TERRACES = [1.22, 0.62] as const;

function crestOf({ form, endX }: Site, { left, gap }: HillPlan, x: number): number {
  const over = spineTop(form, x) + 0.26 + gap;
  // Beyond the end frame it falls to the wall, and the head of the frame looks out like a mast.
  const beyond = smoothstep(endX - 0.5, left - 0.2, x);
  return over - 0.6 * beyond;
}

export function hillHeight(site: Site, plan: HillPlan): HeightAt {
  const { form, endX } = site;
  const cover = plan.gap + 0.22;
  return (x, z) => {
    const crest = crestOf(site, plan, x);
    const bumps = 0.045 * uneven(x, 0, z, 1.3, 3) + 0.02 * uneven(x, 0, z, 0.45, 8);
    let y: number;
    if (z >= 0) {
      const rise = terraceRise(site, plan, x);
      const steps = TERRACES.reduce(
        (sum, at) => sum + rise * smoothstep(at + 0.05, at - 0.05, z),
        0,
      );
      const q = clamp01(z / plan.front);
      const slope = crest - plan.frontMeters - rise * 2;
      y = plan.frontMeters + steps + slope * (1 - q ** (rise > 0 ? 1.1 : 1.5));
    } else {
      const q = clamp01(z / plan.back);
      const steep = smoothstep(4, 5.2, crest);
      y = lerp(crest, plan.backMeters, q ** lerp(1.5, 1.08, steep));
    }
    if (x > endX - 0.2) y = smoothMax(y, houseTop(form, x, z) + cover, 0.25);
    return y + bumps * smoothstep(0, 0.35, Math.min(plan.front - z, z - plan.back));
  };
}

const range = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count));

/** A sheet of ground over a plan of lines along x and z. */
function sheet(heightAt: HeightAt, xs: readonly number[], zs: readonly number[]): BufferGeometry {
  return gridSurface(xs.map((x) => zs.map((z) => v3(x, heightAt(x, z), z))));
}

/** Adds the heap in the material of the ground. Its edges lie behind the walls that hold it. */
export function addHill(
  { parts }: Site,
  plan: HillPlan,
  heightAt: HeightAt,
  overCrate: { plan: HillPlan; heightAt: HeightAt },
): void {
  const nearSteps = (at: number): number[] => [at - 0.07, at - 0.03, at + 0.03, at + 0.07];
  const frontLines = (front: number): number[] =>
    [
      ...range(0, front, 9).filter((z) => TERRACES.every((at) => Math.abs(z - at) > 0.1)),
      ...TERRACES.flatMap(nearSteps),
    ].sort((a, b) => a - b);
  const behindCrate = -1.86;
  const join = range(plan.left, plan.court, 40);
  const joined: HeightAt = (x, z) =>
    lerp(heightAt(x, z), overCrate.heightAt(x, z), smoothstep(plan.court, plan.court + 0.7, x));
  // One mesh over the tent, and one over the crate, which ends where the radiator begins.
  parts.add(
    'ground',
    sheet(heightAt, join, [
      ...range(plan.back, behindCrate, 14),
      ...range(behindCrate, 0, 9).slice(1),
      ...frontLines(plan.front).slice(1),
    ]),
    PALETTE.linen,
  );
  parts.add(
    'ground',
    sheet(joined, range(plan.court, ROOF_EDGE, 12), [
      ...range(behindCrate, 0, 8),
      ...frontLines(overCrate.plan.front).slice(1),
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
  parts.add('ground', compact(gridSurface(rows, { flip: true })), PALETTE.linen);
}

export { range, sheet };
