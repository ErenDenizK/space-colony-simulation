/**
 * What feet, wheels, and wind have left in the ground around a house, as a list of stamps.
 *
 * A stamp is a small shape at a place: the sole of a boot, a piece of a rut, trodden ground at a
 * door, or the drift that the wind builds around a wall. How deep they are, how sharp, and how many
 * are left follows from the footing of the planet. `shaders/traces.ts` presses them into a map.
 */

import { clamp, lerp } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';
import { objectModel } from './objects/catalog.ts';
import type { WornPath } from './paths.ts';
import type { Placement } from './settlement.ts';

/** Half the widths of the two maps: one for the yard of the target house, one for its quarter. */
export const NEAR_HALF = 13;
export const MIDDLE_HALF = 90;

export const TRACE = { boot: 0, rut: 1, house: 2, trodden: 3, stone: 4, trench: 5 } as const;
type Trace = (typeof TRACE)[keyof typeof TRACE];

/** Eight numbers for each stamp: x, z, heading, kind; length, width, depth, and chance. */
export const STAMP_NUMBERS = 8;

/** More prints than this would only turn into noise. */
const MOST_STEPS = 26_000;

/** How many walks to a door can still be read in the ground. */
export function walksLeft({ printDays }: Footing): number {
  return clamp(Math.round(2 + 4 * Math.log10(1 + printDays * 8)), 2, 11);
}

interface Way {
  points: [number, number][];
  walks: number;
  /** How far walkers stray from the middle of the way, in meters. */
  stray: number;
}

/** Points along the rounded path, about half a meter apart. */
function pointsOf({ points }: WornPath): [number, number][] {
  const line: [number, number][] = [[points[0]!, points[1]!]];
  for (let i = 2; i + 3 < points.length; i += 4) {
    const [ax, az] = line.at(-1)!;
    const [bx, bz, cx, cz] = [points[i]!, points[i + 1]!, points[i + 2]!, points[i + 3]!];
    const steps = Math.max(1, Math.round(Math.hypot(cx - ax, cz - az) / 0.6));
    for (let k = 1; k <= steps; k += 1) {
      const t = k / steps;
      const [u, v, w] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
      line.push([u * ax + v * bx + w * cx, u * az + v * bz + w * cz]);
    }
  }
  return line;
}

/** A soft curve through a few places. */
function bend(places: [number, number][]): [number, number][] {
  const line: [number, number][] = [];
  const at = (i: number): [number, number] => places[Math.min(Math.max(i, 0), places.length - 1)]!;
  for (let i = 0; i + 1 < places.length; i += 1) {
    const [p, q, r, s] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const steps = Math.max(2, Math.round(Math.hypot(r[0] - q[0], r[1] - q[1]) / 0.5));
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      line.push(
        [0, 1].map(
          (c) =>
            0.5 *
            (2 * q[c]! +
              (r[c]! - p[c]!) * t +
              (2 * p[c]! - 5 * q[c]! + 4 * r[c]! - s[c]!) * t * t +
              (3 * q[c]! - p[c]! - 3 * r[c]! + s[c]!) * t * t * t),
        ) as [number, number],
      );
    }
  }
  line.push(places.at(-1)!);
  return line;
}

export interface TracePlan {
  /** Middle of both maps. */
  x: number;
  z: number;
  stamps: Float32Array;
}

