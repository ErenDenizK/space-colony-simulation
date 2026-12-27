/**
 * What the first ship does to the ground: engines blow at it while it comes down, and from the first
 * day people walk out of its two doors.
 *
 * Both follow from where its hull stands, so whoever places a ship has nothing else to do. The
 * formula of the shapes is in `shaders/settled.ts`.
 */

import { exp } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { enginesOf, loadingOf, SHIP_OBJECTS, type ShipSize } from './objects/home-ship.ts';
import type { Placement } from './settlement.ts';
import { doorOf } from './settling.ts';
import { type Lying, wearOf } from './traces.ts';
import type { Way } from './ways.ts';

type Ground = readonly [x: number, z: number];

/**
 * What one engine leaves, in meters (invented). It burns for the last few seconds only, and air
 * slows its jet, so where there is none, dust flies farther.
 */
const BLAST = { radius: 2.3, depth: 0.17, flies: { still: 13, air: 7.5 } } as const;
/** No dust falls below the ship, and it keeps the wind off. So a trace goes this much slower there. */
const SHELTERED = 0.25;

/** The size whose hull a placement is. The wings of the largest ship stand beside a ship for 80. */
function hullOf({ kind, variant }: Placement): { size: ShipSize; isWings: boolean } | null {
  if (kind !== 'home-ship') return null;
  const sizes = [12, 36, 80, 200] as const satisfies readonly ShipSize[];
  const size = sizes[variant % (SHIP_OBJECTS[kind].length / 2)]!;
  return { size, isWings: size === 200 };
}

/** From the space of a thing into that of the town. */
const placer =
  ({ x, z, heading, scale }: Placement) =>
  ([right, ahead]: Ground): [number, number] => [
    x + (Math.cos(heading) * right + Math.sin(heading) * ahead) * scale,
    z + (Math.cos(heading) * ahead - Math.sin(heading) * right) * scale,
  ];

/** The bowls below the engines of a ship, some years after it came down. */
export function blastsOf(p: Placement, years: number, footing: Footing): Lying[] {
  const hull = hullOf(p);
  if (!hull) return [];
  const { size, isWings } = hull;
  const engines = isWings ? enginesOf(size).slice(enginesOf(80).length) : enginesOf(size);
  const [sumX, sumZ] = engines.reduce(([x, z], [ex, ez]) => [x + ex, z + ez], [0, 0]);
  const middle = [sumX / engines.length, sumZ / engines.length] as const;
  const { fill, fade } = wearOf(footing);
  const place = placer(p);
  return engines.map((engine, i) => {
    const [x, z] = place(engine);
    // What flies up between the jets has only one way out: away from the ship.
    const away = Math.atan2(engine[0] - middle[0], engine[1] - middle[1]);
    return {
      ...{ kind: 'blast', structure: p.structure ?? 0, days: [], x, z },
      heading: p.heading + away,
      halfWidth: BLAST.radius * p.scale,
      halfDepth: (footing.windReach === 0 ? BLAST.flies.still : BLAST.flies.air) * p.scale,
      depth: BLAST.depth * p.scale,
      chance: Math.abs(Math.sin(12.9898 * (i + 1) + 4.1 * size)) % 1,
      left: exp((-years * SHELTERED * fill) / BLAST.depth),
      soot: exp(-years * SHELTERED * fade),
    };
  });
}

/** Meters between two corners of a way that people tread in the open. */
const STRIDE = 1.6;

/** A line through some places, bent like the way of somebody who does not measure it. */
function bent(places: readonly Ground[]): Ground[] {
  const line: Ground[] = [];
  for (let i = 0; i < places.length - 1; i += 1) {
    const [before, from, to, after] = [places[i - 1], places[i]!, places[i + 1]!, places[i + 2]];
    const [a, b] = [before ?? from, after ?? to];
    const steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / STRIDE));
    for (let j = 0; j < steps; j += 1) {
      const t = j / steps;
      const at = (k: 0 | 1): number =>
        0.5 *
        (2 * from[k] +
          (to[k] - a[k]) * t +
          (2 * a[k] - 5 * from[k] + 4 * to[k] - b[k]) * t * t +
          (3 * from[k] - a[k] - 3 * to[k] + b[k]) * t ** 3);
      line.push([at(0), at(1)]);
    }
  }
  return [...line, places.at(-1)!];
}

/**
 * Where people walk who live in a ship: from its stair and its ramp to a place before it, on past the
 * crates, and there everybody goes another way. They begin on the day of the landing.
 */
export function shipWays(placements: readonly Placement[]): Way[] {
  return placements.flatMap((p, row): Way[] => {
    const hull = hullOf(p);
    const door = hull && doorOf(p);
    if (!hull || !door) return [];
    const place = placer(p);
    // Back into the space of the ship.
    const [dx, dz] = [(door.x - p.x) / p.scale, (door.z - p.z) / p.scale];
    const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)];
    const stair: Ground = [cos * dx - sin * dz, sin * dx + cos * dz];
    const way = (places: readonly Ground[], used: number, loads = 0): Way => ({
      ...{ ends: [row], used, loads, half: 0.3, gate: null },
      points: bent(places).map(place),
    });
    const { from, to, crates } = loadingOf(hull.size);
    const ramp: Ground = hull.isWings ? [stair[0] - 3, stair[1] + 1] : [to[0], to[2]];
    // The load of the smallest ship goes out to the side.
    const isAside = Math.abs(to[0] - from[0]) > Math.abs(to[2] - from[2]);
    const front = Math.max(stair[1], isAside ? 0 : ramp[1]);
    const yard: Ground = [isAside ? stair[0] + 0.6 : (stair[0] + ramp[0]) / 2, front + 4.6];
    const [first, second, third]: Ground[] = [
      [yard[0] + 0.7, yard[1] + 4.4],
      [yard[0] - 0.5, yard[1] + 9.5],
      [yard[0] - 2.4, yard[1] + 15],
    ];
    const out: Way[] = [
      way([stair, [stair[0] + 0.1, stair[1] + 2], yard, first!], 0.5),
      way([yard, first!, second!], 0.3),
      way([first!, second!, third!], 0.12),
    ];
    if (hull.isWings) return out;
    const load: Ground[] = crates.map(([x, , z]) => [x, z]);
    const beside: Ground = [(ramp[0] + load[0]![0]) / 2, (ramp[1] + load[0]![1]) / 2];
    return [
      ...out,
      isAside
        ? way([[from[0], from[2]], beside, [beside[0] - 1.5, yard[1] - 3.4], yard], 0.35)
        : way([ramp, [ramp[0] + 0.3, ramp[1] + 2], yard, first!], 0.35, 0.4),
      way([ramp, beside, load[1]!, load[2]!], 0.16),
    ];
  });
}