export function planTraces(
  placements: readonly Placement[],
  paths: readonly WornPath[],
  stands: (row: number) => boolean,
  target: number | null,
  footing: Footing,
  gravity: number,
): TracePlan {
  const stamps: number[] = [];
  const add = (
    x: number,
    z: number,
    heading: number,
    kind: Trace,
    length: number,
    width: number,
    depth: number,
    chance: number,
  ): void => {
    stamps.push(x, z, heading, kind, length, width, depth, chance);
  };
  const home = target === null ? null : placements[target]!;
  const ahead = home ? objectModel(home.kind, home.variant).depth / 2 + 4 : 0;
  const x = home ? home.x + Math.sin(home.heading) * ahead : 0;
  const z = home ? home.z + Math.cos(home.heading) * ahead : 0;
  const near = (px: number, pz: number, more = 0): boolean =>
    Math.max(Math.abs(px - x), Math.abs(pz - z)) < MIDDLE_HALF + more;

  // A walker in weak gravity takes long, floating steps, as on the Moon.
  const stride = 0.68 * clamp(Math.pow(9.8 / gravity, 0.3), 0.85, 1.8);
  const walks = walksLeft(footing);
  // Dust that clings stands up around a sole, so its prints look deeper than a boot sinks.
  const depth = (footing.sinkMillimeters / 1_000) * (1 + 0.8 * footing.clings);
  const strolls = Math.round(0.4 * clamp(Math.log10(1 + footing.printDays) - 3, 0, 6) ** 2);
  // Nobody wades through deep snow twice. Everybody takes the trench that the first one trod.
  const deep = depth > 0.1;
  const ways: Way[] = [];
  const pieces = (
    line: [number, number][],
    lay: (x: number, z: number, heading: number, length: number) => void,
  ): void => {
    for (let i = 1; i < line.length; i += 1) {
      const [ax, az] = line[i - 1]!;
      const [bx, bz] = line[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-3 || !near(bx, bz, 2)) continue;
      lay((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), length);
    }
  };
  const trench = (line: [number, number][]): void =>
    pieces(line, (px, pz, heading, length) =>
      add(px, pz, heading, TRACE.trench, length, 0.62, depth, 0.5),
    );
  placements.forEach((p, row) => {
    if (!stands(row) || !near(p.x, p.z, 20)) return;
    const model = objectModel(p.kind, p.variant);
    if (p.kind === 'boulder') {
      add(p.x, p.z, p.heading, TRACE.stone, model.depth * p.scale, model.width * p.scale, 1, 0.5);
      return;
    }
    if (['lifting-envelope', 'platform', 'mast', 'spoil-heap', 'person'].includes(p.kind)) return;
    if (p.host !== undefined || p.kind === 'landing-pad') return;
    const banked = p.kind === 'house' ? 0.62 : 0.94;
    const [width, length] = [model.width * banked * p.scale, model.depth * 0.94 * p.scale];
    add(p.x, p.z, p.heading, TRACE.house, length, width, 1, 0.5);
    if (p.kind !== 'house') return;
    const random = new RandomStream('yard', p.structure ?? row);
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    const spot = (right: number, out: number): [number, number] => [
      p.x + c * right + s * out,
      p.z - s * right + c * out,
    ];
    const side = p.variant % 2 === 0 ? 1 : -1;
    const front = model.depth / 2;
    const door = spot(side * 1.95, front + 1.1);
    add(...door, p.heading, TRACE.trodden, 2.4, 2.8, depth, random.uniform());
    const r = (low: number, high: number): number => random.between(low, high);
    // From the door past the window, and around the corner to look after the ropes.
    ways.push({
      points: bend([
        door,
        spot(side * r(-0.2, 0.3), front + r(1.6, 2.4)),
        spot(-side * r(2.6, 3.4), front + r(1.4, 1.9)),
        spot(-side * (model.width * 0.36 + r(0.4, 1)), front + r(-0.6, 0.4)),
        spot(-side * (model.width * 0.36 + r(0.8, 1.8)), -front),
      ]),
      walks: deep ? 1 : Math.max(1, Math.round(walks * 0.3)),
      stray: 0.35,
    });
    // Where prints last for many years, people have crossed the yard at every angle.
    for (let i = 0; i < (deep ? 0 : strolls); i += 1) {
      const from = r(-14, 14);
      const to = from + r(-9, 9);
      ways.push({
        points: bend([
          spot(from - 5, front + r(6, 14)),
          spot(lerp(from, to, 0.4), front + r(2.5, 9)),
          spot(to, front + r(1.5, 7)),
          spot(to + r(5, 12), front + r(3, 12)),
        ]),
        walks: 1,
        stray: 0.4,
      });
    }
    // Off to a neighbor, each time by another way.
    for (let i = 0; i < (deep ? 1 : Math.max(1, walks * 0.35)); i += 1) {
      const way = side * r(-1.25, 0.7);
      ways.push({
        points: bend([
          door,
          spot(side * 1.95 + Math.sin(way) * 3, front + 3.4),
          spot(side * 1.95 + Math.sin(way) * r(7, 9), front + 1 + Math.cos(way) * r(7, 9)),
          spot(side * 1.95 + Math.sin(way) * 16, front + 1 + Math.cos(way) * 16),
        ]),
        walks: 1,
        stray: 0.3,
      });
    }
  });
  for (const path of paths) {
    if (!stands(path.placement)) continue;
    const line = pointsOf(path);
    ways.push({ points: line, walks: deep ? 3 : walks, stray: path.width * (deep ? 0.1 : 0.55) });
    if (deep) trench(line);
    if (path.width < 2) continue;
    // Wheels: pieces of a pair of ruts, laid end to end.
    pieces(line, (px, pz, heading, length) =>
      add(px, pz, heading, TRACE.rut, length, 1.7, depth, 0.5),
    );
  }

  const random = new RandomStream('steps', target ?? 0);
  let steps = 0;
  for (let round = 0; round < 12; round += 1)
    for (const { points, walks: count, stray } of ways) {
      if (round >= count) continue;
      const [phase, shift] = [random.uniform() * 9, random.normal(0, stray * 0.6)];
      let left = random.chance(0.5) ? 1 : -1;
      let next = random.uniform() * stride;
      let along = 0;
      for (let i = 1; i < points.length && steps < MOST_STEPS; i += 1) {
        const [ax, az] = points[i - 1]!;
        const [bx, bz] = points[i]!;
        const length = Math.hypot(bx - ax, bz - az);
        const heading = Math.atan2(bx - ax, bz - az);
        while (next < along + length) {
          const t = (next - along) / length;
          const off =
            left * 0.1 +
            random.normal(0, 0.025) +
            (shift + stray * 0.6 * Math.sin(next * 0.21 + phase)) * clamp(next / 5, 0, 1);
          const px = ax + (bx - ax) * t + Math.cos(heading) * off;
          const pz = az + (bz - az) * t - Math.sin(heading) * off;
          // Prints are too small for the wide map, so there only the first walkers leave some.
          const inYard = Math.max(Math.abs(px - x), Math.abs(pz - z)) < NEAR_HALF + 0.5;
          if (inYard || (round < 2 && near(px, pz, -40))) {
            const turned = heading + left * 0.12 + random.normal(0, 0.06);
            add(px, pz, turned, TRACE.boot, 0.31, 0.12, depth, random.uniform());
            steps += 1;
          }
          left = -left;
          next += stride * random.between(0.9, 1.1);
        }
        along += length;
      }
    }
  return { x, z, stamps: Float32Array.from(stamps) };
}
